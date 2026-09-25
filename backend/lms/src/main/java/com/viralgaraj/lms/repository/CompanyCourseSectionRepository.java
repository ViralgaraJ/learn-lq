package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.CompanyCourseSection;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface CompanyCourseSectionRepository extends JpaRepository<CompanyCourseSection, UUID> {

    List<CompanyCourseSection> findByCompany_IdAndCourse_Id(UUID companyId, UUID courseId);

    /**
     * A real bulk DELETE, executed immediately — not a derived delete-by query
     * (which loads + removes entities via the persistence context, so it gets
     * flushed AFTER pending inserts and would collide with the rows a
     * following saveAll() is about to (re)insert).
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from CompanyCourseSection c where c.company.id = :companyId and c.course.id = :courseId")
    void deleteByCompany_IdAndCourse_Id(UUID companyId, UUID courseId);

    /** Lesson renumbering: every company's override for lesson {@code from} now refers to lesson {@code to}. */
    @Modifying(flushAutomatically = true)
    @Query("update CompanyCourseSection c set c.sectionPosition = :to where c.course.id = :courseId and c.sectionPosition = :from")
    int movePosition(@Param("courseId") UUID courseId, @Param("from") int from, @Param("to") int to);

    @Modifying(flushAutomatically = true)
    @Query("delete from CompanyCourseSection c where c.course.id = :courseId and c.sectionPosition = :position")
    int deletePosition(@Param("courseId") UUID courseId, @Param("position") int position);
}
