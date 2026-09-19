package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.DeviceDtos.DeviceView;
import com.viralgaraj.lms.dto.UserDtos.CreateUserRequest;
import com.viralgaraj.lms.dto.UserDtos.UpdateUserRequest;
import com.viralgaraj.lms.dto.UserDtos.UserResponse;
import com.viralgaraj.lms.service.DeviceService;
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
    private final DeviceService deviceService;

    @GetMapping
    public List<UserResponse> list(@RequestParam(required = false) UUID companyId) {
        return userService.list(companyId);
    }

    @PostMapping
    public ResponseEntity<UserResponse> create(@Valid @RequestBody CreateUserRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(userService.create(req));
    }

    @PutMapping("/{id}")
    public UserResponse update(@PathVariable UUID id, @Valid @RequestBody UpdateUserRequest req) {
        return userService.update(id, req);
    }

    @GetMapping("/{id}/devices")
    public List<DeviceView> devices(@PathVariable UUID id) {
        return deviceService.devicesForUser(id);
    }

    /** Sign a device out immediately — no approval step, since an admin is already doing the approving. */
    @DeleteMapping("/{id}/devices/{deviceId}")
    public ResponseEntity<Void> revokeDevice(@PathVariable UUID id, @PathVariable UUID deviceId) {
        deviceService.adminRevoke(id, deviceId);
        return ResponseEntity.noContent().build();
    }
}
