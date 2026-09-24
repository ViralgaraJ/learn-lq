package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.RefreshToken;
import com.viralgaraj.lms.domain.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID> {

    Optional<RefreshToken> findByTokenHash(String tokenHash);

    @Modifying
    @Query("update RefreshToken t set t.revokedAt = :now where t.user = :user and t.revokedAt is null")
    void revokeAllForUser(User user, Instant now);

    @Modifying
    @Query("update RefreshToken t set t.revokedAt = :now where t.session.id = :sessionId and t.revokedAt is null")
    void revokeAllForSession(@Param("sessionId") UUID sessionId, @Param("now") Instant now);

    @Modifying
    @Query("delete from RefreshToken t where t.expiresAt < :cutoff or (t.revokedAt is not null and t.revokedAt < :cutoff)")
    int deleteEndedBefore(@Param("cutoff") Instant cutoff);
}
