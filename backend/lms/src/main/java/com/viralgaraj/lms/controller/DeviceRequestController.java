package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.DeviceDtos.DeviceRemovalRequestView;
import com.viralgaraj.lms.service.DeviceService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** Admin queue for users' "let me sign out a device" requests. */
@RestController
@RequestMapping("/device-requests")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class DeviceRequestController {

    private final DeviceService deviceService;

    @GetMapping
    public List<DeviceRemovalRequestView> pending() {
        return deviceService.pendingRequests();
    }

    @PostMapping("/{id}/approve")
    public ResponseEntity<Void> approve(@PathVariable UUID id) {
        deviceService.approve(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/reject")
    public ResponseEntity<Void> reject(@PathVariable UUID id) {
        deviceService.reject(id);
        return ResponseEntity.noContent().build();
    }
}
