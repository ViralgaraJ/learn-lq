package com.viralgaraj.lms.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/** The HR activity log as admins read it. */
public final class AuditDtos {

    private AuditDtos() {
    }

    public record Actor(String id, String name, String email, String role) {
    }

    public record Target(String type, String id, String label) {
    }

    public record Change(String field, String from, String to) {
    }

    public record AuditEntry(
            String id,
            Instant occurredAt,
            Actor actor,
            String companyId,
            String companyName,
            String category,
            String action,
            String actionLabel,
            Target target,
            String summary,
            List<Change> changes,
            List<String> items,
            String ip,
            String device) {
    }

    public record AuditPage(List<AuditEntry> items, int page, int size, long total) {
    }

    public record ActorStat(String id, String name, String companyName, long count, Instant lastAt) {
    }

    public record ActorOption(String id, String name, String companyName) {
    }

    public record ActionOption(String action, String label, String category) {
    }

    public record AuditSummary(
            long last24h,
            long last7d,
            long last30d,
            /** Entries per category over the last 7 days. */
            Map<String, Long> byCategory7d,
            /** Most active HR people over the last 30 days. */
            List<ActorStat> topActors30d,
            List<ActorOption> actors,
            List<ActionOption> actions) {
    }
}
