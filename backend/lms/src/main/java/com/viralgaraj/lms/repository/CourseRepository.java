package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Course;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CourseRepository extends JpaRepository<Course, UUID> {

    Optional<Course> findBySlug(String slug);

    boolean existsBySlug(String slug);

    boolean existsByPhase(int phase);

    List<Course> findByPresenters_Slug(String presenterSlug);

    boolean existsByPhaseAndSlugNot(int phase, String slug);

    List<Course> findAllByOrderByPhaseAsc();
}
