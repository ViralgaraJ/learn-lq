package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.domain.Broadcast;
import com.viralgaraj.lms.domain.BroadcastRevision;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Audience;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.BroadcastDtos.BroadcastResponse;
import com.viralgaraj.lms.dto.BroadcastDtos.RevisionResponse;
import com.viralgaraj.lms.repository.BroadcastRepository;
import com.viralgaraj.lms.repository.BroadcastRevisionRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class NotificationService {

    private final BroadcastRepository broadcastRepository;
    private final BroadcastRevisionRepository revisionRepository;
    private final UserRepository userRepository;
    private final CompanyService companyService;
    private final EmailService emailService;
    private final BroadcastMailer broadcastMailer;
    private final AuditService auditService;

    /** Keeps one broadcast well inside typical SMTP daily quotas (e.g. Gmail). */
    static final int MAX_EMAIL_RECIPIENTS = 200;

    /**
     * The caller's announcement feed: their company's messages plus global ones meant for
     * their role and sent since their account was created, then a welcome note dated that
     * day. Each carries when the caller last opened it. Withdrawn ones are left out. ADMIN
     * sees every live announcement (optionally narrowed to one {@code companyId}).
     */
    @Transactional(readOnly = true)
    public List<BroadcastResponse> listBroadcasts(UUID companyId) {
        UUID scope = SecurityUtils.resolveCompanyScope(companyId);
        List<Broadcast> broadcasts = (scope == null
                ? broadcastRepository.findAllByOrderBySentAtDesc()
                : broadcastRepository.findByCompany_IdOrCompanyIsNullOrderBySentAtDesc(scope))
                .stream().filter(b -> !b.isWithdrawn()).toList();
        Map<UUID, Instant> read = readTimes(SecurityUtils.currentPrincipal().userId());
        if (SecurityUtils.isAdmin()) {
            return broadcasts.stream().map(b -> feedItem(b, read.get(b.getId()))).toList();
        }
        Role role = SecurityUtils.currentPrincipal().role();
        User me = userRepository.findById(SecurityUtils.currentPrincipal().userId()).orElse(null);
        Instant joined = me != null ? me.getCreatedAt() : null;
        List<BroadcastResponse> out = new ArrayList<>(broadcasts.stream()
                .filter(b -> reachesReader(b, role, joined))
                .map(b -> feedItem(b, read.get(b.getId())))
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
                Audience.all, joined, null, null, null, 0, false, 0, 0,
                null, null, null, null, 0, 0, null, false);
    }

    /** Meant for this role, and sent since the reader's account was created. */
    private static boolean reachesReader(Broadcast b, Role role, Instant joined) {
        return reaches(b.getAudience(), role)
                && (joined == null || b.getSentAt() == null || !b.getSentAt().isBefore(joined));
    }

    /**
     * Announcements HR or an admin manages: for HR every one sent to their company
     * (whoever it's for, withdrawn ones too); for an admin all of them, or one company's.
     * With how many people each reaches and how many have opened it.
     */
    @Transactional(readOnly = true)
    public List<BroadcastResponse> listSent(UUID companyId) {
        List<Broadcast> broadcasts;
        if (SecurityUtils.isAdmin()) {
            broadcasts = companyId == null
                    ? broadcastRepository.findAllByOrderBySentAtDesc()
                    : broadcastRepository.findByCompany_IdOrCompanyIsNullOrderBySentAtDesc(companyId).stream()
                            .filter(b -> b.getCompany() != null).toList();
        } else {
            UUID own = SecurityUtils.currentPrincipal().companyId();
            broadcasts = own == null ? List.of()
                    : broadcastRepository.findByCompany_IdOrCompanyIsNullOrderBySentAtDesc(own).stream()
                            .filter(b -> b.getCompany() != null).toList();
        }
        List<UUID> ids = broadcasts.stream().map(Broadcast::getId).toList();
        Map<UUID, Integer> seen = counts(ids.isEmpty() ? List.of() : broadcastRepository.seenCounts(ids));
        Map<UUID, Integer> revisions = counts(ids.isEmpty() ? List.of() : revisionRepository.countByBroadcast(ids));
        Map<UUID, Instant> read = readTimes(SecurityUtils.currentPrincipal().userId());
        return broadcasts.stream().map(b -> toResponse(b, recipients(b),
                seen.getOrDefault(b.getId(), 0), revisions.getOrDefault(b.getId(), 0),
                read.get(b.getId()), canManage(b))).toList();
    }

    /** Earlier versions of an announcement, the most recently replaced first. */
    @Transactional(readOnly = true)
    public List<RevisionResponse> revisions(UUID id) {
        requireManageable(id);
        return revisionRepository.findByBroadcast_IdOrderByReplacedAtDesc(id).stream()
                .map(r -> new RevisionResponse(r.getTitle(), r.getMessage(), r.getReplacedAt(),
                        r.getReplacedBy() != null ? r.getReplacedBy().getFullName() : null))
                .toList();
    }

    /**
     * The caller has opened these announcements. Ids they can't see (another company's,
     * someone else's audience, withdrawn, the welcome note) are skipped.
     */
    @Transactional
    public void markRead(List<String> ids) {
        UUID userId = SecurityUtils.currentPrincipal().userId();
        Role role = SecurityUtils.currentPrincipal().role();
        UUID companyId = SecurityUtils.currentPrincipal().companyId();
        User me = userRepository.findById(userId).orElse(null);
        Instant joined = me != null ? me.getCreatedAt() : null;
        List<UUID> wanted = ids.stream().map(NotificationService::uuidOrNull).filter(Objects::nonNull).distinct().toList();
        for (Broadcast b : broadcastRepository.findAllById(wanted)) {
            boolean ownCompany = b.getCompany() == null || b.getCompany().getId().equals(companyId);
            boolean visible = role == Role.ADMIN || (ownCompany && reachesReader(b, role, joined));
            if (visible && !b.isWithdrawn()) {
                broadcastRepository.markRead(b.getId(), userId);
            }
        }
    }

    private static UUID uuidOrNull(String id) {
        try {
            return UUID.fromString(id);
        } catch (IllegalArgumentException | NullPointerException e) {
            return null;
        }
    }

    private Map<UUID, Instant> readTimes(UUID userId) {
        Map<UUID, Instant> out = new HashMap<>();
        for (Object[] row : broadcastRepository.readTimes(userId)) {
            out.put((UUID) row[0], instantOf(row[1]));
        }
        return out;
    }

    private static Instant instantOf(Object value) {
        if (value instanceof Instant i) {
            return i;
        }
        if (value instanceof java.time.OffsetDateTime o) {
            return o.toInstant();
        }
        if (value instanceof java.sql.Timestamp t) {
            return t.toInstant();
        }
        return null;
    }

    private static Map<UUID, Integer> counts(List<Object[]> rows) {
        Map<UUID, Integer> out = new HashMap<>();
        for (Object[] row : rows) {
            out.put((UUID) row[0], ((Number) row[1]).intValue());
        }
        return out;
    }

    /** Admins manage every announcement; HR those sent to their own company (not global ones). */
    private static boolean canManage(Broadcast b) {
        if (SecurityUtils.isAdmin()) {
            return true;
        }
        var me = SecurityUtils.currentPrincipal();
        return me.role() == Role.HR && b.getCompany() != null && b.getCompany().getId().equals(me.companyId());
    }

    private Broadcast requireManageable(UUID id) {
        Broadcast b = broadcastRepository.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Announcement", id));
        if (!canManage(b)) {
            throw new org.springframework.security.access.AccessDeniedException("You can only change your own company's announcements.");
        }
        return b;
    }

    private User actor() {
        return userRepository.findById(SecurityUtils.currentPrincipal().userId()).orElse(null);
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

    /**
     * How many people {@code b} was sent to: the number fixed at send time, so people added
     * later don't change "Seen: X of N". Older announcements without one use today's audience.
     */
    private int recipients(Broadcast b) {
        return b.getRecipientCount() != null ? b.getRecipientCount() : reach(b.getAudience(), companyIdOf(b));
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

    /**
     * Rewords an announcement. The version it replaces is kept, readers see it marked as
     * edited, and the change is logged. Who it's for can't change: people outside the new
     * audience have already seen it, so that needs a new announcement. Emailed copies keep
     * the original wording.
     */
    @Transactional
    public BroadcastResponse updateBroadcast(UUID id, String title, String message, Audience audience) {
        Broadcast broadcast = requireManageable(id);
        if (broadcast.isWithdrawn()) {
            throw new BadRequestException("This announcement was withdrawn, so it can't be edited.");
        }
        if (audience != null && audience != broadcast.getAudience()) {
            throw new BadRequestException("Who an announcement is for can't change once it's sent. "
                    + "Withdraw it and send a new one to reach other people.");
        }
        String newTitle = title.trim();
        String newMessage = message.trim();
        if (newTitle.equals(broadcast.getTitle()) && newMessage.equals(broadcast.getMessage())) {
            return toResponse(broadcast, recipients(broadcast));
        }
        User editor = actor();
        Instant now = Instant.now();
        revisionRepository.save(BroadcastRevision.builder()
                .broadcast(broadcast).title(broadcast.getTitle()).message(broadcast.getMessage())
                .replacedAt(now).replacedBy(editor).build());
        AuditService.Details details = AuditService.Details.create()
                .change("Title", broadcast.getTitle(), newTitle)
                .change("Message", clip(broadcast.getMessage()), clip(newMessage));
        broadcast.setTitle(newTitle);
        broadcast.setMessage(newMessage);
        broadcast.setUpdatedAt(now);
        broadcast.setUpdatedBy(editor);
        auditService.record(AuditAction.BROADCAST_EDITED, new AuditService.Target("BROADCAST", broadcast.getId(), newTitle),
                "Edited the announcement \"" + newTitle + "\"", details);
        return toResponse(broadcast, recipients(broadcast));
    }

    /** Hides an announcement from its readers. It stays in HR / admin views and the log. */
    @Transactional
    public void withdrawBroadcast(UUID id) {
        Broadcast broadcast = requireManageable(id);
        if (broadcast.isWithdrawn()) {
            return;
        }
        broadcast.setWithdrawnAt(Instant.now());
        broadcast.setWithdrawnBy(actor());
        auditService.record(AuditAction.BROADCAST_WITHDRAWN,
                new AuditService.Target("BROADCAST", broadcast.getId(), broadcast.getTitle()),
                "Withdrew the announcement \"" + broadcast.getTitle() + "\"", null);
    }

    /** Kept for callers of the old name: withdraws, it never deletes. */
    @Transactional
    public void deleteBroadcast(UUID id) {
        withdrawBroadcast(id);
    }

    private static String clip(String text) {
        return text.length() > 500 ? text.substring(0, 499) + "…" : text;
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
        int reach = reach(broadcast.getAudience(), companyIdOf(broadcast));
        broadcast.setRecipientCount(reach);
        Broadcast saved = broadcastRepository.save(broadcast);
        auditService.record(AuditAction.BROADCAST_SENT, new AuditService.Target("BROADCAST", saved.getId(), saved.getTitle()),
                "Sent the announcement \"" + saved.getTitle() + "\" to " + reach + (reach == 1 ? " person" : " people")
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
        return toResponse(b, recipients, 0, 0, null, canManage(b));
    }

    /** A feed item: what a reader sees, with when they last opened it. */
    private static BroadcastResponse feedItem(Broadcast b, Instant readAt) {
        return toResponse(b, 0, 0, 0, readAt, false);
    }

    private static BroadcastResponse toResponse(Broadcast b, int recipients, int seen, int revisions,
                                                Instant readAt, boolean canManage) {
        return new BroadcastResponse(
                b.getId().toString(), b.getTitle(), b.getMessage(), b.getAudience(), b.getSentAt(),
                b.getCompany() != null ? b.getCompany().getId().toString() : null,
                b.getCompany() != null ? b.getCompany().getName() : null,
                b.getSentBy() != null ? b.getSentBy().getFullName() : null,
                recipients, b.isEmailRequested(), b.getEmailSent(), b.getEmailFailed(),
                b.getUpdatedAt(), b.getUpdatedBy() != null ? b.getUpdatedBy().getFullName() : null,
                b.getWithdrawnAt(), b.getWithdrawnBy() != null ? b.getWithdrawnBy().getFullName() : null,
                seen, revisions, readAt, canManage);
    }
}
