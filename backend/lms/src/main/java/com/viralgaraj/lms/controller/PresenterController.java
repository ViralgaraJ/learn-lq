package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.CatalogDtos.PresenterInput;
import com.viralgaraj.lms.dto.CatalogDtos.PresenterResponse;
import com.viralgaraj.lms.service.PresenterPhotoService;
import com.viralgaraj.lms.service.PresenterService;
import com.viralgaraj.lms.service.ProfilePhotoService.Photo;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/presenters")
@RequiredArgsConstructor
public class PresenterController {

    private final PresenterService presenterService;
    private final PresenterPhotoService photoService;

    @GetMapping
    public List<PresenterResponse> list() {
        return presenterService.list();
    }

    @GetMapping("/{id}")
    public PresenterResponse get(@PathVariable String id) {
        return presenterService.get(id);
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<PresenterResponse> create(@Valid @RequestBody PresenterInput input) {
        return ResponseEntity.status(HttpStatus.CREATED).body(presenterService.create(input));
    }

    /** Admin: delete a presenter; if courses use them, {@code force} detaches them first. */
    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> delete(@PathVariable String id, @RequestParam(defaultValue = "false") boolean force) {
        presenterService.delete(id, force);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public PresenterResponse update(@PathVariable String id, @Valid @RequestBody PresenterInput input) {
        return presenterService.update(id, input);
    }

    /** Admin: upload (or replace) the presenter's photo. Returns the new photoUrl. */
    @PutMapping(value = "/{id}/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, String> uploadPhoto(@PathVariable String id, @RequestParam("file") MultipartFile file) throws IOException {
        return Map.of("photoUrl", photoService.upload(id, file.getBytes()));
    }

    @DeleteMapping("/{id}/photo")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> removePhoto(@PathVariable String id) {
        photoService.remove(id);
        return ResponseEntity.noContent().build();
    }

    /** Any signed-in user. URLs carry ?v=<version>, so the photo at a given URL never changes and can be cached. */
    @GetMapping("/{id}/photo")
    public ResponseEntity<byte[]> photo(@PathVariable String id) {
        Photo p = photoService.get(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(p.contentType()))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePrivate())
                .body(p.data());
    }
}
