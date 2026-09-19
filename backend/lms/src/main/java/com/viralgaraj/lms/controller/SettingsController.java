package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.DeviceDtos.SettingsResponse;
import com.viralgaraj.lms.dto.DeviceDtos.UpdateSettingsRequest;
import com.viralgaraj.lms.service.PlatformSettingsService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/settings")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class SettingsController {

    private final PlatformSettingsService settingsService;

    @GetMapping
    public SettingsResponse get() {
        return settingsService.view();
    }

    @PutMapping
    public SettingsResponse update(@Valid @RequestBody UpdateSettingsRequest req) {
        return settingsService.update(req);
    }
}
