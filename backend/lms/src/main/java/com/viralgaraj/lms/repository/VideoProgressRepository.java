package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.VideoProgress;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface VideoProgressRepository extends JpaRepository<VideoProgress, UUID> {

    Optional<VideoProgress> findByUserAndSection(User user, Section section);

    List<VideoProgress> findByUser(User user);

    List<VideoProgress> findByUserAndSection_Course(User user, Course course);

    boolean existsBySection_Course_Id(UUID courseId);

    boolean existsBySection(Section section);

    long countBySection(Section section);

    /** Employees who have started (any lesson) the course. */
    @Query("""
            select count(distinct vp.user.id) from VideoProgress vp
            where vp.section.course.id = :courseId and vp.user.role = com.viralgaraj.lms.domain.enums.Role.EMPLOYEE
            """)
    long countEmployees(@Param("courseId") UUID courseId);

    /** Employees of one company who have started (any lesson) the course — used when un-assigning it from them. */
    @Query("""
            select count(distinct vp.user.id) from VideoProgress vp
            where vp.section.course.id = :courseId and vp.user.company.id = :companyId
              and vp.user.role = com.viralgaraj.lms.domain.enums.Role.EMPLOYEE
            """)
    long countEmployeesForCompany(@Param("courseId") UUID courseId, @Param("companyId") UUID companyId);

    /** Per employee: how many lessons of the course they have completed. */
    @Query("""
            select count(vp) from VideoProgress vp
            where vp.section.course.id = :courseId and vp.status = com.viralgaraj.lms.domain.enums.ContentStatus.COMPLETED
              and vp.user.role = com.viralgaraj.lms.domain.enums.Role.EMPLOYEE
            group by vp.user.id
            """)
    List<Long> completedLessonCounts(@Param("courseId") UUID courseId);
}
