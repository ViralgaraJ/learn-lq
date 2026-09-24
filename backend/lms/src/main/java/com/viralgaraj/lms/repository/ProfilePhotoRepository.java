package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.ProfilePhoto;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface ProfilePhotoRepository extends JpaRepository<ProfilePhoto, UUID> {
}
