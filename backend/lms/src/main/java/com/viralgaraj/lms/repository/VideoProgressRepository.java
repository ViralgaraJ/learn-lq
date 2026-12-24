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

    /** (userId, sectionId) of every lesson video these users have finished: one query for many employees. */
    @Query("SELECT vp.user.id, vp.section.id FROM VideoProgress vp WHERE vp.user.id IN :userIds "
            + "AND vp.status = com.viralgaraj.lms.domain.enums.ContentStatus.COMPLETED")
    List<Object[]> findCompletedSectionIds(@Param("userIds") java.util.Collection<UUID> userIds);

    /** (userId, sectionId, when) of every lesson video these users have finished; rows without a completion time fall back to their last update. */
    @Query("SELECT vp.user.id, vp.section.id, COALESCE(vp.completedAt, vp.updatedAt) FROM VideoProgress vp WHERE vp.user.id IN :userIds "
            + "AND vp.status = com.viralgaraj.lms.domain.enums.ContentStatus.COMPLETED")
    List<Object[]> findCompletedSectionTimes(@Param("userIds") java.util.Collection<UUID> userIds);

    /** (userId, completedAt) of lesson videos these users finished since {@code since}. */
    @Query("SELECT vp.user.id, vp.completedAt FROM VideoProgress vp WHERE vp.user.id IN :userIds "
            + "AND vp.status = com.viralgaraj.lms.domain.enums.ContentStatus.COMPLETED AND vp.completedAt >= :since")
    List<Object[]> findCompletionTimes(@Param("userIds") java.util.Collection<UUID> userIds, @Param("since") java.time.Instant since);

    /** Creates the (user, lesson) row if it doesn't exist yet; a no-op when it does. */
    @org.springframework.data.jpa.repository.Modifying
    @Query(value = """
            INSERT INTO video_progress (user_id, section_id, status) VALUES (:userId, :sectionId, 'PENDING')
            ON CONFLICT (user_id, section_id) DO NOTHING""", nativeQuery = true)
    int insertIfAbsent(@Param("userId") UUID userId, @Param("sectionId") UUID sectionId);

    /** The (user, lesson) row, locked until the transaction ends so concurrent heartbeats queue up. */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT vp FROM VideoProgress vp WHERE vp.user = :user AND vp.section = :section")
    Optional<VideoProgress> lockByUserAndSection(@Param("user") User user, @Param("section") Section section);

    List<VideoProgress> findByUser(User user);

    List<VideoProgress> findByUserAndSection_Course(User user, Course course);

    boolean existsBySection_Course_Id(UUID courseId);

    boolean existsBySection(Section section);

    long countBySection(Section section);

    /**
     * Employees who have started the course: active ones who watched any part of any lesson
     * (A3). The same definition as analytics' "in progress" + "completed".
     */
    @Query("""
            select count(distinct vp.user.id) from VideoProgress vp
            where vp.section.course.id = :courseId and vp.user.role = com.viralgaraj.lms.domain.enums.Role.EMPLOYEE
              and vp.user.status = com.viralgaraj.lms.domain.enums.UserStatus.ACTIVE
              and (vp.status = com.viralgaraj.lms.domain.enums.ContentStatus.COMPLETED or vp.furthestPositionSeconds > 0)
            """)
    long countEmployees(@Param("courseId") UUID courseId);

    /** (userId, courseId) for every series these users have started: watched any part of any lesson (A3). */
    @Query("""
            select distinct vp.user.id, vp.section.course.id from VideoProgress vp
            where vp.user.id in :userIds
              and (vp.status = com.viralgaraj.lms.domain.enums.ContentStatus.COMPLETED or vp.furthestPositionSeconds > 0)
            """)
    List<Object[]> findStartedCourseIds(@Param("userIds") java.util.Collection<UUID> userIds);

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
