package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.EmployeeDtos.BulkImportResponse;
import com.viralgaraj.lms.dto.EmployeeDtos.CreateEmployeeRequest;
import com.viralgaraj.lms.dto.EmployeeDtos.EmployeeResponse;
import com.viralgaraj.lms.service.EmployeeService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/employees")
@RequiredArgsConstructor
public class EmployeeController {

    private final EmployeeService employeeService;

    @GetMapping
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public List<EmployeeResponse> list(@RequestParam(required = false) UUID companyId) {
        return employeeService.list(companyId);
    }

    /** One page of the roster, searched, filtered and sorted on the server. HR is held to their own company. */
    @GetMapping("/page")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public com.viralgaraj.lms.dto.EmployeeDtos.EmployeePage page(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) EmployeeService.EmployeeTab tab,
            @RequestParam(required = false) String department,
            @RequestParam(required = false) UUID companyId,
            @RequestParam(required = false) EmployeeService.EmployeeSort sort,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {
        return employeeService.page(new EmployeeService.EmployeePageQuery(q, tab, department, companyId, sort), page, size);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public EmployeeResponse get(@PathVariable UUID id) {
        return employeeService.get(id);
    }

    /** HR/ADMIN: change an employee's name and/or department (own company only for HR). */
    @PatchMapping("/{id}")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public EmployeeResponse update(@PathVariable UUID id,
                                   @Valid @RequestBody com.viralgaraj.lms.dto.EmployeeDtos.UpdateEmployeeRequest req) {
        return employeeService.update(id, req);
    }

    /** HR/ADMIN: activate or deactivate an employee's account. */
    @PatchMapping("/{id}/status")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public EmployeeResponse setStatus(@PathVariable UUID id, @RequestParam String value) {
        return employeeService.setStatus(id, value);
    }

    /** HR/ADMIN: re-send the set-password invitation to an employee stuck in PENDING. */
    @PostMapping("/{id}/resend-invite")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public ResponseEntity<Void> resendInvite(@PathVariable UUID id) {
        employeeService.resendInvite(id);
        return ResponseEntity.noContent().build();
    }

    /** ADMIN only: permanently remove an employee. HR can deactivate but not delete. */
    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> delete(@PathVariable UUID id) {
        employeeService.remove(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public ResponseEntity<EmployeeResponse> create(@Valid @RequestBody CreateEmployeeRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(employeeService.create(req));
    }

    /** Bulk-onboard employees from a CSV. HR imports into their own company; ADMIN must pass companyId. */
    @PostMapping(value = "/import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public BulkImportResponse bulkImport(@RequestParam("file") MultipartFile file,
                                         @RequestParam(required = false) UUID companyId) {
        return employeeService.bulkImport(file, companyId);
    }
}
