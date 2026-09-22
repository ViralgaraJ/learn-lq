package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.CompanyCourse;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Set;
import java.util.UUID;

public interface CompanyCourseRepository extends JpaRepository<CompanyCourse, UUID> {

    boolean existsByCompany_IdAndCourse_Id(UUID companyId, UUID courseId);

    List<CompanyCourse> findByCompany_Id(UUID companyId);

    void deleteByCompany_IdAndCourse_Id(UUID companyId, UUID courseId);

    long countByCourse_Id(UUID courseId);

    @Query("select cc.course.id from CompanyCourse cc where cc.company.id = :companyId")
    Set<UUID> findCourseIdsByCompanyId(@Param("companyId") UUID companyId);
}
