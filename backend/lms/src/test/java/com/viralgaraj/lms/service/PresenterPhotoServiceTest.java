package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Presenter;
import com.viralgaraj.lms.domain.PresenterPhoto;
import com.viralgaraj.lms.repository.PresenterPhotoRepository;
import com.viralgaraj.lms.repository.PresenterRepository;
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
class PresenterPhotoServiceTest {

    @Mock PresenterPhotoRepository photos;
    @Mock PresenterRepository presenters;
    @InjectMocks PresenterPhotoService service;

    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0x00, 0x01};

    private Presenter nayo() {
        Presenter p = Presenter.builder().slug("nayo").name("Nayo").title("Coach").bio("Bio").build();
        p.setId(UUID.randomUUID());
        when(presenters.findBySlug("nayo")).thenReturn(Optional.of(p));
        return p;
    }

    @Test
    void uploadStoresThePhotoAndPointsPhotoUrlAtIt() {
        Presenter p = nayo();

        String url = service.upload("nayo", JPEG);

        ArgumentCaptor<PresenterPhoto> saved = ArgumentCaptor.forClass(PresenterPhoto.class);
        verify(photos).save(saved.capture());
        assertThat(saved.getValue().getPresenterId()).isEqualTo(p.getId());
        assertThat(saved.getValue().getContentType()).isEqualTo("image/jpeg");
        assertThat(url).startsWith("/presenters/nayo/photo?v=");
        assertThat(p.getPhotoUrl()).isEqualTo(url);
    }

    @Test
    void uploadRejectsNonImagesAndOversizedFiles() {
        assertThatThrownBy(() -> service.upload("nayo", "<svg onload=x>".getBytes()))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.upload("nayo", new byte[ProfilePhotoService.MAX_BYTES + 1]))
                .isInstanceOf(BadRequestException.class);
        verify(photos, never()).save(any());
    }

    @Test
    void removeDeletesThePhotoAndClearsPhotoUrl() {
        Presenter p = nayo();
        p.setPhotoUrl("/presenters/nayo/photo?v=1");
        PresenterPhoto stored = PresenterPhoto.builder().presenterId(p.getId()).build();
        when(photos.findById(p.getId())).thenReturn(Optional.of(stored));

        service.remove("nayo");

        verify(photos).delete(stored);
        assertThat(p.getPhotoUrl()).isNull();
    }

    @Test
    void getServesTheStoredPhotoOr404() {
        Presenter p = nayo();
        when(photos.findById(p.getId())).thenReturn(
                Optional.of(PresenterPhoto.builder().contentType("image/jpeg").data(JPEG).updatedAt(Instant.now()).build()),
                Optional.empty());

        assertThat(service.get("nayo").data()).isEqualTo(JPEG);
        assertThatThrownBy(() -> service.get("nayo")).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void recognisesItsOwnPhotoPaths() {
        assertThat(PresenterPhotoService.isUploaded("nayo", "/presenters/nayo/photo?v=5")).isTrue();
        assertThat(PresenterPhotoService.isUploaded("nayo", "https://cdn.example/nayo.jpg")).isFalse();
        assertThat(PresenterPhotoService.isUploaded("nayo", null)).isFalse();
    }
}
