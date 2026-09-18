package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.Broadcast;
import com.viralgaraj.lms.domain.enums.Audience;
import com.viralgaraj.lms.dto.BroadcastDtos.BroadcastResponse;
import com.viralgaraj.lms.repository.BroadcastRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class NotificationService {

    private final BroadcastRepository broadcastRepository;
    private final UserRepository userRepository;
    private final CompanyService companyService;

    /**
     * Broadcasts visible to the caller: their company's messages plus global
     * ones. ADMIN sees everything (optionally narrowed to one {@code companyId}).
     */
    @Transactional(readOnly = true)
    public List<BroadcastResponse> listBroadcasts(UUID companyId) {
        UUID scope = SecurityUtils.resolveCompanyScope(companyId);
        List<Broadcast> broadcasts = scope == null
                ? broadcastRepository.findAllByOrderBySentAtDesc()
                : broadcastRepository.findByCompany_IdOrCompanyIsNullOrderBySentAtDesc(scope);
        return broadcasts.stream().map(NotificationService::toResponse).toList();
    }

    /**
     * HR broadcasts to their own company. ADMIN may target one company via
     * {@code companyId}, or leave it null for a global broadcast (all companies).
     */
    @Transactional
    public BroadcastResponse createBroadcast(String title, String message, Audience audience,
                                             UUID sentById, UUID companyId) {
        UUID targetCompanyId = SecurityUtils.isAdmin()
                ? companyId
                : SecurityUtils.currentPrincipal().companyId();
        Broadcast broadcast = Broadcast.builder()
                .company(targetCompanyId != null ? companyService.requireById(targetCompanyId) : null)
                .title(title.trim())
                .message(message.trim())
                .audience(audience)
                .build();
        if (sentById != null) {
            userRepository.findById(sentById).ifPresent(broadcast::setSentBy);
        }
        return toResponse(broadcastRepository.save(broadcast));
    }

    private static BroadcastResponse toResponse(Broadcast b) {
        return new BroadcastResponse(
                b.getId().toString(), b.getTitle(), b.getMessage(), b.getAudience(), b.getSentAt());
    }
}
