package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.EmailNotificationLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.UUID;

public interface EmailNotificationLogRepository extends JpaRepository<EmailNotificationLog, UUID> {

    boolean existsByTypeAndUserIdAndCourseSlugAndSectionPositionAndDeadlineAndRecipientIgnoreCase(
            String type, UUID userId, String courseSlug, int sectionPosition, LocalDate deadline, String recipient);
}
