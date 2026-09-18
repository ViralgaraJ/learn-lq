package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.OAuthAccount;
import com.viralgaraj.lms.domain.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface OAuthAccountRepository extends JpaRepository<OAuthAccount, UUID> {

    Optional<OAuthAccount> findByProviderAndProviderAccountId(String provider, String providerAccountId);

    boolean existsByUserAndProvider(User user, String provider);
}
