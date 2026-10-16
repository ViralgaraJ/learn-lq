package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.domain.enums.AuditCategory;
import com.viralgaraj.lms.dto.AuditDtos.AuditEntry;
import com.viralgaraj.lms.dto.AuditDtos.AuditPage;
import com.viralgaraj.lms.dto.AuditDtos.AuditSummary;
import com.viralgaraj.lms.service.AuditQueryService;
import com.viralgaraj.lms.service.AuditQueryService.Filter;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/** Admin: the activity log of every change HR makes. */
@RestController
@RequestMapping("/audit/hr")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class AuditController {

    private static final DateTimeFormatter CSV_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss 'UTC'")
            .withZone(ZoneOffset.UTC);

    private final AuditQueryService auditQueryService;

    @GetMapping
    public AuditPage list(@RequestParam(required = false) UUID companyId,
                          @RequestParam(required = false) UUID actorId,
                          @RequestParam(required = false) AuditCategory category,
                          @RequestParam(required = false) AuditAction action,
                          @RequestParam(required = false) UUID targetId,
                          @RequestParam(required = false) Instant from,
                          @RequestParam(required = false) Instant to,
                          @RequestParam(required = false) String q,
                          @RequestParam(defaultValue = "0") int page,
                          @RequestParam(defaultValue = "25") int size) {
        return auditQueryService.list(new Filter(companyId, actorId, category, action, targetId, from, to, q), page, size);
    }

    @GetMapping("/summary")
    public AuditSummary summary() {
        return auditQueryService.summary();
    }

    /** Entries since a moment: the sidebar's "new activity" badge. */
    @GetMapping("/count")
    public Map<String, Long> count(@RequestParam Instant since) {
        return Map.of("count", auditQueryService.countSince(since));
    }

    /** The filtered log as CSV (newest first, capped). */
    @GetMapping(value = "/export", produces = "text/csv")
    public ResponseEntity<byte[]> export(@RequestParam(required = false) UUID companyId,
                                         @RequestParam(required = false) UUID actorId,
                                         @RequestParam(required = false) AuditCategory category,
                                         @RequestParam(required = false) AuditAction action,
                                         @RequestParam(required = false) UUID targetId,
                                         @RequestParam(required = false) Instant from,
                                         @RequestParam(required = false) Instant to,
                                         @RequestParam(required = false) String q) {
        StringBuilder csv = new StringBuilder("﻿Time,HR person,HR email,Company,Action,Summary,Changes,Details,IP,Device\r\n");
        for (AuditEntry e : auditQueryService.export(new Filter(companyId, actorId, category, action, targetId, from, to, q))) {
            String changes = e.changes().stream()
                    .map(c -> c.field() + ": " + (c.from() == null ? "—" : c.from()) + " → " + (c.to() == null ? "—" : c.to()))
                    .collect(Collectors.joining("; "));
            csv.append(String.join(",",
                    cell(CSV_TIME.format(e.occurredAt())), cell(e.actor().name()), cell(e.actor().email()),
                    cell(e.companyName()), cell(e.actionLabel()), cell(e.summary()), cell(changes),
                    cell(String.join("; ", e.items())), cell(e.ip()), cell(e.device()))).append("\r\n");
        }
        String name = "hr-activity-" + DateTimeFormatter.ofPattern("yyyy-MM-dd").withZone(ZoneOffset.UTC).format(Instant.now()) + ".csv";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + name + "\"")
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .body(csv.toString().getBytes(StandardCharsets.UTF_8));
    }

    /** CSV-escaped, and neutralised against spreadsheet formula injection. */
    static String cell(String value) {
        if (value == null) {
            return "";
        }
        String v = value;
        if (!v.isEmpty() && "=+-@\t\r".indexOf(v.charAt(0)) >= 0) {
            v = "'" + v;
        }
        return "\"" + v.replace("\"", "\"\"") + "\"";
    }
}
