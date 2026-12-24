package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.StatusDtos.AddUpdateRequest;
import com.viralgaraj.lms.dto.StatusDtos.CreateNoticeRequest;
import com.viralgaraj.lms.dto.StatusDtos.Notice;
import com.viralgaraj.lms.dto.StatusDtos.PublicStatus;
import com.viralgaraj.lms.security.SecurityUtils;
import com.viralgaraj.lms.service.status.StatusService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class StatusController {

    private final StatusService statusService;

    /** Public: the status page data. No sign-in, cached for 30 seconds. */
    @GetMapping("/public/status")
    public ResponseEntity<PublicStatus> publicStatus() {
        return ResponseEntity.ok().cacheControl(CacheControl.maxAge(Duration.ofSeconds(30)).cachePublic())
                .body(statusService.publicStatus());
    }

    @GetMapping("/status-notices")
    @PreAuthorize("hasRole('ADMIN')")
    public List<Notice> list() {
        return statusService.list();
    }

    @PostMapping("/status-notices")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Notice> create(@Valid @RequestBody CreateNoticeRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(statusService.create(req, SecurityUtils.currentPrincipal().userId()));
    }

    @PostMapping("/status-notices/{id}/updates")
    @PreAuthorize("hasRole('ADMIN')")
    public Notice addUpdate(@PathVariable UUID id, @Valid @RequestBody AddUpdateRequest req) {
        return statusService.addUpdate(id, req);
    }

    @DeleteMapping("/status-notices/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> delete(@PathVariable UUID id) {
        statusService.delete(id);
        return ResponseEntity.noContent().build();
    }
}
