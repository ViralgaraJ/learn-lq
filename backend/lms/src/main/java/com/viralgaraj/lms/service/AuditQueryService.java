package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.AuditEvent;
import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.domain.enums.AuditCategory;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.AuditDtos.ActionOption;
import com.viralgaraj.lms.dto.AuditDtos.Actor;
import com.viralgaraj.lms.dto.AuditDtos.ActorOption;
import com.viralgaraj.lms.dto.AuditDtos.ActorStat;
import com.viralgaraj.lms.dto.AuditDtos.AuditEntry;
import com.viralgaraj.lms.dto.AuditDtos.AuditPage;
import com.viralgaraj.lms.dto.AuditDtos.AuditSummary;
import com.viralgaraj.lms.dto.AuditDtos.Change;
import com.viralgaraj.lms.dto.AuditDtos.Target;
import com.viralgaraj.lms.repository.AuditEventRepository;
import com.viralgaraj.lms.service.AuditService.StoredDetails;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/** Reads the HR activity log for admins: filtered pages, totals, and CSV export. */
@Slf4j
@Service
@RequiredArgsConstructor
public class AuditQueryService {

    static final int MAX_PAGE_SIZE = 100;
    static final int MAX_EXPORT_ROWS = 10_000;
    private static final Role ROLE = Role.HR;

    private final AuditEventRepository repository;
    private final ObjectMapper objectMapper;

    public record Filter(UUID companyId, UUID actorId, AuditCategory category, AuditAction action, UUID targetId,
                         Instant from, Instant to, String q) {
    }

    @Transactional(readOnly = true)
    public AuditPage list(Filter filter, int page, int size) {
        int safeSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
        Page<AuditEvent> result = repository.findAll(spec(filter),
                PageRequest.of(Math.max(page, 0), safeSize, Sort.by(Sort.Direction.DESC, "occurredAt")));
        return new AuditPage(result.getContent().stream().map(this::toEntry).toList(),
                result.getNumber(), result.getSize(), result.getTotalElements());
    }

    /** Newest first, at most {@link #MAX_EXPORT_ROWS}. */
    @Transactional(readOnly = true)
    public List<AuditEntry> export(Filter filter) {
        return repository.findAll(spec(filter),
                        PageRequest.of(0, MAX_EXPORT_ROWS, Sort.by(Sort.Direction.DESC, "occurredAt")))
                .getContent().stream().map(this::toEntry).toList();
    }

    @Transactional(readOnly = true)
    public long countSince(Instant since) {
        return repository.countByActorRoleAndOccurredAtAfter(ROLE, since);
    }

    @Transactional(readOnly = true)
    public AuditSummary summary() {
        Instant now = Instant.now();
        Map<String, Long> byCategory = new LinkedHashMap<>();
        Arrays.stream(AuditCategory.values()).forEach(c -> byCategory.put(c.name(), 0L));
        for (Object[] row : repository.countByCategorySince(ROLE, now.minus(Duration.ofDays(7)))) {
            byCategory.put(((AuditCategory) row[0]).name(), (Long) row[1]);
        }
        List<ActorStat> top = repository.topActorsSince(ROLE, now.minus(Duration.ofDays(30))).stream()
                .limit(5)
                .map(r -> new ActorStat(r[0] == null ? null : r[0].toString(), (String) r[1], (String) r[2],
                        (Long) r[3], (Instant) r[4]))
                .toList();
        List<ActorOption> actors = repository.actors(ROLE).stream()
                .map(r -> new ActorOption(r[0].toString(), (String) r[1], (String) r[2]))
                .toList();
        List<ActionOption> actions = Arrays.stream(AuditAction.values())
                .map(a -> new ActionOption(a.name(), a.label(), a.category().name()))
                .toList();
        return new AuditSummary(countSince(now.minus(Duration.ofHours(24))), countSince(now.minus(Duration.ofDays(7))),
                countSince(now.minus(Duration.ofDays(30))), byCategory, top, actors, actions);
    }

    private Specification<AuditEvent> spec(Filter f) {
        return (root, query, cb) -> {
            List<Predicate> where = new ArrayList<>();
            where.add(cb.equal(root.get("actorRole"), ROLE));
            if (f.companyId() != null) {
                where.add(cb.equal(root.get("companyId"), f.companyId()));
            }
            if (f.actorId() != null) {
                where.add(cb.equal(root.get("actorId"), f.actorId()));
            }
            if (f.category() != null) {
                where.add(cb.equal(root.get("category"), f.category()));
            }
            if (f.action() != null) {
                where.add(cb.equal(root.get("action"), f.action()));
            }
            if (f.targetId() != null) {
                where.add(cb.equal(root.get("targetId"), f.targetId()));
            }
            if (f.from() != null) {
                where.add(cb.greaterThanOrEqualTo(root.get("occurredAt"), f.from()));
            }
            if (f.to() != null) {
                where.add(cb.lessThan(root.get("occurredAt"), f.to()));
            }
            if (f.q() != null && !f.q().isBlank()) {
                String like = "%" + f.q().trim().toLowerCase(Locale.ROOT).replace("\\", "\\\\")
                        .replace("%", "\\%").replace("_", "\\_") + "%";
                where.add(cb.or(
                        cb.like(cb.lower(root.get("summary")), like, '\\'),
                        cb.like(cb.lower(root.get("targetLabel")), like, '\\'),
                        cb.like(cb.lower(root.get("actorName")), like, '\\'),
                        cb.like(cb.lower(root.get("actorEmail")), like, '\\')));
            }
            return cb.and(where.toArray(Predicate[]::new));
        };
    }

    AuditEntry toEntry(AuditEvent e) {
        StoredDetails details = parse(e.getDetails());
        List<Change> changes = details == null || details.changes() == null ? List.of()
                : details.changes().stream().map(c -> new Change(c.field(), c.from(), c.to())).toList();
        List<String> items = details == null || details.items() == null ? List.of() : details.items();
        return new AuditEntry(
                e.getId().toString(),
                e.getOccurredAt(),
                new Actor(e.getActorId() == null ? null : e.getActorId().toString(), e.getActorName(), e.getActorEmail(),
                        e.getActorRole().name()),
                e.getCompanyId() == null ? null : e.getCompanyId().toString(),
                e.getCompanyName(),
                e.getCategory().name(),
                e.getAction().name(),
                e.getAction().label(),
                e.getTargetType() == null ? null
                        : new Target(e.getTargetType(), e.getTargetId() == null ? null : e.getTargetId().toString(),
                        e.getTargetLabel()),
                e.getSummary(),
                changes,
                items,
                e.getIp(),
                e.getDevice());
    }

    private StoredDetails parse(String json) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            return objectMapper.readValue(json, StoredDetails.class);
        } catch (JacksonException ex) {
            log.warn("Unreadable audit details: {}", ex.getMessage());
            return null;
        }
    }
}
