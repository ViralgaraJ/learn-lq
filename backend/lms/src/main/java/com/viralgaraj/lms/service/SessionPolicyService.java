package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.PlatformSettings;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.SessionLimitMode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * Resolves the device policy for a user: platform default, then the company
 * override, then the per-user exception. Platform admins only follow the
 * platform (and their own) settings, never a company's.
 */
@Service
@RequiredArgsConstructor
public class SessionPolicyService {

    private final PlatformSettingsService platformSettingsService;

    /** {@code maxDevices == 0} means unlimited. */
    public record SessionPolicy(int maxDevices, SessionLimitMode mode, int lifetimeHours, String maxDevicesSource) {
        public boolean limited() {
            return maxDevices > 0;
        }
    }

    public SessionPolicy effective(User user) {
        PlatformSettings p = platformSettingsService.current();
        Company company = user.getRole() == Role.ADMIN ? null : user.getCompany();

        int max = switch (user.getRole()) {
            case EMPLOYEE -> p.getEmployeeMaxDevices();
            case HR -> p.getHrMaxDevices();
            case ADMIN -> p.getAdminMaxDevices();
        };
        String source = "platform";
        Integer companyMax = company == null ? null : switch (user.getRole()) {
            case EMPLOYEE -> company.getEmployeeMaxDevices();
            case HR -> company.getHrMaxDevices();
            case ADMIN -> null;
        };
        if (companyMax != null) {
            max = companyMax;
            source = "company";
        }
        if (user.getMaxDevicesOverride() != null) {
            max = user.getMaxDevicesOverride();
            source = "user";
        }
        SessionLimitMode mode = company != null && company.getSessionLimitMode() != null
                ? company.getSessionLimitMode()
                : p.getSessionLimitMode();
        return new SessionPolicy(max, mode, p.getSessionLifetimeHours(), source);
    }
}
