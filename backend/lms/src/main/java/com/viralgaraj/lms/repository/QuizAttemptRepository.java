package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.QuizAttempt;
import com.viralgaraj.lms.domain.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface QuizAttemptRepository extends JpaRepository<QuizAttempt, UUID> {

    List<QuizAttempt> findByUserAndQuizOrderByAttemptNumberAsc(User user, Quiz quiz);

    int countByUserAndQuiz(User user, Quiz quiz);

    List<QuizAttempt> findByUserAndQuiz_Course(User user, Course course);

    List<QuizAttempt> findByQuiz(Quiz quiz);
}
