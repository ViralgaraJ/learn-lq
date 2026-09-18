package com.viralgaraj.lms.domain.enums;

/**
 * Constant names match the wire/DB values ('all' | 'employees' | 'hr' | 'admins')
 * used by the frontend notifications model (src/data/notifications.ts).
 */
public enum Audience {
    all,
    employees,
    hr,
    admins
}
