package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.ReviewProgress;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;

public interface ReviewProgressRepository extends JpaRepository<ReviewProgress, UUID> {

    Optional<ReviewProgress> findByUserAndSection(User user, Section section);

    /** Creates the (user, lesson) row if it doesn't exist yet; a no-op when it does. */
    @Modifying
    @Query(value = """
            INSERT INTO review_progress (user_id, section_id) VALUES (:userId, :sectionId)
            ON CONFLICT (user_id, section_id) DO NOTHING""", nativeQuery = true)
    int insertIfAbsent(@Param("userId") UUID userId, @Param("sectionId") UUID sectionId);

    /** The (user, lesson) row, locked until the transaction ends so concurrent heartbeats queue up. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT rp FROM ReviewProgress rp WHERE rp.user = :user AND rp.section = :section")
    Optional<ReviewProgress> lockByUserAndSection(@Param("user") User user, @Param("section") Section section);
}
