package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.ProfilePhoto;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.repository.ProfilePhotoRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.AuthPrincipal;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ProfilePhotoServiceTest {

    @Mock ProfilePhotoRepository photos;
    @Mock UserRepository users;
    @Mock AuditService auditService;
    @InjectMocks ProfilePhotoService service;

    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0x00, 0x01};
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
    private static final byte[] WEBP = {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'E', 'B', 'P'};

    private User user(UUID companyId) {
        Company c = new Company();
        c.setId(companyId);
        User u = new User();
        u.setId(UUID.randomUUID());
        u.setCompany(c);
        return u;
    }

    @Test
    void detectsImageTypesFromTheBytes() {
        assertThat(ProfilePhotoService.detectType(JPEG)).isEqualTo("image/jpeg");
        assertThat(ProfilePhotoService.detectType(PNG)).isEqualTo("image/png");
        assertThat(ProfilePhotoService.detectType(WEBP)).isEqualTo("image/webp");
        assertThat(ProfilePhotoService.detectType("<svg onload=x>".getBytes())).isNull();
    }

    @Test
    void uploadStoresThePhotoAndPointsAvatarUrlAtIt() {
        User u = user(UUID.randomUUID());
        when(users.findById(u.getId())).thenReturn(Optional.of(u));

        String url = service.upload(u.getId(), JPEG);

        ArgumentCaptor<ProfilePhoto> saved = ArgumentCaptor.forClass(ProfilePhoto.class);
        verify(photos).save(saved.capture());
        assertThat(saved.getValue().getContentType()).isEqualTo("image/jpeg");
        assertThat(url).startsWith("/profile-photos/" + u.getId() + "?v=");
        assertThat(u.getAvatarUrl()).isEqualTo(url);
    }

    @Test
    void rejectsNonImagesAndEmptyUploads() {
        UUID id = UUID.randomUUID();
        assertThatThrownBy(() -> service.upload(id, "hello".getBytes())).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.upload(id, new byte[0])).isInstanceOf(BadRequestException.class);
        verify(photos, never()).save(any());
    }

    @Test
    void removeClearsThePhotoAndAvatarUrl() {
        User u = user(UUID.randomUUID());
        u.setAvatarUrl("/profile-photos/x?v=1");
        ProfilePhoto p = ProfilePhoto.builder().userId(u.getId()).build();
        when(photos.findById(u.getId())).thenReturn(Optional.of(p));
        when(users.findById(u.getId())).thenReturn(Optional.of(u));

        service.remove(u.getId());

        verify(photos).delete(p);
        assertThat(u.getAvatarUrl()).isNull();
    }

    @Test
    void photosAreVisibleWithinTheCompanyButNotAcrossCompanies() {
        UUID acme = UUID.randomUUID();
        User owner = user(acme);
        when(users.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(photos.findById(owner.getId())).thenReturn(Optional.of(
                ProfilePhoto.builder().userId(owner.getId()).contentType("image/png").data(PNG).updatedAt(Instant.now()).build()));

        AuthPrincipal colleague = new AuthPrincipal(UUID.randomUUID(), "c@acme.com", Role.EMPLOYEE, acme, null);
        assertThat(service.get(owner.getId(), colleague).contentType()).isEqualTo("image/png");

        AuthPrincipal outsider = new AuthPrincipal(UUID.randomUUID(), "o@globex.com", Role.HR, UUID.randomUUID(), null);
        assertThatThrownBy(() -> service.get(owner.getId(), outsider)).isInstanceOf(ResourceNotFoundException.class);

        AuthPrincipal admin = new AuthPrincipal(UUID.randomUUID(), "a@lms.com", Role.ADMIN, UUID.randomUUID(), null);
        assertThat(service.get(owner.getId(), admin).data()).isEqualTo(PNG);
    }
}
