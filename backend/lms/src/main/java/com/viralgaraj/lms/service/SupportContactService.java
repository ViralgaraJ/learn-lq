package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.domain.SupportContact;
import com.viralgaraj.lms.dto.SupportDtos.SupportContactSettings;
import com.viralgaraj.lms.dto.SupportDtos.SupportContactView;
import com.viralgaraj.lms.dto.SupportDtos.UpdateSupportContactRequest;
import com.viralgaraj.lms.repository.SupportContactRepository;
import com.viralgaraj.lms.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;

/** The support hotline and email: set by an admin, shown to employees, HR and the sign-in page. */
@Service
@RequiredArgsConstructor
public class SupportContactService {

    /** An optional leading +, then digits with spaces, dashes, dots or brackets: 7 to 15 digits. */
    private static final Pattern PHONE_CHARS = Pattern.compile("^\\+?[0-9 ()\\-.]+$");
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$");

    private final SupportContactRepository repository;
    private final UserRepository userRepository;

    /** For signed-in employees, HR and admins. */
    @Transactional(readOnly = true)
    public SupportContactView contact() {
        return view(current());
    }

    /** For the sign-in page: the contact only when an admin allows it there. */
    @Transactional(readOnly = true)
    public Optional<SupportContactView> publicContact() {
        SupportContact c = current();
        SupportContactView v = view(c);
        return c.isShowOnSignIn() && v.available() ? Optional.of(v) : Optional.empty();
    }

    @Transactional(readOnly = true)
    public SupportContactSettings settings() {
        return toSettings(current());
    }

    @Transactional
    public SupportContactSettings update(UpdateSupportContactRequest req, UUID actorId) {
        String phone = clean(req.hotlinePhone());
        String email = clean(req.supportEmail());
        if (phone != null) {
            long digits = phone.chars().filter(Character::isDigit).count();
            if (!PHONE_CHARS.matcher(phone).matches() || digits < 7 || digits > 15) {
                throw new BadRequestException("Enter the hotline as a phone number, e.g. +94 11 234 5678.");
            }
        }
        if (email != null) {
            email = email.toLowerCase(Locale.ROOT);
            if (!EMAIL.matcher(email).matches()) {
                throw new BadRequestException("Enter a valid support email address.");
            }
        }
        if (phone == null && email == null && clean(req.note()) != null) {
            // A note alone gives people nothing to contact. Clearing everything is fine: no support shown.
            throw new BadRequestException("Add a hotline number or a support email so people can contact you.");
        }

        SupportContact c = repository.findById(SupportContact.ID).orElseGet(() -> SupportContact.builder().build());
        c.setHotlinePhone(phone);
        c.setHotlineHours(phone != null ? clean(req.hotlineHours()) : null);
        c.setSupportEmail(email);
        c.setEmailResponseTime(email != null ? clean(req.emailResponseTime()) : null);
        c.setNote(clean(req.note()));
        c.setShowOnSignIn(req.showOnSignIn());
        c.setUpdatedAt(Instant.now());
        c.setUpdatedBy(actorId != null ? userRepository.findById(actorId).orElse(null) : null);
        return toSettings(repository.save(c));
    }

    private SupportContact current() {
        return repository.findById(SupportContact.ID).orElseGet(() -> SupportContact.builder().build());
    }

    private static String clean(String s) {
        if (s == null) return null;
        String t = s.strip().replaceAll("\\s+", " ");
        return t.isEmpty() ? null : t;
    }

    private static SupportContactView view(SupportContact c) {
        return new SupportContactView(c.getHotlinePhone(), c.getHotlineHours(), c.getSupportEmail(),
                c.getEmailResponseTime(), c.getNote());
    }

    private static SupportContactSettings toSettings(SupportContact c) {
        return new SupportContactSettings(view(c), c.isShowOnSignIn(), c.getUpdatedAt(),
                c.getUpdatedBy() != null ? c.getUpdatedBy().getFullName() : null);
    }
}
