package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.SeriesFeedback;
import com.viralgaraj.lms.domain.enums.FeedbackStatus;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SeriesFeedbackRepository extends JpaRepository<SeriesFeedback, UUID>,
        JpaSpecificationExecutor<SeriesFeedback> {

    Optional<SeriesFeedback> findByCourse_IdAndUser_Id(UUID courseId, UUID userId);

    @EntityGraph(attributePaths = {"course", "repliedBy"})
    List<SeriesFeedback> findByUser_IdOrderByCreatedAtDesc(UUID userId);

    long countByStatus(FeedbackStatus status);

    @Query("select count(f) from SeriesFeedback f where f.user.id = :userId and f.reply is not null and f.replySeenAt is null")
    long countUnreadReplies(@Param("userId") UUID userId);

    @Modifying
    @Query("update SeriesFeedback f set f.replySeenAt = :now where f.user.id = :userId and f.reply is not null and f.replySeenAt is null")
    int markRepliesSeen(@Param("userId") UUID userId, @Param("now") Instant now);

    /** Per series: count, average overall rating, and how many are still NEW. */
    @Query("""
            select f.course.id, count(f), avg(f.rating), sum(case when f.status = com.viralgaraj.lms.domain.enums.FeedbackStatus.NEW then 1 else 0 end)
            from SeriesFeedback f group by f.course.id""")
    List<Object[]> statsByCourse();

    /** Count per overall rating (1–5). */
    @Query("select f.rating, count(f) from SeriesFeedback f group by f.rating")
    List<Object[]> ratingDistribution();

    @Query("select f.status, count(f) from SeriesFeedback f group by f.status")
    List<Object[]> countByStatusAll();

    @Query("select avg(f.rating), sum(case when f.wouldRecommend = true then 1 else 0 end), sum(case when f.wouldRecommend is not null then 1 else 0 end) from SeriesFeedback f")
    List<Object[]> overall();

    // Same figures for one company (HR's view).

    @Query("""
            select f.course.id, count(f), avg(f.rating), sum(case when f.status = com.viralgaraj.lms.domain.enums.FeedbackStatus.NEW then 1 else 0 end)
            from SeriesFeedback f where f.company.id = :companyId group by f.course.id""")
    List<Object[]> statsByCourseForCompany(@Param("companyId") UUID companyId);

    @Query("select f.rating, count(f) from SeriesFeedback f where f.company.id = :companyId group by f.rating")
    List<Object[]> ratingDistributionForCompany(@Param("companyId") UUID companyId);

    @Query("select f.status, count(f) from SeriesFeedback f where f.company.id = :companyId group by f.status")
    List<Object[]> countByStatusForCompany(@Param("companyId") UUID companyId);

    @Query("select avg(f.rating), sum(case when f.wouldRecommend = true then 1 else 0 end), sum(case when f.wouldRecommend is not null then 1 else 0 end) from SeriesFeedback f where f.company.id = :companyId")
    List<Object[]> overallForCompany(@Param("companyId") UUID companyId);
}
