package com.viralgaraj.lms.domain.enums;

/** Why a device session ended. Shown to the user on the sign-in page. */
public enum SessionRevokeReason {
    LOGOUT,
    /** Same browser signed in again; its old session was replaced. */
    REPLACED,
    /** Signed out to make room for a new device (SIGN_OUT_OLDEST). */
    LIMIT_EVICTED,
    /** The user signed it out from another device (Profile → Your devices, or the sign-in page). */
    SIGNED_OUT_ELSEWHERE,
    /** An admin or HR user ended it. */
    ADMIN,
    PASSWORD_CHANGED,
    /** Account deactivated, moved company, role changed or company deactivated. */
    ACCOUNT_CHANGED,
    /** An already-rotated refresh token was presented: likely stolen. */
    REUSE_DETECTED,
    EXPIRED
}
