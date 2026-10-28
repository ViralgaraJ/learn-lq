package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.SessionRevokeReason;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.UserDtos.CreateUserRequest;
import com.viralgaraj.lms.dto.UserDtos.UpdateUserRequest;
import com.viralgaraj.lms.dto.UserDtos.UserResponse;
import com.viralgaraj.lms.repository.DepartmentRepository;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
import com.viralgaraj.lms.repository.RefreshTokenRepository;
import com.viralgaraj.lms.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class UserService {

    private final UserRepository userRepository;
    private final DepartmentRepository departmentRepository;
    private final CompanyService companyService;
    private final AuthService authService;
    private final RefreshTokenRepository refreshTokenRepository;
    private final SessionService sessionService;
    private final EmployeeScheduleRepository scheduleRepository;

    @Transactional(readOnly = true)
    public List<UserResponse> list(UUID companyId) {
        // Admin-only endpoint: null companyId => all companies, else filter.
        List<User> users = userRepository.findAll().stream()
                .filter(u -> companyId == null
                        || (u.getCompany() != null && companyId.equals(u.getCompany().getId())))
                .sorted(Comparator.comparing(User::getFullName, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)))
                .toList();
        // Program starts for every employee in one query.
        Map<UUID, LocalDate> starts = scheduleRepository.findAllById(users.stream()
                        .filter(u -> u.getRole() == Role.EMPLOYEE).map(User::getId).toList()).stream()
                .collect(Collectors.toMap(EmployeeSchedule::getUserId, EmployeeSchedule::getProgramStartDate));
        return users.stream().map(u -> UserResponse.from(u, programStart(u, starts.get(u.getId())))).toList();
    }

    /** An employee's program start (their HR-set schedule, else the join date it falls back to); null for other roles. */
    private static LocalDate programStart(User user, LocalDate scheduled) {
        if (user.getRole() != Role.EMPLOYEE) {
            return null;
        }
        return scheduled != null ? scheduled : user.getJoinedAt();
    }

    private UserResponse toResponse(User user) {
        LocalDate scheduled = user.getRole() == Role.EMPLOYEE
                ? scheduleRepository.findById(user.getId()).map(EmployeeSchedule::getProgramStartDate).orElse(null)
                : null;
        return UserResponse.from(user, programStart(user, scheduled));
    }

    @Transactional
    public UserResponse create(CreateUserRequest req) {
        if (userRepository.existsByEmailIgnoreCase(req.email())) {
            throw new ConflictException("A user with this email already exists: " + req.email());
        }
        if (req.companyId() == null) {
            throw new BadRequestException("A company is required to create a user.");
        }
        Company company = companyService.requireById(req.companyId());
        User user = User.builder()
                .company(company)
                .email(req.email().toLowerCase())
                .fullName(req.fullName())
                .role(parseRole(req.role()))
                .status(UserStatus.PENDING)
                .department(resolveDepartment(company, req.department()))
                .joinedAt(LocalDate.now())
                .build();
        User saved = userRepository.save(user);
        if (saved.getRole() == Role.EMPLOYEE) {
            // Their first series opens today; HR can move it on the employee's schedule.
            scheduleRepository.save(EmployeeSchedule.builder().user(saved).programStartDate(LocalDate.now()).build());
        }
        // New account is PENDING with no password — email an invite to set one.
        authService.sendInvite(saved);
        return toResponse(saved);
    }

    @Transactional
    public UserResponse update(UUID id, UpdateUserRequest req) {
        return update(id, req, null);
    }

    /** {@code actorId} is the admin making the change (null when unknown); admins can't lock themselves out. */
    @Transactional
    public UserResponse update(UUID id, UpdateUserRequest req, UUID actorId) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("User", id));
        // Admin accounts are managed outside User Management; only their email delivery switch applies.
        if (user.getRole() == Role.ADMIN && (req.role() != null || req.status() != null || req.email() != null
                || req.companyId() != null || req.fullName() != null || req.department() != null)) {
            throw new BadRequestException("Admin accounts can't be changed here.");
        }
        if (id.equals(actorId) && (req.role() != null || req.status() != null)) {
            throw new BadRequestException("You can't change your own role or status.");
        }
        if (req.fullName() != null) {
            String name = req.fullName().trim();
            if (name.length() < 2 || name.length() > 100) {
                throw new BadRequestException("Name must be 2 to 100 characters.");
            }
            user.setFullName(name);
        }
        if (req.email() != null) {
            String email = req.email().trim().toLowerCase();
            if (email.isEmpty()) {
                throw new BadRequestException("Email can't be empty.");
            }
            if (!email.equalsIgnoreCase(user.getEmail())) {
                if (userRepository.existsByEmailIgnoreCase(email)) {
                    throw new ConflictException("A user with this email already exists: " + email);
                }
                user.setEmail(email);
            }
        }
        if (req.emailEnabled() != null) {
            user.setEmailSuppressed(!req.emailEnabled());
        }
        if (user.isAwaitingApproval() && (req.role() != null || req.status() != null)) {
            throw new BadRequestException("This is a pending access request. Approve or reject it first.");
        }
        boolean signOut = false;
        if (req.role() != null) {
            Role nextRole = parseRole(req.role());
            // Access tokens carry the role, so a role change signs every device out.
            signOut = nextRole != user.getRole();
            user.setRole(nextRole);
        }
        if (req.status() != null) {
            UserStatus next = parseStatus(req.status());
            if (next == UserStatus.ACTIVE && user.getStatus() == UserStatus.PENDING) {
                // Pending accounts activate themselves when the user sets a password (or signs in via OAuth).
                throw new BadRequestException("Pending accounts become active when the user sets their password.");
            }
            if (next == UserStatus.ACTIVE && user.getStatus() != UserStatus.ACTIVE && user.getPasswordHash() == null) {
                // Nobody can sign in with a password yet (e.g. a rejected request being
                // reinstated): send a set-password invite; they become ACTIVE once they use it.
                user.setStatus(UserStatus.PENDING);
                authService.sendInvite(user);
            } else {
                user.setStatus(next);
            }
            if (user.getStatus() != UserStatus.ACTIVE) {
                signOut = true;
            }
        }
        boolean moved = false;
        if (req.companyId() != null
                && (user.getCompany() == null || !req.companyId().equals(user.getCompany().getId()))) {
            if (id.equals(actorId)) {
                throw new BadRequestException("You can't move your own account.");
            }
            if (user.isAwaitingApproval()) {
                throw new BadRequestException("This is a pending access request. Approve or reject it first.");
            }
            Company target = companyService.requireById(req.companyId());
            if (!target.isActive()) {
                throw new BadRequestException("Choose an active company.");
            }
            user.setCompany(target);
            // Departments belong to a company, so the old one can't follow the user.
            user.setDepartment(null);
            moved = true;
        }
        if (req.department() != null) {
            user.setDepartment(resolveDepartment(user.getCompany(), req.department()));
        }
        if (moved || signOut) {
            // Access tokens carry the company and role; force a fresh sign-in on every device.
            sessionService.revokeAllForUser(user, SessionRevokeReason.ACCOUNT_CHANGED, actorId, null);
        }
        return toResponse(user);
    }

    @Transactional
    public void resendInvite(UUID id) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("User", id));
        if (user.isAwaitingApproval()) {
            throw new BadRequestException("This is a pending access request. Approve it to send the invitation.");
        }
        if (user.getStatus() != UserStatus.PENDING || user.getPasswordHash() != null) {
            throw new BadRequestException("Only invited accounts that haven't set a password can be re-invited.");
        }
        authService.sendInvite(user);
    }

    @Transactional
    public void delete(UUID id, UUID actorId) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("User", id));
        if (id.equals(actorId)) {
            throw new BadRequestException("You can't delete your own account.");
        }
        if (user.getRole() == Role.ADMIN) {
            throw new BadRequestException("Admin accounts can't be deleted.");
        }
        userRepository.delete(user);
    }

    private Department resolveDepartment(Company company, String name) {
        if (name == null || name.isBlank()) {
            return null;
        }
        return departmentRepository.findByCompanyAndNameIgnoreCase(company, name)
                .orElseGet(() -> departmentRepository.save(
                        Department.builder().company(company).name(name.trim()).build()));
    }

    private Role parseRole(String role) {
        try {
            return Role.valueOf(role);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Invalid role: " + role + " (expected ADMIN | HR | EMPLOYEE)");
        }
    }

    private UserStatus parseStatus(String status) {
        try {
            return UserStatus.valueOf(status);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Invalid status: " + status + " (expected ACTIVE | INACTIVE | PENDING)");
        }
    }
}
