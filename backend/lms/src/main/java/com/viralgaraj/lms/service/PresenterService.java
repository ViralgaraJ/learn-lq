package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Presenter;
import com.viralgaraj.lms.domain.PresenterSocial;
import com.viralgaraj.lms.dto.CatalogDtos.PresenterInput;
import com.viralgaraj.lms.dto.CatalogDtos.PresenterResponse;
import com.viralgaraj.lms.dto.CatalogDtos.SocialDto;
import com.viralgaraj.lms.repository.PresenterRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
public class PresenterService {

    private final PresenterRepository presenterRepository;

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
        if (presenterRepository.existsBySlug(input.id())) {
            throw new ConflictException("Presenter already exists: " + input.id());
        }
        Presenter presenter = Presenter.builder()
                .slug(input.id())
                .name(input.name())
                .title(input.title())
                .photoUrl(emptyToNull(input.photoUrl()))
                .bio(input.bio())
                .build();
        applySocials(presenter, input.socials());
        return PresenterResponse.from(presenterRepository.save(presenter));
    }

    @Transactional
    public PresenterResponse update(String slug, PresenterInput input) {
        Presenter presenter = presenterRepository.findBySlug(slug)
                .orElseThrow(() -> ResourceNotFoundException.of("Presenter", slug));
        presenter.setName(input.name());
        presenter.setTitle(input.title());
        presenter.setPhotoUrl(emptyToNull(input.photoUrl()));
        presenter.setBio(input.bio());
        presenter.getSocials().clear();
        applySocials(presenter, input.socials());
        return PresenterResponse.from(presenter);
    }

    private void applySocials(Presenter presenter, List<SocialDto> socials) {
        if (socials == null) {
            return;
        }
        int position = 0;
        for (SocialDto s : socials) {
            presenter.addSocial(PresenterSocial.builder()
                    .kind(s.kind())
                    .label(s.label())
                    .href(s.href())
                    .position(position++)
                    .build());
        }
    }

    private static String emptyToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }
}
