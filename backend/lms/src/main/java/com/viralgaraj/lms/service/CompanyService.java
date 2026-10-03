package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.dto.CompanyDtos.CompanyOptionResponse;
import com.viralgaraj.lms.dto.CompanyDtos.CompanyResponse;
import com.viralgaraj.lms.dto.CompanyDtos.CreateCompanyRequest;
import com.viralgaraj.lms.dto.CompanyDtos.UpdateCompanyRequest;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.SessionRevokeReason;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class CompanyService {

    private static final Pattern DOMAIN = Pattern.compile("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$");
    private static final Pattern URL = Pattern.compile("^https?://\\S+$", Pattern.CASE_INSENSITIVE);
    private static final int MAX_NAME = 100;

    private final CompanyRepository companyRepository;
    private final UserRepository userRepository;
    private final SessionService sessionService;
    private final DepartmentProvisioner departmentProvisioner;
    private final com.viralgaraj.lms.repository.CourseRepository courseRepository;
    private final com.viralgaraj.lms.repository.CompanyCourseRepository companyCourseRepository;

    /** Seeder helper: the first company created (the Platform tenant). */
    @Transactional(readOnly = true)
    public Company getDefaultCompany() {
        return companyRepository.findFirstByOrderByCreatedAtAsc()
                .orElseThrow(() -> new ResourceNotFoundException("No company configured"));
    }

    @Transactional(readOnly = true)
    public List<CompanyResponse> list() {
        return companyRepository.findAll().stream()
                .sorted(Comparator.comparing(Company::getCreatedAt))
                .map(CompanyResponse::from)
                .toList();
    }

    /**
     * Public-safe listing for the self-registration company picker: active
     * companies only, name and id alone (no domain, no logo, no counts).
     */
    @Transactional(readOnly = true)
    public List<CompanyOptionResponse> listActiveOptions() {
        return companyRepository.findAll().stream()
                .filter(Company::isActive)
                .sorted(Comparator.comparing(Company::getName, String.CASE_INSENSITIVE_ORDER))
                .map(CompanyOptionResponse::from)
                .toList();
    }

    /** For callers where a missing company is a normal answer, not an error. */
    @Transactional(readOnly = true)
    public java.util.Optional<Company> findById(UUID id) {
        return companyRepository.findById(id);
    }

    @Transactional(readOnly = true)
    public Company requireById(UUID id) {
        return companyRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Company", id));
    }

    @Transactional
    public CompanyResponse create(CreateCompanyRequest req) {
        String name = validName(req.name());
        if (companyRepository.existsByNameIgnoreCase(name)) {
            throw new ConflictException("A company with this name already exists: " + name);
        }
        String domain = normalizeDomain(req.domain());
        assertDomainFree(domain, null);
        Company company = companyRepository.save(Company.builder()
                .name(name)
                .domain(domain)
                .logoUrl(normalizeLogo(req.logoUrl()))
                .active(true)
                .build());
        // Departments and course access picked in the same step; any failure rolls back the whole company.
        departmentProvisioner.provision(company, req.catalogIds(), req.customDepartments());
        grantCourses(company, req.courseSlugs());
        return CompanyResponse.from(company);
    }

    private void grantCourses(Company company, java.util.List<String> slugs) {
        if (slugs == null || slugs.isEmpty()) {
            return;
        }
        for (String slug : new java.util.LinkedHashSet<>(slugs)) {
            com.viralgaraj.lms.domain.Course course = courseRepository.findBySlug(slug)
                    .orElseThrow(() -> ResourceNotFoundException.of("Course", slug));
            companyCourseRepository.save(com.viralgaraj.lms.domain.CompanyCourse.builder()
                    .company(company).course(course).build());
        }
    }

    @Transactional
    public CompanyResponse update(UUID id, UpdateCompanyRequest req) {
        Company company = requireById(id);
        if (req.name() != null && !req.name().isBlank()) {
            String name = validName(req.name());
            companyRepository.findByNameIgnoreCase(name)
                    .filter(other -> !other.getId().equals(id))
                    .ifPresent(other -> {
                        throw new ConflictException("A company with this name already exists: " + name);
                    });
            company.setName(name);
        }
        if (req.domain() != null) {
            String domain = normalizeDomain(req.domain());
            assertDomainFree(domain, id);
            company.setDomain(domain);
        }
        if (req.logoUrl() != null) {
            company.setLogoUrl(normalizeLogo(req.logoUrl()));
        }
        if (req.active() != null) {
            boolean deactivating = company.isActive() && !req.active();
            company.setActive(req.active());
            if (deactivating) {
                // Everyone but platform admins loses access; end their sessions now, not at token expiry.
                sessionService.revokeAllForUsers(userRepository.findByCompany_IdAndStatus(id, UserStatus.ACTIVE).stream()
                        .filter(u -> u.getRole() != Role.ADMIN).toList(), SessionRevokeReason.ACCOUNT_CHANGED, null);
            }
        }
        return CompanyResponse.from(company);
    }

    /**
     * Permanently delete a company. Only an empty company can go: deleting one
     * with users would cascade away their accounts and progress, so those must be
     * removed or moved first (or the company deactivated instead).
     */
    @Transactional
    public void delete(UUID id) {
        Company company = requireById(id);
        UUID own = SecurityUtils.currentPrincipal().companyId();
        if (id.equals(own)) {
            throw new BadRequestException("You can't delete the company your own account belongs to.");
        }
        long users = userRepository.countByCompany_Id(id);
        if (users > 0) {
            throw new ConflictException(company.getName() + " still has " + users + " user" + (users == 1 ? "" : "s")
                    + ". Remove them first, or deactivate the company instead.");
        }
        companyRepository.delete(company);
    }

    // ── Validation ───────────────────────────────────────────────────────────

    private static String validName(String raw) {
        String name = raw == null ? "" : raw.trim();
        if (name.length() < 2 || name.length() > MAX_NAME) {
            throw new BadRequestException("Company name must be between 2 and " + MAX_NAME + " characters.");
        }
        return name;
    }

    /** Lower-cases and strips a pasted URL/email down to the bare domain; blank = none. */
    static String normalizeDomain(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String d = raw.trim().toLowerCase();
        d = d.replaceFirst("^https?://", "");
        int at = d.lastIndexOf('@');
        if (at >= 0) {
            d = d.substring(at + 1);
        }
        d = d.replaceFirst("[/?#].*$", "");
        if (!DOMAIN.matcher(d).matches()) {
            throw new BadRequestException("Enter a valid domain such as acme.com.");
        }
        return d;
    }

    /** A domain identifies the company during self-registration, so it must be unique. */
    private void assertDomainFree(String domain, UUID selfId) {
        if (domain == null) {
            return;
        }
        companyRepository.findByDomainIgnoreCase(domain)
                .filter(other -> !other.getId().equals(selfId))
                .ifPresent(other -> {
                    throw new ConflictException("The domain " + domain + " already belongs to " + other.getName() + ".");
                });
    }

    private static String normalizeLogo(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String url = raw.trim();
        if (url.length() > 500 || !URL.matcher(url).matches()) {
            throw new BadRequestException("Logo must be an http(s) URL.");
        }
        return url;
    }
}
