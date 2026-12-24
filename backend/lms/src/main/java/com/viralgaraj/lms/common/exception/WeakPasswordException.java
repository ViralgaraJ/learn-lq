package com.viralgaraj.lms.common.exception;

/** A new password breaks {@code PasswordPolicy}; answered as 400 with code WEAK_PASSWORD. */
public class WeakPasswordException extends RuntimeException {
    public WeakPasswordException(String message) {
        super(message);
    }
}
