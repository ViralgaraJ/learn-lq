package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.EmployeeSchedule;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface EmployeeScheduleRepository extends JpaRepository<EmployeeSchedule, UUID> {
    // id is the user's UUID; findById / findAll come from JpaRepository.
}
