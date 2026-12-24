package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.security.AuthPrincipal;
import com.viralgaraj.lms.security.SecurityUtils;
import com.viralgaraj.lms.service.privacy.PersonalDataEraser;
import com.viralgaraj.lms.service.privacy.PersonalDataEraser.CompanyErasure;
import com.viralgaraj.lms.service.privacy.PersonalDataExporter;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.Locale;
import java.util.UUID;

/**
 * Data protection: a person can download their own data; admins can download anyone's, download a
 * whole company before it leaves, and erase that company for good. Single people are erased with the
 * existing user / employee delete, which now also clears every copy of their details.
 */
@RestController
@RequiredArgsConstructor
public class PrivacyController {

    private final PersonalDataExporter exporter;
    private final PersonalDataEraser eraser;

    public record EraseCompanyRequest(@NotBlank @Size(max = 200) String confirmName) {
    }

    /** Any signed-in user: everything kept about them, as a JSON file. */
    @GetMapping("/auth/me/data-export")
    public ResponseEntity<byte[]> myData(@AuthenticationPrincipal AuthPrincipal principal) {
        AuthPrincipal me = principal != null ? principal : SecurityUtils.currentPrincipal();
        return file(exporter.exportUserJson(me.userId()), "my-data-" + LocalDate.now() + ".json", MediaType.APPLICATION_JSON);
    }

    @GetMapping("/users/{id}/data-export")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<byte[]> userData(@PathVariable UUID id) {
        return file(exporter.exportUserJson(id), "user-data-" + id + ".json", MediaType.APPLICATION_JSON);
    }

    @GetMapping("/companies/{id}/data-export")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<byte[]> companyData(@PathVariable UUID id) {
        return file(exporter.exportCompanyZip(id), "company-data-" + id + "-" + LocalDate.now() + ".zip",
                MediaType.parseMediaType("application/zip"));
    }

    @PostMapping("/companies/{id}/erase")
    @PreAuthorize("hasRole('ADMIN')")
    public CompanyErasure eraseCompany(@PathVariable UUID id, @Valid @RequestBody EraseCompanyRequest req) {
        return eraser.eraseCompany(id, req.confirmName(), SecurityUtils.currentPrincipal().companyId());
    }

    private static ResponseEntity<byte[]> file(byte[] body, String name, MediaType type) {
        String safe = name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9._-]", "-");
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + safe + "\"")
                .cacheControl(CacheControl.noStore())
                .contentType(type)
                .body(body);
    }
}
