package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * Tells the people who can approve a self-registration request that it is waiting:
 * the company's HR users, or the platform admins when the company has no active HR
 * (admins don't need an email for every request of every company). Runs in the
 * background so submitting a request never waits on the database round-trips.
 */
@Service
@RequiredArgsConstructor
public class AccessRequestNotifier {

    private final UserRepository userRepository;
    private final EmailService emailService;

    @Async
    public void notifyApprovers(User requester) {
        List<User> approvers = active(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(
                requester.getCompany().getId(), Role.HR), requester);
        if (approvers.isEmpty()) {
            approvers = active(userRepository.findByRoleOrderByFullNameAsc(Role.ADMIN), requester);
        }
        approvers.forEach(approver -> emailService.sendAccessRequestNotice(approver, requester));
    }

    private static List<User> active(List<User> users, User requester) {
        return users.stream()
                .filter(u -> u.getStatus() == UserStatus.ACTIVE)
                .filter(u -> !u.getId().equals(requester.getId()))
                .distinct()
                .toList();
    }
}
