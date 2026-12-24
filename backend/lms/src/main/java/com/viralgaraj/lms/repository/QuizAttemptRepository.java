package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.QuizAttempt;
import com.viralgaraj.lms.domain.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface QuizAttemptRepository extends JpaRepository<QuizAttempt, UUID> {

    List<QuizAttempt> findByUserAndQuizOrderByAttemptNumberAsc(User user, Quiz quiz);

    int countByUserAndQuiz(User user, Quiz quiz);

    List<QuizAttempt> findByUserAndQuiz_Course(User user, Course course);

    /** (userId, sectionId) of every lesson quiz these users have passed: one query for many employees. */
    @Query("SELECT DISTINCT a.user.id, a.quiz.section.id FROM QuizAttempt a WHERE a.passed = true AND a.user.id IN :userIds")
    List<Object[]> findPassedSectionIds(@org.springframework.data.repository.query.Param("userIds") java.util.Collection<UUID> userIds);

    /** (userId, sectionId, when) of the first pass of each lesson quiz these users have passed. */
    @Query("SELECT a.user.id, a.quiz.section.id, MIN(COALESCE(a.completedAt, a.startedAt)) FROM QuizAttempt a "
            + "WHERE a.passed = true AND a.user.id IN :userIds GROUP BY a.user.id, a.quiz.section.id")
    List<Object[]> findPassedSectionTimes(@org.springframework.data.repository.query.Param("userIds") java.util.Collection<UUID> userIds);

    List<QuizAttempt> findByQuiz(Quiz quiz);

    boolean existsByQuiz_Course_Id(UUID courseId);

    long countByQuiz_Id(UUID quizId);

    /** Per quiz: [quizId, attempts, distinct employees, average score %] over employees' attempts. */
    @Query("""
            select a.quiz.id, count(a), count(distinct a.user.id), avg(a.scorePct) from QuizAttempt a
            where a.user.role = com.viralgaraj.lms.domain.enums.Role.EMPLOYEE
            group by a.quiz.id
            """)
    List<Object[]> attemptStatsPerQuiz();

    /** Per quiz: [quizId, distinct employees who have passed]. */
    @Query("""
            select a.quiz.id, count(distinct a.user.id) from QuizAttempt a
            where a.passed = true and a.user.role = com.viralgaraj.lms.domain.enums.Role.EMPLOYEE
            group by a.quiz.id
            """)
    List<Object[]> passersPerQuiz();

    /** Per quiz, one company's people only: [quizId, attempts, distinct people, average score %]. */
    @Query("""
            select a.quiz.id, count(a), count(distinct a.user.id), avg(a.scorePct) from QuizAttempt a
            where a.user.company.id = :companyId
            group by a.quiz.id
            """)
    List<Object[]> attemptStatsPerQuizForCompany(@org.springframework.data.repository.query.Param("companyId") UUID companyId);

    /** Per quiz, one company's people only: [quizId, distinct people who have passed]. */
    @Query("""
            select a.quiz.id, count(distinct a.user.id) from QuizAttempt a
            where a.passed = true and a.user.company.id = :companyId
            group by a.quiz.id
            """)
    List<Object[]> passersPerQuizForCompany(@org.springframework.data.repository.query.Param("companyId") UUID companyId);
}
