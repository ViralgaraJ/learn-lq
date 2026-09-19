package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.DeviceRemovalRequest;
import com.viralgaraj.lms.domain.RefreshToken;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.DeviceRemovalStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DeviceRemovalRequestRepository extends JpaRepository<DeviceRemovalRequest, UUID> {

    List<DeviceRemovalRequest> findByStatusOrderByCreatedAtAsc(DeviceRemovalStatus status);

    Optional<DeviceRemovalRequest> findByRefreshTokenAndStatus(RefreshToken refreshToken, DeviceRemovalStatus status);

    boolean existsByUserAndRefreshTokenAndStatus(User user, RefreshToken refreshToken, DeviceRemovalStatus status);
}
