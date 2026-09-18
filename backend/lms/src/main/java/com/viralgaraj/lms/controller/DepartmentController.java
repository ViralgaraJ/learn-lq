package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.DepartmentDtos.CreateDepartmentRequest;
import com.viralgaraj.lms.service.DepartmentService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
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
