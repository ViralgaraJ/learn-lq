package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Broadcast;
import com.viralgaraj.lms.domain.Company;
import org.springframework.data.jpa.repository.JpaRepository;

import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

public interface BroadcastRepository extends JpaRepository<Broadcast, UUID> {

    List<Broadcast> findByCompanyOrderBySentAtDesc(Company company);

    /** A company's broadcasts plus global ones (null company). */
    List<Broadcast> findByCompany_IdOrCompanyIsNullOrderBySentAtDesc(UUID companyId);

    List<Broadcast> findAllByOrderBySentAtDesc();

    /** Records the outcome of the (asynchronous) email delivery for a broadcast. */
    @Modifying
    @Transactional
    @Query("update Broadcast b set b.emailSent = :sent, b.emailFailed = :failed where b.id = :id")
    void recordEmailResult(@Param("id") UUID id, @Param("sent") int sent, @Param("failed") int failed);
}
