package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.UserDtos.UserResponse;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

/**
 * Review of self-registered "Request Access" accounts. ADMIN sees and decides
 * every company's requests; HR only their own company's.
 */
@Service
@RequiredArgsConstructor
public class AccessRequestService {

    private final UserRepository userRepository;
    private final AuthService authService;
    private final AuditService auditService;
    private final SeatService seatService;

    @Transactional(readOnly = true)
    public List<UserResponse> list(UUID requestedCompanyId) {
        UUID scope = SecurityUtils.resolveCompanyScope(requestedCompanyId);
        List<User> users = scope == null
                ? userRepository.findByAwaitingApprovalTrueOrderByCreatedAtAsc()
                : userRepository.findByCompany_IdAndAwaitingApprovalTrueOrderByCreatedAtAsc(scope);
        return users.stream().map(UserResponse::from).toList();
    }

    /** Approve: clears the request and emails the requester a set-password link. */
    @Transactional
    public UserResponse approve(UUID id) {
        User user = openRequest(id);
        if (user.getRole() == com.viralgaraj.lms.domain.enums.Role.EMPLOYEE && user.getCompany() != null) {
            seatService.reserve(user.getCompany().getId(), 1, "approve " + user.getFullName() + "'s request");
        }
        user.setAwaitingApproval(false);
        authService.sendApproval(user);
        auditService.record(AuditAction.ACCESS_REQUEST_APPROVED, AuditService.Target.employee(user),
                "Approved " + user.getFullName() + "'s request to join and sent them a set-password link", null);
        return UserResponse.from(user);
    }

    /**
     * Reject: the account is deactivated (not deleted) so the decision stays on
     * record; an admin can re-activate it from User Management.
     */
    @Transactional
    public UserResponse reject(UUID id) {
        User user = openRequest(id);
        user.setAwaitingApproval(false);
        user.setStatus(UserStatus.INACTIVE);
        auditService.record(AuditAction.ACCESS_REQUEST_REJECTED, AuditService.Target.employee(user),
                "Rejected " + user.getFullName() + "'s request to join", null);
        return UserResponse.from(user);
    }

    private User openRequest(UUID id) {
        User user = userRepository.findById(id).orElseThrow(() -> ResourceNotFoundException.of("User", id));
        SecurityUtils.assertSameCompanyOrAdmin(user.getCompany() != null ? user.getCompany().getId() : null);
        if (!user.isAwaitingApproval() || user.getStatus() != UserStatus.PENDING) {
            throw new ConflictException("This request has already been handled.");
        }
        return user;
    }
}
