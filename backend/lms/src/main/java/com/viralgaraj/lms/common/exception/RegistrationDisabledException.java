package com.viralgaraj.lms.common.exception;

/** Self-registration has been switched off by an administrator. */
public class RegistrationDisabledException extends RuntimeException {

    public RegistrationDisabledException() {
        super("Self-registration is turned off. Please ask your HR team or administrator to invite you.");
    }
}
