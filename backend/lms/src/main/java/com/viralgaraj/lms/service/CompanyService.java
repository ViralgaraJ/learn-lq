package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.dto.CompanyDtos.CompanyResponse;
import com.viralgaraj.lms.dto.CompanyDtos.CreateCompanyRequest;
import com.viralgaraj.lms.dto.CompanyDtos.UpdateCompanyRequest;
import com.viralgaraj.lms.repository.CompanyRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CompanyService {

    private final CompanyRepository companyRepository;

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

    @Transactional(readOnly = true)
    public Company requireById(UUID id) {
        return companyRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Company", id));
    }

    @Transactional
    public CompanyResponse create(CreateCompanyRequest req) {
        String name = req.name().trim();
        if (companyRepository.existsByNameIgnoreCase(name)) {
            throw new ConflictException("A company with this name already exists: " + name);
        }
        Company company = companyRepository.save(Company.builder()
                .name(name)
                .domain(req.domain() != null && !req.domain().isBlank() ? req.domain().trim() : null)
                .logoUrl(req.logoUrl())
                .active(true)
                .build());
        return CompanyResponse.from(company);
    }

    @Transactional
    public CompanyResponse update(UUID id, UpdateCompanyRequest req) {
        Company company = requireById(id);
        if (req.name() != null && !req.name().isBlank()) {
            company.setName(req.name().trim());
        }
        if (req.domain() != null) {
            company.setDomain(req.domain().isBlank() ? null : req.domain().trim());
        }
        if (req.logoUrl() != null) {
            company.setLogoUrl(req.logoUrl());
        }
        if (req.active() != null) {
            company.setActive(req.active());
        }
        return CompanyResponse.from(company);
    }
}
