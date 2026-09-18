package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Section;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SectionRepository extends JpaRepository<Section, UUID> {

    Optional<Section> findByCourseAndPosition(Course course, int position);

    List<Section> findByCourseOrderByPositionAsc(Course course);
}
