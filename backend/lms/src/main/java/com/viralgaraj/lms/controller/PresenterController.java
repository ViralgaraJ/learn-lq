package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.CatalogDtos.PresenterInput;
import com.viralgaraj.lms.dto.CatalogDtos.PresenterResponse;
import com.viralgaraj.lms.service.PresenterService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/presenters")
@RequiredArgsConstructor
public class PresenterController {

    private final PresenterService presenterService;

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
}
