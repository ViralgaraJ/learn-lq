package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.ProgressDtos.CourseUserProgressResponse;
import com.viralgaraj.lms.dto.ProgressDtos.MarkVideoRequest;
import com.viralgaraj.lms.dto.ProgressDtos.SubmitAttemptRequest;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.AuthPrincipal;
import com.viralgaraj.lms.security.SecurityUtils;
import com.viralgaraj.lms.service.ProgressService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/progress")
@RequiredArgsConstructor
public class ProgressController {

    private final ProgressService progressService;
    private final UserRepository userRepository;

    @GetMapping("/{userId}/{courseSlug}")
    public CourseUserProgressResponse get(@PathVariable UUID userId,
                                          @PathVariable String courseSlug,
                                          @AuthenticationPrincipal AuthPrincipal principal) {
        assertSelfOrPrivileged(principal, userId);
        return progressService.getForUserCourse(userId, courseSlug);
    }

    @PostMapping("/{userId}/{courseSlug}/video")
    public CourseUserProgressResponse markVideoComplete(@PathVariable UUID userId,
                                                        @PathVariable String courseSlug,
                                                        @Valid @RequestBody MarkVideoRequest req,
                                                        @AuthenticationPrincipal AuthPrincipal principal) {
        // Videos complete by being watched (see VideoService.heartbeat). Only an admin may
        // record one as watched by hand, e.g. for a session attended in person.
        if (principal == null || principal.role() != Role.ADMIN) {
            throw new AccessDeniedException("Lesson videos are completed by watching them.");
        }
        return progressService.markVideoComplete(userId, courseSlug, req.sectionId());
    }

    @PostMapping("/{userId}/{courseSlug}/attempt")
    public CourseUserProgressResponse submitAttempt(@PathVariable UUID userId,
                                                    @PathVariable String courseSlug,
                                                    @Valid @RequestBody SubmitAttemptRequest req,
                                                    @AuthenticationPrincipal AuthPrincipal principal) {
        // A quiz attempt is the employee's own work: nobody submits one for someone else.
        if (principal == null || !principal.userId().equals(userId)) {
            throw new AccessDeniedException("You can only take quizzes for yourself.");
        }
        return progressService.submitAttempt(userId, courseSlug, req);
    }

    /** Employees may only touch their own progress; HR/Admin may read/act on anyone's. */
    private void assertSelfOrPrivileged(AuthPrincipal principal, UUID userId) {
        if (principal == null) {
            throw new AccessDeniedException("Authentication required");
        }
        if (principal.role() == Role.EMPLOYEE) {
            if (!principal.userId().equals(userId)) {
                throw new AccessDeniedException("You can only access your own progress");
            }
            return;
        }
        // HR/ADMIN act on others, but HR only within their own company.
        if (principal.role() == Role.HR) {
            User target = userRepository.findById(userId)
                    .orElseThrow(() -> ResourceNotFoundException.of("User", userId));
            SecurityUtils.assertSameCompanyOrAdmin(
                    target.getCompany() != null ? target.getCompany().getId() : null);
        }
    }
}
