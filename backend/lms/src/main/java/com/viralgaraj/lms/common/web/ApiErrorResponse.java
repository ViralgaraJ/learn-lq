package com.viralgaraj.lms.common.web;

import java.time.Instant;

/**
 * Standard error envelope. {@code message} matches what the frontend reads from
 * a non-2xx response; the rest is extra diagnostic context.
 */
public record ApiErrorResponse(
        String message,
        String code,
        String field,
        int status,
        String path,
        Instant timestamp
) {
    public static ApiErrorResponse of(String message, String code, int status, String path) {
        return new ApiErrorResponse(message, code, null, status, path, Instant.now());
    }

    public static ApiErrorResponse of(String message, String code, String field, int status, String path) {
        return new ApiErrorResponse(message, code, field, status, path, Instant.now());
    }
}
