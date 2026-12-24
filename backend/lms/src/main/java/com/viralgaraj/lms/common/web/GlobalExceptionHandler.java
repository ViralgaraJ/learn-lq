package com.viralgaraj.lms.common.web;

import com.viralgaraj.lms.common.exception.AwaitingApprovalException;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.common.exception.TooManyRequestsException;
import com.viralgaraj.lms.common.exception.UnauthorizedException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ApiErrorResponse> handleNotFound(ResourceNotFoundException ex, HttpServletRequest req) {
        return build(HttpStatus.NOT_FOUND, ex.getMessage(), "NOT_FOUND", null, req);
    }

    @ExceptionHandler(BadRequestException.class)
    public ResponseEntity<ApiErrorResponse> handleBadRequest(BadRequestException ex, HttpServletRequest req) {
        return build(HttpStatus.BAD_REQUEST, ex.getMessage(), "BAD_REQUEST", null, req);
    }

    @ExceptionHandler(com.viralgaraj.lms.common.exception.WeakPasswordException.class)
    public ResponseEntity<ApiErrorResponse> handleWeakPassword(com.viralgaraj.lms.common.exception.WeakPasswordException ex,
                                                               HttpServletRequest req) {
        return build(HttpStatus.BAD_REQUEST, ex.getMessage(), "WEAK_PASSWORD", "password", req);
    }

    @ExceptionHandler(com.viralgaraj.lms.common.exception.MfaChallengeInvalidException.class)
    public ResponseEntity<ApiErrorResponse> handleMfaChallenge(RuntimeException ex, HttpServletRequest req) {
        return build(HttpStatus.BAD_REQUEST, ex.getMessage(), "MFA_CHALLENGE_INVALID", null, req);
    }

    @ExceptionHandler(com.viralgaraj.lms.common.exception.MfaCodeInvalidException.class)
    public ResponseEntity<ApiErrorResponse> handleMfaCode(RuntimeException ex, HttpServletRequest req) {
        return build(HttpStatus.UNAUTHORIZED, ex.getMessage(), "MFA_CODE_INVALID", "code", req);
    }

    @ExceptionHandler(com.viralgaraj.lms.common.exception.MfaMisconfiguredException.class)
    public ResponseEntity<ApiErrorResponse> handleMfaMisconfigured(RuntimeException ex, HttpServletRequest req) {
        return build(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage(), "MFA_MISCONFIGURED", null, req);
    }

    @ExceptionHandler(ConflictException.class)
    public ResponseEntity<ApiErrorResponse> handleConflict(ConflictException ex, HttpServletRequest req) {
        return build(HttpStatus.CONFLICT, ex.getMessage(), "CONFLICT", null, req);
    }

    @ExceptionHandler(com.viralgaraj.lms.common.exception.SeatLimitException.class)
    public ResponseEntity<ApiErrorResponse> handleSeatLimit(com.viralgaraj.lms.common.exception.SeatLimitException ex,
                                                            HttpServletRequest req) {
        return build(HttpStatus.CONFLICT, ex.getMessage(), "SEAT_LIMIT_REACHED", null, req);
    }

    @ExceptionHandler(AwaitingApprovalException.class)
    public ResponseEntity<ApiErrorResponse> handleAwaitingApproval(AwaitingApprovalException ex, HttpServletRequest req) {
        return build(HttpStatus.FORBIDDEN, ex.getMessage(), "AWAITING_APPROVAL", null, req);
    }

    @ExceptionHandler(com.viralgaraj.lms.common.exception.RegistrationDisabledException.class)
    public ResponseEntity<ApiErrorResponse> handleRegistrationDisabled(
            com.viralgaraj.lms.common.exception.RegistrationDisabledException ex, HttpServletRequest req) {
        return build(HttpStatus.FORBIDDEN, ex.getMessage(), "REGISTRATION_DISABLED", null, req);
    }

    @ExceptionHandler(TooManyRequestsException.class)
    public ResponseEntity<ApiErrorResponse> handleTooMany(TooManyRequestsException ex, HttpServletRequest req) {
        return build(HttpStatus.TOO_MANY_REQUESTS, ex.getMessage(), "TOO_MANY_REQUESTS", null, req);
    }

    @ExceptionHandler(com.viralgaraj.lms.common.exception.SessionLimitException.class)
    public ResponseEntity<com.viralgaraj.lms.dto.SessionDtos.SessionLimitErrorResponse> handleSessionLimit(
            com.viralgaraj.lms.common.exception.SessionLimitException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new com.viralgaraj.lms.dto.SessionDtos.SessionLimitErrorResponse(
                ex.getMessage(), "SESSION_LIMIT_REACHED", HttpStatus.CONFLICT.value(), ex.getMode().name(),
                ex.getMaxDevices(), ex.getDevices(), ex.getSignOutCount(), ex.getSuggestedSessionIds(),
                java.time.Instant.now()));
    }

    /** Session ended: 401 plus a header naming the reason, so the frontend can explain the sign-out. */
    @ExceptionHandler(com.viralgaraj.lms.common.exception.SessionRevokedException.class)
    public ResponseEntity<ApiErrorResponse> handleSessionRevoked(
            com.viralgaraj.lms.common.exception.SessionRevokedException ex, HttpServletRequest req) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .header(com.viralgaraj.lms.security.JwtAuthenticationFilter.SESSION_REVOKED_HEADER, ex.getReason().name())
                .body(ApiErrorResponse.of(ex.getMessage(), "SESSION_REVOKED", ex.getReason().name(),
                        HttpStatus.UNAUTHORIZED.value(), req.getRequestURI()));
    }

    /** Right password, unusable account: the sign-in page shows this message as-is. */
    @ExceptionHandler(com.viralgaraj.lms.common.exception.AccountUnavailableException.class)
    public ResponseEntity<ApiErrorResponse> handleAccountUnavailable(
            com.viralgaraj.lms.common.exception.AccountUnavailableException ex, HttpServletRequest req) {
        return build(HttpStatus.UNAUTHORIZED, ex.getMessage(), "ACCOUNT_UNAVAILABLE", null, req);
    }

    @ExceptionHandler(UnauthorizedException.class)
    public ResponseEntity<ApiErrorResponse> handleUnauthorized(UnauthorizedException ex, HttpServletRequest req) {
        return build(HttpStatus.UNAUTHORIZED, ex.getMessage(), "UNAUTHORIZED", null, req);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiErrorResponse> handleValidation(MethodArgumentNotValidException ex, HttpServletRequest req) {
        FieldError fieldError = ex.getBindingResult().getFieldError();
        String field = fieldError != null ? fieldError.getField() : null;
        String message = fieldError != null
                ? fieldError.getField() + " " + fieldError.getDefaultMessage()
                : "Validation failed";
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiErrorResponse.of(message, "VALIDATION", field, HttpStatus.BAD_REQUEST.value(), req.getRequestURI()));
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ApiErrorResponse> handleConstraint(ConstraintViolationException ex, HttpServletRequest req) {
        return build(HttpStatus.BAD_REQUEST, ex.getMessage(), "VALIDATION", null, req);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiErrorResponse> handleUnreadable(HttpMessageNotReadableException ex, HttpServletRequest req) {
        return build(HttpStatus.BAD_REQUEST, "Malformed or missing request body.", "BAD_REQUEST", null, req);
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ApiErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException ex, HttpServletRequest req) {
        return build(HttpStatus.BAD_REQUEST, "Invalid value for '" + ex.getName() + "'.", "BAD_REQUEST", ex.getName(), req);
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiErrorResponse> handleIntegrity(DataIntegrityViolationException ex, HttpServletRequest req) {
        log.warn("Data integrity violation: {}", ex.getMostSpecificCause().getMessage());
        return build(HttpStatus.CONFLICT, "The request conflicts with existing data.", "CONFLICT", null, req);
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ApiErrorResponse> handleAccessDenied(AccessDeniedException ex, HttpServletRequest req) {
        return build(HttpStatus.FORBIDDEN, "You do not have permission to perform this action.", "FORBIDDEN", null, req);
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ApiErrorResponse> handleMethodNotSupported(HttpRequestMethodNotSupportedException ex, HttpServletRequest req) {
        return build(HttpStatus.METHOD_NOT_ALLOWED, "HTTP method not supported for this endpoint.", "METHOD_NOT_ALLOWED", null, req);
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ApiErrorResponse> handleNoResource(NoResourceFoundException ex, HttpServletRequest req) {
        return build(HttpStatus.NOT_FOUND, "No endpoint " + req.getMethod() + " " + req.getRequestURI(), "NOT_FOUND", null, req);
    }

    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<ApiErrorResponse> handleAuth(AuthenticationException ex, HttpServletRequest req) {
        return build(HttpStatus.UNAUTHORIZED, "Authentication required.", "UNAUTHORIZED", null, req);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ApiErrorResponse> handleResponseStatus(ResponseStatusException ex, HttpServletRequest req) {
        HttpStatus status = HttpStatus.valueOf(ex.getStatusCode().value());
        String message = ex.getReason() != null ? ex.getReason() : status.getReasonPhrase();
        return build(status, message, status.name(), null, req);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiErrorResponse> handleGeneric(Exception ex, HttpServletRequest req) {
        log.error("Unhandled exception", ex);
        return build(HttpStatus.INTERNAL_SERVER_ERROR, "An unexpected error occurred.", "INTERNAL_ERROR", null, req);
    }

    private ResponseEntity<ApiErrorResponse> build(HttpStatus status, String message, String code, String field, HttpServletRequest req) {
        return ResponseEntity.status(status)
                .body(ApiErrorResponse.of(message, code, field, status.value(), req.getRequestURI()));
    }
}
