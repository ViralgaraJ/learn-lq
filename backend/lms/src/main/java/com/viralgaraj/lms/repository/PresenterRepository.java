package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Presenter;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PresenterRepository extends JpaRepository<Presenter, UUID> {

    Optional<Presenter> findBySlug(String slug);

    boolean existsBySlug(String slug);

    List<Presenter> findAllByOrderByNameAsc();
}
