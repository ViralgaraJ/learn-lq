package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.domain.Broadcast;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Audience;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.BroadcastDtos.BroadcastResponse;
import com.viralgaraj.lms.repository.BroadcastRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class NotificationService {

    private final BroadcastRepository broadcastRepository;
    private final UserRepository userRepository;
    private final CompanyService companyService;
    private final EmailService emailService;
    private final BroadcastMailer broadcastMailer;
    private final AuditService auditService;

    /** Keeps one broadcast well inside typical SMTP daily quotas (e.g. Gmail). */
    static final int MAX_EMAIL_RECIPIENTS = 200;

    /**
     * Broadcasts visible to the caller: their company's messages plus global
     * ones sent since their account was created, then a welcome note dated that day.
     * ADMIN sees everything (optionally narrowed to one {@code companyId}).
     */
    @Transactional(readOnly = true)
    public List<BroadcastResponse> listBroadcasts(UUID companyId) {
        UUID scope = SecurityUtils.resolveCompanyScope(companyId);
        List<Broadcast> broadcasts = scope == null
                ? broadcastRepository.findAllByOrderBySentAtDesc()
                : broadcastRepository.findByCompany_IdOrCompanyIsNullOrderBySentAtDesc(scope);
        boolean admin = SecurityUtils.isAdmin();
        if (admin) {
            // Admins manage everything, including messages sent before they joined.
            return broadcasts.stream().map(b -> toResponse(b, reach(b.getAudience(), companyIdOf(b)))).toList();
        }
        Role role = SecurityUtils.currentPrincipal().role();
        User me = userRepository.findById(SecurityUtils.currentPrincipal().userId()).orElse(null);
        Instant joined = me != null ? me.getCreatedAt() : null;
        List<BroadcastResponse> out = new ArrayList<>(broadcasts.stream()
                // Only messages meant for their role, sent since their account was created.
                .filter(b -> reaches(b.getAudience(), role))
                .filter(b -> joined == null || b.getSentAt() == null || !b.getSentAt().isBefore(joined))
                .map(b -> toResponse(b, 0))
                .toList());
        if (joined != null) {
            // Newest first, so the welcome note dated the day they joined goes last.
            out.add(welcome(me, joined));
        }
        return out;
    }

    /** A personal welcome, shown to every user as if sent the moment their account was created. */
    private static BroadcastResponse welcome(User user, Instant joined) {
        String name = user.getFullName() == null || user.getFullName().isBlank()
                ? "" : ", " + user.getFullName().trim().split("\\s+")[0];
        return new BroadcastResponse("welcome-" + user.getId(), "Welcome to Spaize Trans" + name + "!",
                "Your account is ready. Your series and their due dates are on your dashboard, "
                        + "and announcements from your team will show up here.",
                Audience.all, joined, null, null, null, 0, false, 0, 0);
    }

    private static boolean reaches(Audience audience, Role role) {
        return audience == Audience.all
                || (audience == Audience.employees && role == Role.EMPLOYEE)
                || (audience == Audience.hr && role == Role.HR)
                || (audience == Audience.admins && role == Role.ADMIN);
    }

    private static UUID companyIdOf(Broadcast b) {
        return b.getCompany() != null ? b.getCompany().getId() : null;
    }

    /** Active accounts a broadcast to {@code audience} would reach (one company, or everyone when null). */
    @Transactional(readOnly = true)
    public int reach(Audience audience, UUID companyId) {
        Role role = switch (audience) {
            case employees -> Role.EMPLOYEE;
            case hr -> Role.HR;
            case admins -> Role.ADMIN;
            case all -> null;
        };
        long n;
        if (companyId == null) {
            n = role == null ? userRepository.countByStatus(UserStatus.ACTIVE)
                    : userRepository.countByRoleAndStatus(role, UserStatus.ACTIVE);
        } else {
            n = role == null ? userRepository.countByCompany_IdAndStatus(companyId, UserStatus.ACTIVE)
                    : userRepository.countByCompany_IdAndRoleAndStatus(companyId, role, UserStatus.ACTIVE);
        }
        return (int) n;
    }

    @Transactional
    public BroadcastResponse updateBroadcast(UUID id, String title, String message, Audience audience) {
        Broadcast broadcast = broadcastRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Broadcast", id));
        broadcast.setTitle(title.trim());
        broadcast.setMessage(message.trim());
        broadcast.setAudience(audience);
        return toResponse(broadcast, reach(audience, companyIdOf(broadcast)));
    }

    @Transactional
    public void deleteBroadcast(UUID id) {
        Broadcast broadcast = broadcastRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Broadcast", id));
        broadcastRepository.delete(broadcast);
    }

    /**
     * HR broadcasts to their own company. ADMIN may target one company via
     * {@code companyId}, or leave it null for a global broadcast (all companies).
     */
    @Transactional
    public BroadcastResponse createBroadcast(String title, String message, Audience audience,
                                             UUID sentById, UUID companyId) {
        return createBroadcast(title, message, audience, sentById, companyId, false);
    }

    public boolean emailEnabled() {
        return emailService.isDeliveryEnabled();
    }

    /** Active accounts' email addresses a broadcast to {@code audience} would reach. */
    private List<String> recipientEmails(Audience audience, UUID companyId) {
        Role role = switch (audience) {
            case employees -> Role.EMPLOYEE;
            case hr -> Role.HR;
            case admins -> Role.ADMIN;
            case all -> null;
        };
        List<User> users;
        if (companyId == null) {
            users = role == null ? userRepository.findByStatus(UserStatus.ACTIVE)
                    : userRepository.findByRoleAndStatus(role, UserStatus.ACTIVE);
        } else {
            users = role == null ? userRepository.findByCompany_IdAndStatus(companyId, UserStatus.ACTIVE)
                    : userRepository.findByCompany_IdAndRoleAndStatus(companyId, role, UserStatus.ACTIVE);
        }
        return users.stream().map(User::getEmail).filter(e -> e != null && !e.isBlank()).distinct().toList();
    }

    @Transactional
    public BroadcastResponse createBroadcast(String title, String message, Audience audience,
                                             UUID sentById, UUID companyId, boolean sendEmail) {
        UUID targetCompanyId = SecurityUtils.isAdmin()
                ? companyId
                : SecurityUtils.currentPrincipal().companyId();
        List<String> emails = List.of();
        if (sendEmail) {
            if (!emailService.isDeliveryEnabled()) {
                throw new BadRequestException("Email delivery isn't configured on this server, so the broadcast can't be emailed.");
            }
            emails = recipientEmails(audience, targetCompanyId);
            if (emails.size() > MAX_EMAIL_RECIPIENTS) {
                throw new BadRequestException("This would email " + emails.size() + " people; the limit is "
                        + MAX_EMAIL_RECIPIENTS + " per broadcast. Narrow the audience or pick one company.");
            }
        }
        Broadcast broadcast = Broadcast.builder()
                .company(targetCompanyId != null ? companyService.requireById(targetCompanyId) : null)
                .title(title.trim())
                .message(message.trim())
                .audience(audience)
                .emailRequested(sendEmail)
                .build();
        if (sentById != null) {
            userRepository.findById(sentById).ifPresent(broadcast::setSentBy);
        }
        Broadcast saved = broadcastRepository.save(broadcast);
        int reach = reach(saved.getAudience(), companyIdOf(saved));
        auditService.record(AuditAction.BROADCAST_SENT, new AuditService.Target("BROADCAST", saved.getId(), saved.getTitle()),
                "Sent the announcement \"" + saved.getTitle() + "\" to " + reach + " people"
                        + (sendEmail ? " (also by email)" : ""),
                AuditService.Details.create()
                        .change("Audience", null, audienceLabel(saved.getAudience()))
                        .item(saved.getMessage().length() > 500 ? saved.getMessage().substring(0, 499) + "…" : saved.getMessage()));
        if (sendEmail) {
            String sender = saved.getSentBy() != null ? saved.getSentBy().getFullName() : "your Spaize Trans administrator";
            List<String> to = emails;
            Runnable dispatch = () -> broadcastMailer.deliver(saved.getId(), saved.getTitle(), saved.getMessage(), sender, to);
            if (org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
                // Only email once the broadcast is really committed.
                org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
                        new org.springframework.transaction.support.TransactionSynchronization() {
                            @Override
                            public void afterCommit() {
                                dispatch.run();
                            }
                        });
            } else {
                dispatch.run();
            }
        }
        return toResponse(saved, reach);
    }

    private static String audienceLabel(Audience audience) {
        return switch (audience) {
            case all -> "Everyone";
            case employees -> "Employees";
            case hr -> "HR";
            case admins -> "Admins";
        };
    }

    private static BroadcastResponse toResponse(Broadcast b, int recipients) {
        return new BroadcastResponse(
                b.getId().toString(), b.getTitle(), b.getMessage(), b.getAudience(), b.getSentAt(),
                b.getCompany() != null ? b.getCompany().getId().toString() : null,
                b.getCompany() != null ? b.getCompany().getName() : null,
                b.getSentBy() != null ? b.getSentBy().getFullName() : null,
                recipients, b.isEmailRequested(), b.getEmailSent(), b.getEmailFailed());
    }
}
