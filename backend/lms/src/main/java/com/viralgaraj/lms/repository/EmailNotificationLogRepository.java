package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.EmailNotificationLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public interface EmailNotificationLogRepository
        extends JpaRepository<EmailNotificationLog, UUID>, JpaSpecificationExecutor<EmailNotificationLog> {

    /** Emails sent since {@code since}, as [companyId, type, count]. */
    @Query("select l.companyId, l.type, count(l) from EmailNotificationLog l where l.sentAt >= :since group by l.companyId, l.type")
    List<Object[]> countsSince(@Param("since") Instant since);

    /** Most recent send per company, as [companyId, lastSentAt]. */
    @Query("select l.companyId, max(l.sentAt) from EmailNotificationLog l group by l.companyId")
    List<Object[]> lastSentPerCompany();

    boolean existsByTypeAndUserIdAndCourseSlugAndSectionPositionAndDeadlineAndRecipientIgnoreCase(
            String type, UUID userId, String courseSlug, int sectionPosition, LocalDate deadline, String recipient);

    /** Lesson renumbering: keep "already emailed about this lesson" attached to the same lesson. */
    @Modifying(flushAutomatically = true)
    @Query("update EmailNotificationLog l set l.sectionPosition = :to where l.courseSlug = :slug and l.sectionPosition = :from")
    int movePosition(@Param("slug") String slug, @Param("from") int from, @Param("to") int to);

    @Modifying(flushAutomatically = true)
    @Query("delete from EmailNotificationLog l where l.courseSlug = :slug and l.sectionPosition = :position")
    int deletePosition(@Param("slug") String slug, @Param("position") int position);
}
