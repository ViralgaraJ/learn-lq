package com.viralgaraj.lms.common.exception;

import com.viralgaraj.lms.domain.enums.SessionRevokeReason;
import lombok.Getter;

/** The device session behind a request or refresh has ended; the client must sign in again. */
@Getter
public class SessionRevokedException extends UnauthorizedException {

    private final SessionRevokeReason reason;

    public SessionRevokedException(SessionRevokeReason reason) {
        super("Your session has ended. Please sign in again.");
        this.reason = reason;
    }
}
