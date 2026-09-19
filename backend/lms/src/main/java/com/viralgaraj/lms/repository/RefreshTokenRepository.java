package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.RefreshToken;
import com.viralgaraj.lms.domain.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID> {

    Optional<RefreshToken> findByTokenHash(String tokenHash);

    @Modifying
    @Query("update RefreshToken t set t.revokedAt = :now where t.user = :user and t.revokedAt is null")
    void revokeAllForUser(User user, Instant now);

    /** Active (non-revoked, unexpired) sessions for a user — i.e. their currently "signed-in devices". */
    List<RefreshToken> findByUserAndRevokedAtIsNullAndExpiresAtAfterOrderByCreatedAtAsc(User user, Instant now);

    int countByUserAndRevokedAtIsNullAndExpiresAtAfter(User user, Instant now);
}
