package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Presenter;
import com.viralgaraj.lms.dto.CatalogDtos.PresenterInput;
import com.viralgaraj.lms.dto.CatalogDtos.PresenterResponse;
import com.viralgaraj.lms.dto.CatalogDtos.SocialDto;
import com.viralgaraj.lms.repository.PresenterRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PresenterServiceTest {

    @Mock PresenterRepository presenterRepository;
    @InjectMocks PresenterService presenterService;

    private PresenterInput input(String slug) {
        return new PresenterInput(slug, "Dr. Nayo", "Coach", "  ", "Bio here",
                List.of(new SocialDto("linkedin", "in/nayo", "https://x")));
    }

    @Test
    void listMapsPresenters() {
        when(presenterRepository.findAllByOrderByNameAsc())
                .thenReturn(List.of(Presenter.builder().slug("nayo").name("Nayo").title("Coach").build()));
        assertThat(presenterService.list()).singleElement().extracting(PresenterResponse::name).isEqualTo("Nayo");
    }

    @Test
    void getThrowsWhenMissing() {
        when(presenterRepository.findBySlug("ghost")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> presenterService.get("ghost")).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void createRejectsDuplicate() {
        when(presenterRepository.existsBySlug("nayo")).thenReturn(true);
        assertThatThrownBy(() -> presenterService.create(input("nayo"))).isInstanceOf(ConflictException.class);
    }

    @Test
    void createBlankPhotoBecomesNullAndAddsSocials() {
        when(presenterRepository.existsBySlug("nayo")).thenReturn(false);
        when(presenterRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        PresenterResponse out = presenterService.create(input("nayo"));
        assertThat(out.id()).isEqualTo("nayo");
        assertThat(out.photoUrl()).isNull();
        assertThat(out.socials()).hasSize(1);
    }

    @Test
    void updateReplacesSocials() {
        Presenter existing = Presenter.builder().slug("nayo").name("Old").title("Old").build();
        when(presenterRepository.findBySlug("nayo")).thenReturn(Optional.of(existing));
        presenterService.update("nayo", input("nayo"));
        assertThat(existing.getName()).isEqualTo("Dr. Nayo");
        assertThat(existing.getSocials()).hasSize(1);
    }
}
