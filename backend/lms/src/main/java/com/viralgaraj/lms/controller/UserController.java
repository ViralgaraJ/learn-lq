package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.UserDtos.CreateUserRequest;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.UserDtos.UpdateUserRequest;
import com.viralgaraj.lms.dto.UserDtos.UserPage;
import com.viralgaraj.lms.dto.UserDtos.UserResponse;
import com.viralgaraj.lms.security.SecurityUtils;
import com.viralgaraj.lms.service.UserService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/users")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class UserController {

    private final UserService userService;

    @GetMapping
    public List<UserResponse> list(@RequestParam(required = false) UUID companyId) {
        return userService.list(companyId);
    }

    /** One page of the admin Users table (filters, search and sort run in the database). */
    @GetMapping("/page")
    public UserPage page(@RequestParam(required = false) String q,
                         @RequestParam(required = false) UserService.UserTab tab,
                         @RequestParam(required = false) Role role,
                         @RequestParam(required = false) UUID companyId,
                         @RequestParam(required = false) UserService.UserSort sort,
                         @RequestParam(defaultValue = "0") int page,
                         @RequestParam(defaultValue = "25") int size) {
        return userService.page(new UserService.UserPageQuery(q, tab, role, companyId, sort), page, size);
    }

    @PostMapping
    public ResponseEntity<UserResponse> create(@Valid @RequestBody CreateUserRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(userService.create(req));
    }

    @PutMapping("/{id}")
    public UserResponse update(@PathVariable UUID id, @Valid @RequestBody UpdateUserRequest req) {
        return userService.update(id, req, SecurityUtils.currentPrincipal().userId());
    }

    /** Emails a fresh set-password link to an invited (PENDING) account. */
    @PostMapping("/{id}/resend-invite")
    public ResponseEntity<Void> resendInvite(@PathVariable UUID id) {
        userService.resendInvite(id);
        return ResponseEntity.noContent().build();
    }

    /** Permanently removes an account and its learning data. */
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable UUID id) {
        userService.delete(id, SecurityUtils.currentPrincipal().userId());
        return ResponseEntity.noContent().build();
    }
}
