package com.viralgaraj.lms.common.exception;

/** HR tried to add more employees than the company's seats allow (409 SEAT_LIMIT_REACHED). */
public class SeatLimitException extends RuntimeException {

    public SeatLimitException(String message) {
        super(message);
    }
}
