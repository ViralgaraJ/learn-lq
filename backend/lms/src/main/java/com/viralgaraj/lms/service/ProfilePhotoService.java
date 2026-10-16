package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.ProfilePhoto;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.repository.ProfilePhotoRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.AuthPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;

/**
 * Self-service profile photos. The image bytes live in {@code profile_photos};
 * {@code users.avatar_url} is set to the serving path plus a version, so every
 * place that already shows avatarUrl picks up the new photo.
 */
@Service
@RequiredArgsConstructor
public class ProfilePhotoService {

    /** The browser resizes to 256px first, so real uploads are a few tens of KB. */
    static final int MAX_BYTES = 2 * 1024 * 1024;

    private final ProfilePhotoRepository photos;
    private final UserRepository users;
    private final AuditService auditService;

    public record Photo(String contentType, byte[] data) {}

    /** Stores the photo and returns the user's new avatar URL. */
    @Transactional
    public String upload(UUID userId, byte[] data) {
        if (data == null || data.length == 0) {
            throw new BadRequestException("Choose an image to upload.");
        }
        if (data.length > MAX_BYTES) {
            throw new BadRequestException("The image must be 2 MB or smaller.");
        }
        String type = detectType(data);
        if (type == null) {
            throw new BadRequestException("Please upload a PNG, JPEG or WebP image.");
        }
        User user = users.findById(userId).orElseThrow(() -> new ResourceNotFoundException("User not found"));
        Instant now = Instant.now();
        photos.save(ProfilePhoto.builder().userId(userId).contentType(type).data(data).updatedAt(now).build());
        user.setAvatarUrl(pathFor(userId, now));
        auditService.record(AuditAction.PROFILE_PHOTO_UPDATED, null, "Updated their profile photo", null);
        return user.getAvatarUrl();
    }

    @Transactional
    public void remove(UUID userId) {
        photos.findById(userId).ifPresent(photos::delete);
        users.findById(userId).ifPresent(u -> {
            if (u.getAvatarUrl() != null) {
                auditService.record(AuditAction.PROFILE_PHOTO_REMOVED, null, "Removed their profile photo", null);
            }
            u.setAvatarUrl(null);
        });
    }

    /** Your own photo, anyone's for an admin, otherwise only people in your company. */
    @Transactional(readOnly = true)
    public Photo get(UUID userId, AuthPrincipal viewer) {
        if (!viewer.userId().equals(userId) && viewer.role() != Role.ADMIN) {
            UUID company = users.findById(userId).map(u -> u.getCompany().getId()).orElse(null);
            if (company == null || !company.equals(viewer.companyId())) {
                throw new ResourceNotFoundException("Photo not found");
            }
        }
        ProfilePhoto p = photos.findById(userId).orElseThrow(() -> new ResourceNotFoundException("Photo not found"));
        return new Photo(p.getContentType(), p.getData());
    }

    static String pathFor(UUID userId, Instant version) {
        return "/profile-photos/" + userId + "?v=" + version.toEpochMilli();
    }

    /** Trust the bytes, not the declared content type. */
    static String detectType(byte[] d) {
        if (d.length >= 8 && (d[0] & 0xFF) == 0x89 && d[1] == 'P' && d[2] == 'N' && d[3] == 'G') {
            return "image/png";
        }
        if (d.length >= 3 && (d[0] & 0xFF) == 0xFF && (d[1] & 0xFF) == 0xD8 && (d[2] & 0xFF) == 0xFF) {
            return "image/jpeg";
        }
        if (d.length >= 12 && d[0] == 'R' && d[1] == 'I' && d[2] == 'F' && d[3] == 'F'
                && d[8] == 'W' && d[9] == 'E' && d[10] == 'B' && d[11] == 'P') {
            return "image/webp";
        }
        return null;
    }
}
