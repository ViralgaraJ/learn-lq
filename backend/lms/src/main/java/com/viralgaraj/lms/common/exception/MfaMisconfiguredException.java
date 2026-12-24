package com.viralgaraj.lms.common.exception;

/** Admins have two-factor set up but the encryption key is missing or wrong (503 MFA_MISCONFIGURED). */
public class MfaMisconfiguredException extends RuntimeException {
    public MfaMisconfiguredException(String message) {
        super(message);
    }
}
