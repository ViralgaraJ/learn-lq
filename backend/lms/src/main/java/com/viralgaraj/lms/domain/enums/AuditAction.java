package com.viralgaraj.lms.domain.enums;

/** Every change that is written to the activity log, with its group and a readable name. */
public enum AuditAction {
    EMPLOYEE_CREATED(AuditCategory.EMPLOYEES, "Added an employee"),
    EMPLOYEES_IMPORTED(AuditCategory.EMPLOYEES, "Imported employees"),
    EMPLOYEE_UPDATED(AuditCategory.EMPLOYEES, "Edited an employee"),
    EMPLOYEE_STATUS_CHANGED(AuditCategory.EMPLOYEES, "Changed an employee's status"),
    EMPLOYEE_DELETED(AuditCategory.EMPLOYEES, "Deleted an employee"),
    EMPLOYEE_INVITE_RESENT(AuditCategory.EMPLOYEES, "Re-sent an invitation"),

    ACCESS_REQUEST_APPROVED(AuditCategory.ACCESS_REQUESTS, "Approved an access request"),
    ACCESS_REQUEST_REJECTED(AuditCategory.ACCESS_REQUESTS, "Rejected an access request"),

    PROGRAM_START_CHANGED(AuditCategory.SCHEDULES, "Changed a program start date"),

    DEVICE_SIGNED_OUT(AuditCategory.DEVICES, "Signed out an employee's device"),
    ALL_DEVICES_SIGNED_OUT(AuditCategory.DEVICES, "Signed out all of an employee's devices"),

    BROADCAST_SENT(AuditCategory.BROADCASTS, "Sent an announcement"),
    BROADCAST_EDITED(AuditCategory.BROADCASTS, "Edited an announcement"),
    BROADCAST_WITHDRAWN(AuditCategory.BROADCASTS, "Withdrew an announcement"),

    SEATS_REQUESTED(AuditCategory.SEATS, "Requested more employee seats"),
    SEAT_REQUEST_CANCELLED(AuditCategory.SEATS, "Cancelled a seat request"),

    PASSWORD_CHANGED(AuditCategory.ACCOUNT, "Changed their password"),
    EMAIL_CHANGE_REQUESTED(AuditCategory.ACCOUNT, "Asked to change their email"),
    EMAIL_CHANGE_CANCELLED(AuditCategory.ACCOUNT, "Cancelled an email change"),
    EMAIL_CHANGED(AuditCategory.ACCOUNT, "Changed their email"),
    PROFILE_PHOTO_UPDATED(AuditCategory.ACCOUNT, "Updated their profile photo"),
    PROFILE_PHOTO_REMOVED(AuditCategory.ACCOUNT, "Removed their profile photo"),
    OWN_DEVICES_SIGNED_OUT(AuditCategory.ACCOUNT, "Signed out their own devices");

    private final AuditCategory category;
    private final String label;

    AuditAction(AuditCategory category, String label) {
        this.category = category;
        this.label = label;
    }

    public AuditCategory category() {
        return category;
    }

    public String label() {
        return label;
    }
}
