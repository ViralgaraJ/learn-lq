package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.AuditEvent;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.repository.AuditEventRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.AuthPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Writes the activity log admins read: every change HR makes. Called from the services
 * that make the change, inside their transaction, so a change that fails or rolls back
 * leaves no entry and every committed change has one.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AuditService {

    /** Whose changes are logged. */
    static final Set<Role> AUDITED_ROLES = EnumSet.of(Role.HR);
    static final int MAX_ITEMS = 200;

    private final AuditEventRepository repository;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    /** What was changed. {@code label} is copied into the entry so it reads right after a delete. */
    public record Target(String type, UUID id, String label) {
        public static Target employee(User u) {
            return new Target("EMPLOYEE", u.getId(), u.getFullName() + " (" + u.getEmail() + ")");
        }
    }

    public record Change(String field, String from, String to) {
    }

    /** Field changes (before → after) and/or a list of items (e.g. imported names). */
    public static final class Details {
        private final List<Change> changes = new ArrayList<>();
        private final List<String> items = new ArrayList<>();

        public static Details create() {
            return new Details();
        }

        /** Adds a change only when the value really changed. */
        public Details change(String field, Object from, Object to) {
            String a = from == null ? null : from.toString();
            String b = to == null ? null : to.toString();
            if (!Objects.equals(a, b)) {
                changes.add(new Change(field, a, b));
            }
            return this;
        }

        public Details item(String item) {
            if (items.size() < MAX_ITEMS) {
                items.add(item);
            }
            return this;
        }

        public List<Change> changes() {
            return changes;
        }

        public List<String> items() {
            return items;
        }

        public boolean isEmpty() {
            return changes.isEmpty() && items.isEmpty();
        }
    }

    /** Logs a change made by the signed-in user (no-op for roles that aren't audited). */
    @Transactional
    public void record(AuditAction action, Target target, String summary, Details details) {
        AuthPrincipal me = currentPrincipal();
        if (me == null || !AUDITED_ROLES.contains(me.role())) {
            return;
        }
        userRepository.findById(me.userId()).ifPresent(actor -> save(actor, action, target, summary, details));
    }

    /** Logs a change made by {@code actor} when nobody is signed in (e.g. an emailed confirmation link). */
    @Transactional
    public void recordAs(User actor, AuditAction action, Target target, String summary, Details details) {
        if (actor != null && AUDITED_ROLES.contains(actor.getRole())) {
            save(actor, action, target, summary, details);
        }
    }

    /** True when the signed-in user's changes are logged (lets callers skip work for others). */
    public boolean isAudited() {
        AuthPrincipal me = currentPrincipal();
        return me != null && AUDITED_ROLES.contains(me.role());
    }

    private void save(User actor, AuditAction action, Target target, String summary, Details details) {
        HttpServletRequest request = currentRequest();
        repository.save(AuditEvent.builder()
                .occurredAt(Instant.now())
                .actorId(actor.getId())
                .actorName(actor.getFullName())
                .actorEmail(actor.getEmail())
                .actorRole(actor.getRole())
                .companyId(actor.getCompany() != null ? actor.getCompany().getId() : null)
                .companyName(actor.getCompany() != null ? actor.getCompany().getName() : null)
                .category(action.category())
                .action(action)
                .targetType(target != null ? target.type() : null)
                .targetId(target != null ? target.id() : null)
                .targetLabel(target != null ? truncate(target.label(), 300) : null)
                .summary(truncate(summary, 600))
                .details(toJson(details))
                .ip(request != null ? truncate(clientIp(request), 64) : null)
                .device(request != null ? truncate(DeviceLabels.from(userAgent(request)), 120) : null)
                .build());
    }

    private String toJson(Details details) {
        if (details == null || details.isEmpty()) {
            return null;
        }
        try {
            return objectMapper.writeValueAsString(new StoredDetails(details.changes(), details.items()));
        } catch (JacksonException e) {
            log.warn("Could not serialise audit details: {}", e.getMessage());
            return null;
        }
    }

    /** The JSON shape kept in audit_events.details. */
    public record StoredDetails(List<Change> changes, List<String> items) {
    }

    private static AuthPrincipal currentPrincipal() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getPrincipal() instanceof AuthPrincipal p ? p : null;
    }

    private static HttpServletRequest currentRequest() {
        return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes a ? a.getRequest() : null;
    }

    /** Client IP, honouring X-Forwarded-For when the frontend proxy sets it. */
    static String clientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }

    /** The browser's User-Agent: the frontend proxy forwards it as X-Client-User-Agent. */
    static String userAgent(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Client-User-Agent");
        return forwarded != null && !forwarded.isBlank() ? forwarded : request.getHeader("User-Agent");
    }

    private static String truncate(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max - 1) + "…";
    }
}
