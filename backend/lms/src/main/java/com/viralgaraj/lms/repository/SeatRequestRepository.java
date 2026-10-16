package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.SeatRequest;
import com.viralgaraj.lms.domain.enums.SeatRequestStatus;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SeatRequestRepository extends JpaRepository<SeatRequest, UUID> {

    @EntityGraph(attributePaths = "company")
    List<SeatRequest> findByStatusOrderByCreatedAtAsc(SeatRequestStatus status);

    @EntityGraph(attributePaths = "company")
    List<SeatRequest> findTop100ByStatusNotOrderByCreatedAtDesc(SeatRequestStatus status);

    List<SeatRequest> findTop20ByCompany_IdOrderByCreatedAtDesc(UUID companyId);

    Optional<SeatRequest> findFirstByCompany_IdAndStatus(UUID companyId, SeatRequestStatus status);

    long countByStatus(SeatRequestStatus status);
}
