package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.SettingsDtos.PlatformSettingsResponse;
import com.viralgaraj.lms.dto.SettingsDtos.SystemStatus;
import com.viralgaraj.lms.dto.SettingsDtos.UpdatePlatformSettingsRequest;
import com.viralgaraj.lms.security.SecurityUtils;
import com.viralgaraj.lms.service.PlatformSettingsService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Platform-wide settings and system status. Admin only. */
@RestController
@RequestMapping("/settings")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class SettingsController {

    private final PlatformSettingsService settingsService;

    @GetMapping
    public PlatformSettingsResponse get() {
        return settingsService.get();
    }

    @PutMapping
    public PlatformSettingsResponse update(@Valid @RequestBody UpdatePlatformSettingsRequest req) {
        return settingsService.update(req, SecurityUtils.currentPrincipal().userId());
    }

    @GetMapping("/system")
    public SystemStatus system() {
        return settingsService.system();
    }
}
