package com.viralgaraj.lms.common.exception;

/** A self-registered account that an admin/HR has not approved yet tried to sign in. */
public class AwaitingApprovalException extends RuntimeException {

    public AwaitingApprovalException() {
        super("Your access request is still waiting for approval.");
    }
}
