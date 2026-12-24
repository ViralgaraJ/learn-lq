package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.DepartmentDtos.AddToCompaniesRequest;
import com.viralgaraj.lms.dto.DepartmentDtos.AddToCompaniesResult;
import com.viralgaraj.lms.dto.DepartmentDtos.CatalogEntryRequest;
import com.viralgaraj.lms.dto.DepartmentDtos.CatalogEntryResponse;
import com.viralgaraj.lms.service.DepartmentCatalogService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** Standard departments shared across companies (admin only). */
@RestController
@RequestMapping("/department-catalog")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class DepartmentCatalogController {

    private final DepartmentCatalogService service;

    @GetMapping
    public List<CatalogEntryResponse> list() {
        return service.list();
    }

    @PostMapping
    public CatalogEntryResponse create(@Valid @RequestBody CatalogEntryRequest req) {
        return service.create(req);
    }

    @PutMapping("/{id}")
    public CatalogEntryResponse update(@PathVariable UUID id, @Valid @RequestBody CatalogEntryRequest req) {
        return service.update(id, req);
    }

    /**
     * Archives: companies keep their departments; the entry is no longer offered.
     * With {@code permanent=true} it is deleted instead, which is only allowed while no company uses it.
     */
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> archive(@PathVariable UUID id,
                                        @RequestParam(defaultValue = "false") boolean permanent) {
        if (permanent) {
            service.deletePermanently(id);
        } else {
            service.archive(id);
        }
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/companies")
    public AddToCompaniesResult addToCompanies(@PathVariable UUID id, @Valid @RequestBody AddToCompaniesRequest req) {
        return service.addToCompanies(id, req.companyIds());
    }

    /** People in the company's copy must be moved (moveTo) or left unassigned (unassign=true). */
    @DeleteMapping("/{id}/companies/{companyId}")
    public ResponseEntity<Void> removeFromCompany(@PathVariable UUID id, @PathVariable UUID companyId,
                                                  @RequestParam(required = false) UUID moveTo,
                                                  @RequestParam(defaultValue = "false") boolean unassign) {
        service.removeFromCompany(id, companyId, moveTo, unassign);
        return ResponseEntity.noContent().build();
    }
}
