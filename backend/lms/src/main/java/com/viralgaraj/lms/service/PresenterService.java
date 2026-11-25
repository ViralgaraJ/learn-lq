package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Presenter;
import com.viralgaraj.lms.domain.PresenterSocial;
import com.viralgaraj.lms.dto.CatalogDtos.PresenterInput;
import com.viralgaraj.lms.dto.CatalogDtos.PresenterResponse;
import com.viralgaraj.lms.dto.CatalogDtos.SocialDto;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.PresenterPhotoRepository;
import com.viralgaraj.lms.repository.PresenterRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
public class PresenterService {

    private final PresenterRepository presenterRepository;
    private final CourseRepository courseRepository;
    private final PresenterPhotoRepository photoRepository;

    private static final java.util.regex.Pattern SLUG = java.util.regex.Pattern.compile("^[a-z0-9]+(-[a-z0-9]+)*$");

    @Transactional(readOnly = true)
    public List<PresenterResponse> list() {
        return presenterRepository.findAllByOrderByNameAsc().stream()
                .map(PresenterResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public PresenterResponse get(String slug) {
        return presenterRepository.findBySlug(slug)
                .map(PresenterResponse::from)
                .orElseThrow(() -> ResourceNotFoundException.of("Presenter", slug));
    }

    @Transactional
    public PresenterResponse create(PresenterInput input) {
        if (!SLUG.matcher(input.id()).matches() || input.id().length() > 80) {
            throw new BadRequestException("ID must be lowercase letters, numbers and dashes (max 80 characters).");
        }
        validate(input);
        if (presenterRepository.existsBySlug(input.id())) {
            throw new ConflictException("Presenter already exists: " + input.id());
        }
        Presenter presenter = Presenter.builder()
                .slug(input.id())
                .name(input.name())
                .title(input.title())
                .photoUrl(emptyToNull(input.photoUrl()))
                .bio(trimToEmpty(input.bio()))
                .build();
        applySocials(presenter, input.socials());
        return PresenterResponse.from(presenterRepository.save(presenter));
    }

    @Transactional
    public PresenterResponse update(String slug, PresenterInput input) {
        Presenter presenter = presenterRepository.findBySlug(slug)
                .orElseThrow(() -> ResourceNotFoundException.of("Presenter", slug));
        validate(input);
        presenter.setName(input.name());
        presenter.setTitle(input.title());
        // An uploaded photo is replaced only through its own endpoint; anything else here drops it.
        if (!PresenterPhotoService.isUploaded(slug, input.photoUrl())) {
            photoRepository.findById(presenter.getId()).ifPresent(photoRepository::delete);
            presenter.setPhotoUrl(emptyToNull(input.photoUrl()));
        }
        presenter.setBio(trimToEmpty(input.bio()));
        presenter.getSocials().clear();
        applySocials(presenter, input.socials());
        return PresenterResponse.from(presenter);
    }

    /** Deletes a presenter. Courses using them must be detached, which needs {@code force}. */
    @Transactional
    public void delete(String slug, boolean force) {
        Presenter presenter = presenterRepository.findBySlug(slug)
                .orElseThrow(() -> ResourceNotFoundException.of("Presenter", slug));
        List<Course> used = courseRepository.findByPresenters_Slug(slug);
        if (!used.isEmpty() && !force) {
            String titles = used.stream().map(Course::getTitle).collect(java.util.stream.Collectors.joining(", "));
            throw new ConflictException(presenter.getName() + " presents " + used.size()
                    + " series (" + titles
                    + "). Deleting removes them from those series — confirm to continue.");
        }
        used.forEach(c -> c.getPresenters().remove(presenter));
        presenterRepository.delete(presenter);
    }

    private static void validate(PresenterInput input) {
        String name = input.name().trim();
        if (name.length() < 2 || name.length() > 100) {
            throw new BadRequestException("Name must be 2 to 100 characters.");
        }
        String photo = input.photoUrl();
        if (photo != null && !photo.isBlank() && !photo.startsWith("https://") && !photo.startsWith("http://") && !photo.startsWith("/")) {
            throw new BadRequestException("Photo must be an http(s) URL.");
        }
        if (input.socials() != null) {
            for (SocialDto s : input.socials()) {
                String href = s.href() == null ? "" : s.href().toLowerCase();
                if (!href.startsWith("https://") && !href.startsWith("http://") && !href.startsWith("mailto:")) {
                    throw new BadRequestException("Links must start with https://, http:// or mailto:");
                }
            }
        }
    }

    private void applySocials(Presenter presenter, List<SocialDto> socials) {
        if (socials == null) {
            return;
        }
        int position = 0;
        for (SocialDto s : socials) {
            presenter.addSocial(PresenterSocial.builder()
                    .kind(s.kind())
                    .label(trimToEmpty(s.label()))
                    .href(s.href())
                    .position(position++)
                    .build());
        }
    }

    /** Bio and link labels are optional; the columns are NOT NULL, so blank is stored as "". */
    private static String trimToEmpty(String value) {
        return value == null ? "" : value.trim();
    }

    private static String emptyToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }
}
