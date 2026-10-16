package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.SeatPackage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SeatPackageRepository extends JpaRepository<SeatPackage, UUID> {

    List<SeatPackage> findAllByOrderBySortOrderAscSeatsAsc();

    List<SeatPackage> findByActiveTrueOrderBySortOrderAscSeatsAsc();
}
