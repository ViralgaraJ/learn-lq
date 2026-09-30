package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.Section;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface QuizRepository extends JpaRepository<Quiz, UUID> {

    /** Every lesson that has a quiz (quizzes are global, so this list is small). */
    @org.springframework.data.jpa.repository.Query("SELECT q.section.id FROM Quiz q")
    List<UUID> findAllSectionIds();

    Optional<Quiz> findBySection(Section section);

    Optional<Quiz> findByCourse_SlugAndSection_Position(String courseSlug, int position);

    List<Quiz> findByCourse_SlugOrderBySection_PositionAsc(String courseSlug);

    boolean existsBySection(Section section);

    long countByCourse_Id(UUID courseId);
}
