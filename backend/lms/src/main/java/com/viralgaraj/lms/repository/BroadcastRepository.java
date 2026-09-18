package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Broadcast;
import com.viralgaraj.lms.domain.Company;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface BroadcastRepository extends JpaRepository<Broadcast, UUID> {

    List<Broadcast> findByCompanyOrderBySentAtDesc(Company company);

    /** A company's broadcasts plus global ones (null company). */
    List<Broadcast> findByCompany_IdOrCompanyIsNullOrderBySentAtDesc(UUID companyId);

    List<Broadcast> findAllByOrderBySentAtDesc();
}
