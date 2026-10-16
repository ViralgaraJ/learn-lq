package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.CompanySeatGrant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface CompanySeatGrantRepository extends JpaRepository<CompanySeatGrant, UUID> {

    List<CompanySeatGrant> findByCompanyIdOrderByCreatedAtDesc(UUID companyId);

    @Query("select coalesce(sum(g.seats), 0) from CompanySeatGrant g where g.companyId = :companyId")
    long sumSeats(@Param("companyId") UUID companyId);

    /** Extra seats per company: [companyId, seats]. */
    @Query("select g.companyId, sum(g.seats) from CompanySeatGrant g group by g.companyId")
    List<Object[]> sumSeatsByCompany();
}
