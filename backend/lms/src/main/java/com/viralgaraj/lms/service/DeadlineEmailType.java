package com.viralgaraj.lms.service;

import java.util.Arrays;

/** The three automatic deadline emails. {@code apiKey} is the public identifier used by the settings API. */
public enum DeadlineEmailType {

    /** To the employee, a few days before a lesson's deadline. */
    REMINDER("reminder"),
    /** To the employee, once a lesson has passed its deadline. */
    OVERDUE_EMPLOYEE("overdue"),
    /** To HR, a digest of employees who have newly become overdue. */
    OVERDUE_HR("hr");

    private final String apiKey;

    DeadlineEmailType(String apiKey) {
        this.apiKey = apiKey;
    }

    public String apiKey() {
        return apiKey;
    }

    public static DeadlineEmailType fromApiKey(String key) {
        return Arrays.stream(values())
                .filter(t -> t.apiKey.equalsIgnoreCase(key))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Unknown email type: " + key));
    }
}
