package com.viralgaraj.lms.domain.enums;

/** What happens when a sign-in would exceed the device limit. */
public enum SessionLimitMode {
    /** The new sign-in succeeds; the least recently used device is signed out. */
    SIGN_OUT_OLDEST,
    /** The new sign-in is refused until a device is signed out. */
    BLOCK_NEW
}
