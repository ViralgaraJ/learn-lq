package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.domain.PlatformSettings;
import com.viralgaraj.lms.dto.DeviceDtos.UpdateSettingsRequest;
import com.viralgaraj.lms.repository.PlatformSettingsRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PlatformSettingsServiceTest {

    @Mock PlatformSettingsRepository repository;
    @InjectMocks PlatformSettingsService service;

    @Test
    void maxDevicesPerUserDefaultsWhenNoRowExistsYet() {
        when(repository.findFirstByOrderByCreatedAtAsc()).thenReturn(Optional.empty());
        assertThat(service.maxDevicesPerUser()).isEqualTo(3);
    }

    @Test
    void maxDevicesPerUserReadsExistingRow() {
        when(repository.findFirstByOrderByCreatedAtAsc())
                .thenReturn(Optional.of(PlatformSettings.builder().maxDevicesPerUser(5).build()));
        assertThat(service.maxDevicesPerUser()).isEqualTo(5);
    }

    @Test
    void getCreatesRowLazilyOnFirstUse() {
        when(repository.findFirstByOrderByCreatedAtAsc()).thenReturn(Optional.empty());
        when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        PlatformSettings settings = service.get();
        assertThat(settings.getMaxDevicesPerUser()).isEqualTo(3);
    }

    @Test
    void updateRejectsBelowOne() {
        assertThatThrownBy(() -> service.update(new UpdateSettingsRequest(0)))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void updatePersistsNewLimit() {
        PlatformSettings existing = PlatformSettings.builder().maxDevicesPerUser(3).build();
        when(repository.findFirstByOrderByCreatedAtAsc()).thenReturn(Optional.of(existing));

        var response = service.update(new UpdateSettingsRequest(7));
        assertThat(response.maxDevicesPerUser()).isEqualTo(7);
        assertThat(existing.getMaxDevicesPerUser()).isEqualTo(7);
    }
}
