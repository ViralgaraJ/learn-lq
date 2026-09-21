package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.DepartmentDtos.CreateDepartmentRequest;
import com.viralgaraj.lms.dto.DepartmentDtos.DepartmentDetail;
import com.viralgaraj.lms.dto.DepartmentDtos.RenameDepartmentRequest;
import com.viralgaraj.lms.service.DepartmentService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/departments")
@RequiredArgsConstructor
public class DepartmentController {

    private final DepartmentService departmentService;

    @GetMapping
    public List<String> list(@RequestParam(required = false) UUID companyId) {
        return departmentService.list(companyId);
    }

    /** Admin management view: every department with its headcount. */
    @GetMapping("/details")
    @PreAuthorize("hasRole('ADMIN')")
    public List<DepartmentDetail> details(@RequestParam(required = false) UUID companyId) {
        return departmentService.details(companyId);
    }

    @PutMapping("/id/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public DepartmentDetail rename(@PathVariable UUID id, @Valid @RequestBody RenameDepartmentRequest req) {
        return departmentService.rename(id, req.name());
    }

    /** Members must be moved (moveTo) or explicitly left unassigned (unassign=true) first. */
    @DeleteMapping("/id/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> deleteById(@PathVariable UUID id,
                                           @RequestParam(required = false) UUID moveTo,
                                           @RequestParam(defaultValue = "false") boolean unassign) {
        departmentService.deleteById(id, moveTo, unassign);
        return ResponseEntity.noContent().build();
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public List<String> create(@Valid @RequestBody CreateDepartmentRequest req,
                               @RequestParam(required = false) UUID companyId) {
        return departmentService.create(req.name(), companyId);
    }

    @DeleteMapping("/{name}")
    @PreAuthorize("hasRole('ADMIN')")
    public List<String> remove(@PathVariable String name,
                               @RequestParam(required = false) UUID companyId) {
        return departmentService.remove(name, companyId);
    }
}
