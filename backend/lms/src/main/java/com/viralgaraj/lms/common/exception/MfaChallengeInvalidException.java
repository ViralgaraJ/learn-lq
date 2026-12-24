package com.viralgaraj.lms.common.exception;

/** The admin's sign-in step expired, was used, or had too many wrong codes (400 MFA_CHALLENGE_INVALID). */
public class MfaChallengeInvalidException extends RuntimeException {
    public MfaChallengeInvalidException(String message) {
        super(message);
    }
}
