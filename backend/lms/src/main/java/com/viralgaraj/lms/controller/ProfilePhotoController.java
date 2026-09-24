package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.security.SecurityUtils;
import com.viralgaraj.lms.service.ProfilePhotoService;
import com.viralgaraj.lms.service.ProfilePhotoService.Photo;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;

/** Profile photos: upload / remove your own, and serve them (any signed-in user, scoped in the service). */
@RestController
@RequestMapping("/profile-photos")
@RequiredArgsConstructor
public class ProfilePhotoController {

    private final ProfilePhotoService service;

    @PutMapping(value = "/me", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, String> upload(@RequestParam("file") MultipartFile file) throws IOException {
        String url = service.upload(SecurityUtils.currentPrincipal().userId(), file.getBytes());
        return Map.of("avatarUrl", url);
    }

    @DeleteMapping("/me")
    public ResponseEntity<Void> remove() {
        service.remove(SecurityUtils.currentPrincipal().userId());
        return ResponseEntity.noContent().build();
    }

    /** URLs carry ?v=<version>, so the photo at a given URL never changes and can be cached. */
    @GetMapping("/{userId}")
    public ResponseEntity<byte[]> get(@PathVariable UUID userId) {
        Photo p = service.get(userId, SecurityUtils.currentPrincipal());
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(p.contentType()))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePrivate())
                .body(p.data());
    }
}
