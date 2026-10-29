package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Broadcast;
import com.viralgaraj.lms.domain.Company;
import org.springframework.data.jpa.repository.JpaRepository;

import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

public interface BroadcastRepository extends JpaRepository<Broadcast, UUID> {

    List<Broadcast> findByCompanyOrderBySentAtDesc(Company company);

    /** A company's broadcasts plus global ones (null company). */
    List<Broadcast> findByCompany_IdOrCompanyIsNullOrderBySentAtDesc(UUID companyId);

    List<Broadcast> findAllByOrderBySentAtDesc();

    /** Records that {@code userId} has opened the announcement now (again, when they already had). */
    @Modifying
    @Query(value = """
            INSERT INTO broadcast_reads (broadcast_id, user_id, read_at) VALUES (:broadcastId, :userId, now())
            ON CONFLICT (broadcast_id, user_id) DO UPDATE SET read_at = now()""", nativeQuery = true)
    void markRead(@Param("broadcastId") UUID broadcastId, @Param("userId") UUID userId);

    /** (broadcastId, readAt) of every announcement {@code userId} has opened. */
    @Query(value = "SELECT broadcast_id, read_at FROM broadcast_reads WHERE user_id = :userId", nativeQuery = true)
    List<Object[]> readTimes(@Param("userId") UUID userId);

    /** (broadcastId, number of people who have opened it) for these announcements. */
    @Query(value = "SELECT broadcast_id, COUNT(*) FROM broadcast_reads WHERE broadcast_id IN (:ids) GROUP BY broadcast_id",
            nativeQuery = true)
    List<Object[]> seenCounts(@Param("ids") java.util.Collection<UUID> ids);

    /** Records the outcome of the (asynchronous) email delivery for a broadcast. */
    @Modifying
    @Transactional
    @Query("update Broadcast b set b.emailSent = :sent, b.emailFailed = :failed where b.id = :id")
    void recordEmailResult(@Param("id") UUID id, @Param("sent") int sent, @Param("failed") int failed);
}
