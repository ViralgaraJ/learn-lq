package com.viralgaraj.lms.service.status;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** The per-minute health samples behind the uptime figures (table uptime_samples). */
@Repository
public class UptimeStore {

    @PersistenceContext
    private EntityManager em;

    /** Marks {@code minute} as up; the first write in a minute wins. */
    @Transactional
    public void record(Instant minute, Boolean storageOk) {
        em.createNativeQuery("insert into uptime_samples (minute, storage_ok) values (:m, :s) on conflict (minute) do nothing")
                .setParameter("m", Timestamp.from(minute))
                .setParameter("s", storageOk)
                .executeUpdate();
    }

    /** The first sample ever recorded, or null. */
    @Transactional(readOnly = true)
    public Instant firstSample() {
        Object v = em.createNativeQuery("select min(minute) from uptime_samples").getSingleResult();
        return toInstant(v);
    }

    /** Samples per calendar day (in {@code zone}) in [from, to). */
    @Transactional(readOnly = true)
    public Map<LocalDate, Long> samplesPerDay(Instant from, Instant to, ZoneId zone) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("""
                        select cast(minute at time zone :zone as date) as d, count(*) from uptime_samples
                        where minute >= :from and minute < :to group by d
                        """)
                .setParameter("zone", zone.getId())
                .setParameter("from", Timestamp.from(from))
                .setParameter("to", Timestamp.from(to))
                .getResultList();
        Map<LocalDate, Long> out = new HashMap<>();
        for (Object[] row : rows) {
            LocalDate day = row[0] instanceof java.sql.Date d ? d.toLocalDate() : (LocalDate) row[0];
            out.put(day, ((Number) row[1]).longValue());
        }
        return out;
    }

    /** Samples in [from, to). */
    @Transactional(readOnly = true)
    public long samplesBetween(Instant from, Instant to) {
        Object v = em.createNativeQuery("select count(*) from uptime_samples where minute >= :from and minute < :to")
                .setParameter("from", Timestamp.from(from))
                .setParameter("to", Timestamp.from(to))
                .getSingleResult();
        return ((Number) v).longValue();
    }

    /** Whether video storage answered at the newest sample since {@code since}; null if not checked. */
    @Transactional(readOnly = true)
    public Boolean latestStorageOk(Instant since) {
        List<?> rows = em.createNativeQuery("select storage_ok from uptime_samples where minute >= :since order by minute desc limit 1")
                .setParameter("since", Timestamp.from(since))
                .getResultList();
        return rows.isEmpty() ? null : (Boolean) rows.get(0);
    }

    /** Deletes samples older than {@code before}; returns how many. */
    @Transactional
    public int prune(Instant before) {
        return em.createNativeQuery("delete from uptime_samples where minute < :before")
                .setParameter("before", Timestamp.from(before))
                .executeUpdate();
    }

    private static Instant toInstant(Object v) {
        if (v == null) {
            return null;
        }
        if (v instanceof Instant i) {
            return i;
        }
        if (v instanceof Timestamp t) {
            return t.toInstant();
        }
        if (v instanceof java.time.OffsetDateTime o) {
            return o.toInstant();
        }
        throw new IllegalStateException("Unexpected timestamp type " + v.getClass());
    }
}
