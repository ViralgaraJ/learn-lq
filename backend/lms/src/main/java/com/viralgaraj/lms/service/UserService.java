package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.UserDtos.CreateUserRequest;
import com.viralgaraj.lms.dto.UserDtos.UpdateUserRequest;
import com.viralgaraj.lms.dto.UserDtos.UserResponse;
import com.viralgaraj.lms.repository.DepartmentRepository;
import com.viralgaraj.lms.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class UserService {

    private final UserRepository userRepository;
    private final DepartmentRepository departmentRepository;
    private final CompanyService companyService;
    private final AuthService authService;

    @Transactional(readOnly = true)
    public List<UserResponse> list(UUID companyId) {
        // Admin-only endpoint: null companyId => all companies, else filter.
        return userRepository.findAll().stream()
                .filter(u -> companyId == null
                        || (u.getCompany() != null && companyId.equals(u.getCompany().getId())))
                .sorted(Comparator.comparing(User::getFullName, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)))
                .map(UserResponse::from)
                .toList();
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
        // New account is PENDING with no password — email an invite to set one.
        authService.sendInvite(saved);
        return UserResponse.from(saved);
    }

    @Transactional
    public UserResponse update(UUID id, UpdateUserRequest req) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("User", id));
        if (req.role() != null) {
            user.setRole(parseRole(req.role()));
        }
        if (req.status() != null) {
            user.setStatus(parseStatus(req.status()));
        }
        if (req.department() != null) {
            user.setDepartment(resolveDepartment(user.getCompany(), req.department()));
        }
        return UserResponse.from(user);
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
