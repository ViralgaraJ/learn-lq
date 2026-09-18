package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.VideoProgress;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface VideoProgressRepository extends JpaRepository<VideoProgress, UUID> {

    Optional<VideoProgress> findByUserAndSection(User user, Section section);

    List<VideoProgress> findByUser(User user);

    List<VideoProgress> findByUserAndSection_Course(User user, Course course);
}
