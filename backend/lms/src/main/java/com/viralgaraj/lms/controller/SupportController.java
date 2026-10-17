package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.SupportDtos.SupportContactSettings;
import com.viralgaraj.lms.dto.SupportDtos.SupportContactView;
import com.viralgaraj.lms.dto.SupportDtos.UpdateSupportContactRequest;
import com.viralgaraj.lms.security.SecurityUtils;
import com.viralgaraj.lms.service.SupportContactService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * The support hotline and email. Everyone signed in can read them; only admins change them.
 * The sign-in page reads them from /auth/support-contact (public), when an admin allows it.
 */
@RestController
@RequiredArgsConstructor
public class SupportController {

    private final SupportContactService service;

    @GetMapping("/support/contact")
    public SupportContactView contact() {
        return service.contact();
    }

    /** Public: 204 when there's nothing to show on the sign-in page. */
    @GetMapping("/auth/support-contact")
    public ResponseEntity<SupportContactView> publicContact() {
        return service.publicContact().map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    @GetMapping("/support/contact/settings")
    @PreAuthorize("hasRole('ADMIN')")
    public SupportContactSettings settings() {
        return service.settings();
    }

    @PutMapping("/support/contact")
    @PreAuthorize("hasRole('ADMIN')")
    public SupportContactSettings update(@Valid @RequestBody UpdateSupportContactRequest req) {
        return service.update(req, SecurityUtils.currentPrincipal().userId());
    }
}
