package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Presenter;
import com.viralgaraj.lms.domain.PresenterPhoto;
import com.viralgaraj.lms.repository.PresenterPhotoRepository;
import com.viralgaraj.lms.repository.PresenterRepository;
import com.viralgaraj.lms.service.ProfilePhotoService.Photo;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * Admin-uploaded presenter photos. The bytes live in {@code presenter_photos};
 * {@code presenters.photo_url} is set to the serving path plus a version, so every
 * place that already shows photoUrl picks up the new photo.
 */
@Service
@RequiredArgsConstructor
public class PresenterPhotoService {

    private final PresenterPhotoRepository photos;
    private final PresenterRepository presenters;

    /** Stores the photo and returns the presenter's new photo URL. */
    @Transactional
    public String upload(String slug, byte[] data) {
        if (data == null || data.length == 0) {
            throw new BadRequestException("Choose an image to upload.");
        }
        if (data.length > ProfilePhotoService.MAX_BYTES) {
            throw new BadRequestException("The image must be 2 MB or smaller.");
        }
        String type = ProfilePhotoService.detectType(data);
        if (type == null) {
            throw new BadRequestException("Please upload a PNG, JPEG or WebP image.");
        }
        Presenter presenter = find(slug);
        Instant now = Instant.now();
        photos.save(PresenterPhoto.builder().presenterId(presenter.getId()).contentType(type).data(data).updatedAt(now).build());
        presenter.setPhotoUrl(pathFor(slug, now));
        return presenter.getPhotoUrl();
    }

    @Transactional
    public void remove(String slug) {
        Presenter presenter = find(slug);
        photos.findById(presenter.getId()).ifPresent(photos::delete);
        presenter.setPhotoUrl(null);
    }

    /** Any signed-in user: presenters are shown to everyone who takes or manages a series. */
    @Transactional(readOnly = true)
    public Photo get(String slug) {
        PresenterPhoto p = photos.findById(find(slug).getId())
                .orElseThrow(() -> new ResourceNotFoundException("Photo not found"));
        return new Photo(p.getContentType(), p.getData());
    }

    /** True when {@code url} is this presenter's uploaded photo (any version). */
    static boolean isUploaded(String slug, String url) {
        return url != null && url.startsWith("/presenters/" + slug + "/photo");
    }

    static String pathFor(String slug, Instant version) {
        return "/presenters/" + slug + "/photo?v=" + version.toEpochMilli();
    }

    private Presenter find(String slug) {
        return presenters.findBySlug(slug).orElseThrow(() -> ResourceNotFoundException.of("Presenter", slug));
    }
}
