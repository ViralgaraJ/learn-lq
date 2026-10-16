package com.viralgaraj.lms.domain.enums;

/** Where an employee's series feedback is in the admin's queue. */
public enum FeedbackStatus {
    /** Not looked at yet (or edited by the employee since). */
    NEW,
    /** An admin has read it but not replied. */
    REVIEWED,
    /** An admin has replied; the employee can no longer edit it. */
    REPLIED
}
