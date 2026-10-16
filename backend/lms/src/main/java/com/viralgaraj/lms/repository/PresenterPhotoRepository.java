package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.PresenterPhoto;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface PresenterPhotoRepository extends JpaRepository<PresenterPhoto, UUID> {
}
