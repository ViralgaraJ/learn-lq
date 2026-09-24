package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.EmailOutbox;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface EmailOutboxRepository extends JpaRepository<EmailOutbox, UUID>, JpaSpecificationExecutor<EmailOutbox> {

    /**
     * Due emails, locked so that several backend instances never pick the same row.
     * A SENDING row whose lease ran out (the sender crashed mid-send) is picked up again.
     */
    @Query(value = """
            SELECT * FROM email_outbox
            WHERE status IN ('QUEUED', 'SENDING') AND next_attempt_at <= :now
            ORDER BY next_attempt_at
            LIMIT :limit
            FOR UPDATE SKIP LOCKED
            """, nativeQuery = true)
    List<EmailOutbox> lockDue(@Param("now") Instant now, @Param("limit") int limit);

    @Query("SELECT o.status, COUNT(o) FROM EmailOutbox o WHERE o.createdAt >= :since GROUP BY o.status")
    List<Object[]> countByStatusSince(@Param("since") Instant since);

    /** Retention: finished rows older than the cutoff. */
    @Modifying
    @Query("DELETE FROM EmailOutbox o WHERE o.createdAt < :cutoff AND o.status IN ('SENT', 'SUPPRESSED', 'FAILED')")
    int purgeOlderThan(@Param("cutoff") Instant cutoff);
}
