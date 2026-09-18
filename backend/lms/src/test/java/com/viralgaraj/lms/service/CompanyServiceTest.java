package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.dto.CompanyDtos.CompanyResponse;
import com.viralgaraj.lms.dto.CompanyDtos.CreateCompanyRequest;
import com.viralgaraj.lms.dto.CompanyDtos.UpdateCompanyRequest;
import com.viralgaraj.lms.repository.CompanyRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CompanyServiceTest {

    @Mock CompanyRepository companyRepository;
    @InjectMocks CompanyService companyService;

    private Company withId(Company c) {
        c.setId(UUID.randomUUID());
        c.setCreatedAt(Instant.now());
        return c;
    }

    @Test
    void getDefaultCompanyReturnsFirst() {
        Company acme = Fixtures.company("Acme");
        when(companyRepository.findFirstByOrderByCreatedAtAsc()).thenReturn(Optional.of(acme));
        assertThat(companyService.getDefaultCompany()).isSameAs(acme);
    }

    @Test
    void getDefaultCompanyThrowsWhenNone() {
        when(companyRepository.findFirstByOrderByCreatedAtAsc()).thenReturn(Optional.empty());
        assertThatThrownBy(companyService::getDefaultCompany).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void listSortsByCreatedAt() {
        Company a = Fixtures.company("Acme"); a.setCreatedAt(Instant.parse("2026-01-02T00:00:00Z"));
        Company b = Fixtures.company("Beta"); b.setCreatedAt(Instant.parse("2026-01-01T00:00:00Z"));
        when(companyRepository.findAll()).thenReturn(List.of(a, b));
        List<CompanyResponse> out = companyService.list();
        assertThat(out).extracting(CompanyResponse::name).containsExactly("Beta", "Acme");
    }

    @Test
    void requireByIdThrowsWhenMissing() {
        UUID id = UUID.randomUUID();
        when(companyRepository.findById(id)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> companyService.requireById(id)).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void createRejectsDuplicateName() {
        when(companyRepository.existsByNameIgnoreCase("Acme")).thenReturn(true);
        assertThatThrownBy(() -> companyService.create(new CreateCompanyRequest("Acme", null, null)))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void createTrimsNameAndNullsBlankDomain() {
        when(companyRepository.existsByNameIgnoreCase(any())).thenReturn(false);
        when(companyRepository.save(any())).thenAnswer(inv -> withId(inv.getArgument(0)));
        CompanyResponse out = companyService.create(new CreateCompanyRequest("  Acme  ", "   ", null));
        assertThat(out.name()).isEqualTo("Acme");
        assertThat(out.domain()).isNull();
        assertThat(out.active()).isTrue();
    }

    @Test
    void createKeepsDomain() {
        when(companyRepository.existsByNameIgnoreCase(any())).thenReturn(false);
        when(companyRepository.save(any())).thenAnswer(inv -> withId(inv.getArgument(0)));
        assertThat(companyService.create(new CreateCompanyRequest("Acme", "acme.com", null)).domain())
                .isEqualTo("acme.com");
    }

    @Test
    void updateAppliesOnlyProvidedFields() {
        Company acme = withId(Fixtures.company("Acme"));
        when(companyRepository.findById(acme.getId())).thenReturn(Optional.of(acme));

        companyService.update(acme.getId(), new UpdateCompanyRequest("Acme 2", "  ", null, false));
        assertThat(acme.getName()).isEqualTo("Acme 2");
        assertThat(acme.getDomain()).isNull();   // blank domain clears it
        assertThat(acme.isActive()).isFalse();
    }

    @Test
    void updateIgnoresNulls() {
        Company acme = withId(Fixtures.company("Acme"));
        String originalDomain = acme.getDomain();
        when(companyRepository.findById(acme.getId())).thenReturn(Optional.of(acme));
        companyService.update(acme.getId(), new UpdateCompanyRequest(null, null, null, null));
        assertThat(acme.getName()).isEqualTo("Acme");
        assertThat(acme.getDomain()).isEqualTo(originalDomain);
        assertThat(acme.isActive()).isTrue();
    }
}
