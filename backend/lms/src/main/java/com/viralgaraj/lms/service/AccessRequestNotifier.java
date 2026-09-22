package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.stream.Stream;

/**
 * Tells a company's HR users and every platform admin that a self-registration
 * request is waiting, in the background — real SMTP can take several seconds
 * per recipient, and submitting a request must never block on that (it used
 * to: a company with two HR contacts plus an admin took 15+ seconds to respond).
 */
@Service
@RequiredArgsConstructor
public class AccessRequestNotifier {

    private final UserRepository userRepository;
    private final EmailService emailService;

    @Async
    public void notifyApprovers(User requester) {
        List<User> hr = userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(
                requester.getCompany().getId(), Role.HR);
        List<User> admins = userRepository.findByRoleOrderByFullNameAsc(Role.ADMIN);
        Stream.concat(hr.stream(), admins.stream())
                .filter(u -> u.getStatus() == UserStatus.ACTIVE)
                .filter(u -> !u.getId().equals(requester.getId()))
                .distinct()
                .forEach(approver -> emailService.sendAccessRequestNotice(approver, requester));
    }
}
