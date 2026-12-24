package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.StatusNotice;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface StatusNoticeRepository extends JpaRepository<StatusNotice, UUID> {

    /** Notices still open, or started or ended after {@code since}, newest first (with their updates). */
    @EntityGraph(attributePaths = "updates")
    @Query("""
            select distinct n from StatusNotice n
            where n.resolvedAt is null or n.resolvedAt >= :since or n.startsAt >= :since
               or (n.endsAt is not null and n.endsAt >= :since)
            order by n.startsAt desc
            """)
    List<StatusNotice> findRelevantSince(@Param("since") Instant since);
}
