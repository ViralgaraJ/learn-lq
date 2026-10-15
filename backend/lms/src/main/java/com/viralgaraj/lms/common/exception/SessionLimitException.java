package com.viralgaraj.lms.common.exception;

import com.viralgaraj.lms.domain.enums.SessionLimitMode;
import com.viralgaraj.lms.dto.SessionDtos.SessionResponse;
import lombok.Getter;

import java.util.List;

/**
 * A sign-in reached the device limit. Under BLOCK_NEW it is refused outright: the user
 * sees where they're signed in, but only signing out on one of those devices, or an
 * admin / HR, can free a slot. Under SIGN_OUT_OLDEST the sign-in page asks first: it
 * shows the devices, with the least recently used preselected to be signed out.
 */
@Getter
public class SessionLimitException extends RuntimeException {

    private final SessionLimitMode mode;
    private final int maxDevices;
    /** The other devices signed in, oldest first. */
    private final List<SessionResponse> devices;
    /** SIGN_OUT_OLDEST: how many of them must be signed out to sign in here. */
    private final int signOutCount;
    /** SIGN_OUT_OLDEST: the ones that would go by default (least recently used). */
    private final List<String> suggestedSessionIds;

    private SessionLimitException(String message, SessionLimitMode mode, int maxDevices, List<SessionResponse> devices,
                                  int signOutCount, List<String> suggestedSessionIds) {
        super(message);
        this.mode = mode;
        this.maxDevices = maxDevices;
        this.devices = devices;
        this.signOutCount = signOutCount;
        this.suggestedSessionIds = suggestedSessionIds;
    }

    /** BLOCK_NEW: no way in from here. */
    public static SessionLimitException blocked(int maxDevices, List<SessionResponse> devices) {
        String message = maxDevices == 1
                ? "You're already signed in on another device, and only one is allowed. Sign out there first, "
                  + "or ask your administrator to sign that device out."
                : "You're signed in on " + devices.size() + " devices, the most allowed. Sign out on one of them first, "
                  + "or ask your administrator to sign one out.";
        return new SessionLimitException(message, SessionLimitMode.BLOCK_NEW, maxDevices, devices, 0, List.of());
    }

    /** SIGN_OUT_OLDEST: confirm which device(s) to sign out; {@code devices} oldest first. */
    public static SessionLimitException confirmSignOut(int maxDevices, List<SessionResponse> devices, int signOutCount) {
        List<String> suggested = devices.stream().limit(signOutCount).map(SessionResponse::id).toList();
        String message = maxDevices == 1
                ? "You're already signed in on another device. Signing in here will sign it out."
                : "You're signed in on " + devices.size() + " devices, the most allowed. Signing in here will sign out "
                  + (signOutCount == 1 ? "the one you used least recently" : "the " + signOutCount + " you used least recently")
                  + ", or choose " + (signOutCount == 1 ? "another" : "others") + " below.";
        return new SessionLimitException(message, SessionLimitMode.SIGN_OUT_OLDEST, maxDevices, devices,
                signOutCount, suggested);
    }
}
