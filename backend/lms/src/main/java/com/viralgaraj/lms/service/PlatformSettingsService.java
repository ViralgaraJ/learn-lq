package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.domain.PlatformSettings;
import com.viralgaraj.lms.dto.DeviceDtos.SettingsResponse;
import com.viralgaraj.lms.dto.DeviceDtos.UpdateSettingsRequest;
import com.viralgaraj.lms.repository.PlatformSettingsRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class PlatformSettingsService {

    private final PlatformSettingsRepository repository;

    /** The single settings row, created with defaults on first use. */
    @Transactional
    public PlatformSettings get() {
        return repository.findFirstByOrderByCreatedAtAsc()
                .orElseGet(() -> repository.save(PlatformSettings.builder().build()));
    }

    @Transactional(readOnly = true)
    public int maxDevicesPerUser() {
        return repository.findFirstByOrderByCreatedAtAsc()
                .map(PlatformSettings::getMaxDevicesPerUser)
                .orElse(3); // matches PlatformSettings' own default, for the not-yet-created case
    }

    @Transactional
    public SettingsResponse view() {
        return new SettingsResponse(get().getMaxDevicesPerUser());
    }

    @Transactional
    public SettingsResponse update(UpdateSettingsRequest req) {
        if (req.maxDevicesPerUser() < 1) {
            throw new BadRequestException("maxDevicesPerUser must be at least 1");
        }
        PlatformSettings settings = get();
        settings.setMaxDevicesPerUser(req.maxDevicesPerUser());
        return new SettingsResponse(settings.getMaxDevicesPerUser());
    }
}
