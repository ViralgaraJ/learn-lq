package com.viralgaraj.lms.common.exception;

import com.viralgaraj.lms.dto.SessionDtos.SessionResponse;
import lombok.Getter;

import java.util.List;

/** A BLOCK_NEW device limit refused a sign-in; carries the devices the user may sign out. */
@Getter
public class SessionLimitException extends RuntimeException {

    private final int maxDevices;
    private final List<SessionResponse> devices;

    public SessionLimitException(int maxDevices, List<SessionResponse> devices) {
        super(maxDevices == 1
                ? "You're already signed in on another device. Sign out there, or choose a device to sign out below."
                : "You're signed in on " + devices.size() + " devices, the most allowed. Choose a device to sign out.");
        this.maxDevices = maxDevices;
        this.devices = devices;
    }
}
