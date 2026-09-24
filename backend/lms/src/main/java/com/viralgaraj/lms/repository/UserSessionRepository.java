package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.UserSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface UserSessionRepository extends JpaRepository<UserSession, UUID> {

    /** A user's live sessions, least recently used first. */
    @Query("""
            select s from UserSession s
            where s.user.id = :userId and s.revokedAt is null and s.expiresAt > :now
            order by s.lastSeenAt asc
            """)
    List<UserSession> findActiveByUserId(@Param("userId") UUID userId, @Param("now") Instant now);

    /** Bumps last-seen, at most once per {@code threshold} so busy clients don't write on every request. */
    @Modifying
    @Query("update UserSession s set s.lastSeenAt = :now where s.id = :id and s.lastSeenAt < :threshold")
    int touch(@Param("id") UUID id, @Param("now") Instant now, @Param("threshold") Instant threshold);

    @Modifying
    @Query("delete from UserSession s where (s.revokedAt is not null and s.revokedAt < :cutoff) or s.expiresAt < :cutoff")
    int deleteEndedBefore(@Param("cutoff") Instant cutoff);
}
