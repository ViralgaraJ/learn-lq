package com.viralgaraj.lms.common.exception;

/**
 * The password was right, but the account can't be used: it's deactivated, not set up
 * yet, or its company is deactivated. Only ever thrown after the password has been
 * checked, so it reveals nothing to someone guessing emails; the sign-in page shows its
 * message instead of "Invalid email or password".
 */
public class AccountUnavailableException extends UnauthorizedException {
    public AccountUnavailableException(String message) {
        super(message);
    }
}
