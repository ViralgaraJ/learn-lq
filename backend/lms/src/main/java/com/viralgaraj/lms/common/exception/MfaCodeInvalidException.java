package com.viralgaraj.lms.common.exception;

/** Wrong authenticator or recovery code (401 MFA_CODE_INVALID). */
public class MfaCodeInvalidException extends RuntimeException {
    public MfaCodeInvalidException(String message) {
        super(message);
    }
}
