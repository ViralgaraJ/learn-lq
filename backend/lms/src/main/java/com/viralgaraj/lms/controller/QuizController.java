package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.QuizDtos.QuizInput;
import com.viralgaraj.lms.dto.QuizDtos.QuizResponse;
import com.viralgaraj.lms.security.AuthPrincipal;
import com.viralgaraj.lms.service.QuizService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/quizzes")
@RequiredArgsConstructor
public class QuizController {

    private final QuizService quizService;

    /**
     * Generic list endpoint:
     * - courseSlug + sectionId  → single quiz (or null)
     * - courseSlug only         → quizzes for that course
     * - no params               → all quizzes
     * Employee callers receive quizzes with option.correct stripped.
     */
    @GetMapping
    public Object list(@RequestParam(required = false) String courseSlug,
                       @RequestParam(required = false) Integer sectionId,
                       @AuthenticationPrincipal AuthPrincipal principal) {
        boolean includeCorrect = isPrivileged(principal);
        if (courseSlug != null && sectionId != null) {
            return quizService.getForSection(courseSlug, sectionId, includeCorrect);
        }
        if (courseSlug != null) {
            return quizService.listForCourse(courseSlug, includeCorrect);
        }
        return quizService.list(includeCorrect);
    }

    /** Admin: every quiz with its course, lesson and employee results. */
    @GetMapping("/admin/overview")
    @PreAuthorize("hasRole('ADMIN')")
    public java.util.List<com.viralgaraj.lms.dto.QuizDtos.QuizAdminRow> adminOverview() {
        return quizService.adminOverview();
    }

    /** HR: every quiz visible to their own company, with that company's employees' results. ADMIN must pass companyId. */
    @GetMapping("/company-overview")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public java.util.List<com.viralgaraj.lms.dto.QuizDtos.QuizAdminRow> companyOverview(@RequestParam(required = false) UUID companyId) {
        UUID scope = com.viralgaraj.lms.security.SecurityUtils.resolveCompanyScope(companyId);
        if (scope == null) {
            throw new com.viralgaraj.lms.common.exception.BadRequestException("A company is required.");
        }
        return quizService.companyOverview(scope);
    }

    @GetMapping("/{id}")
    public QuizResponse get(@PathVariable UUID id, @AuthenticationPrincipal AuthPrincipal principal) {
        return quizService.get(id, isPrivileged(principal));
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<QuizResponse> create(@Valid @RequestBody QuizInput input) {
        return ResponseEntity.status(HttpStatus.CREATED).body(quizService.create(input));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public QuizResponse update(@PathVariable UUID id, @Valid @RequestBody QuizInput input) {
        return quizService.update(id, input);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> remove(@PathVariable UUID id, @RequestParam(defaultValue = "false") boolean force) {
        quizService.remove(id, force);
        return ResponseEntity.noContent().build();
    }

    private boolean isPrivileged(AuthPrincipal principal) {
        return principal != null && (principal.role() == Role.ADMIN || principal.role() == Role.HR);
    }
}
