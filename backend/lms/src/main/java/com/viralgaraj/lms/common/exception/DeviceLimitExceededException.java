package com.viralgaraj.lms.common.exception;

import com.viralgaraj.lms.dto.DeviceDtos.DeviceView;

import java.util.List;

/** Thrown when a login would exceed the account's configured device limit. */
public class DeviceLimitExceededException extends RuntimeException {

    private final String requestToken;
    private final List<DeviceView> devices;

    public DeviceLimitExceededException(String requestToken, List<DeviceView> devices) {
        super("You've reached the maximum number of signed-in devices for this account.");
        this.requestToken = requestToken;
        this.devices = devices;
    }

    public String requestToken() {
        return requestToken;
    }

    public List<DeviceView> devices() {
        return devices;
    }
}
