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
    @Mock com.viralgaraj.lms.repository.UserRepository userRepository;
    @Mock SessionService sessionService;
    @Mock DepartmentProvisioner departmentProvisioner;
    @Mock com.viralgaraj.lms.repository.CourseRepository courseRepository;
    @Mock com.viralgaraj.lms.repository.CompanyCourseRepository companyCourseRepository;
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
    void createNormalizesPastedDomainAndRejectsInvalidOnes() {
        when(companyRepository.existsByNameIgnoreCase(any())).thenReturn(false);
        when(companyRepository.save(any())).thenAnswer(inv -> withId(inv.getArgument(0)));

        assertThat(companyService.create(new CreateCompanyRequest("A1", "HTTPS://Acme.COM/path", null)).domain())
                .isEqualTo("acme.com");
        assertThat(companyService.create(new CreateCompanyRequest("A2", "hr@acme.com", null)).domain())
                .isEqualTo("acme.com");
        assertThatThrownBy(() -> companyService.create(new CreateCompanyRequest("A3", "not a domain", null)))
                .isInstanceOf(com.viralgaraj.lms.common.exception.BadRequestException.class);
        assertThatThrownBy(() -> companyService.create(new CreateCompanyRequest("A4", "localhost", null)))
                .isInstanceOf(com.viralgaraj.lms.common.exception.BadRequestException.class);
    }

    @Test
    void createRejectsDomainOwnedByAnotherCompany() {
        Company other = withId(Fixtures.company("Other"));
        when(companyRepository.existsByNameIgnoreCase(any())).thenReturn(false);
        when(companyRepository.findByDomainIgnoreCase("acme.com")).thenReturn(Optional.of(other));

        assertThatThrownBy(() -> companyService.create(new CreateCompanyRequest("Acme", "acme.com", null)))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void createRejectsBadNameAndLogo() {
        assertThatThrownBy(() -> companyService.create(new CreateCompanyRequest("A", null, null)))
                .isInstanceOf(com.viralgaraj.lms.common.exception.BadRequestException.class);
        when(companyRepository.existsByNameIgnoreCase(any())).thenReturn(false);
        assertThatThrownBy(() -> companyService.create(new CreateCompanyRequest("Acme", null, "javascript:alert(1)")))
                .isInstanceOf(com.viralgaraj.lms.common.exception.BadRequestException.class);
    }

    @Test
    void updateRejectsRenameOntoAnotherCompanyButAllowsKeepingOwnName() {
        Company acme = withId(Fixtures.company("Acme"));
        Company beta = withId(Fixtures.company("Beta"));
        when(companyRepository.findById(acme.getId())).thenReturn(Optional.of(acme));
        when(companyRepository.findByNameIgnoreCase("Beta")).thenReturn(Optional.of(beta));
        when(companyRepository.findByNameIgnoreCase("ACME")).thenReturn(Optional.of(acme));

        assertThatThrownBy(() -> companyService.update(acme.getId(), new UpdateCompanyRequest("Beta", null, null, null)))
                .isInstanceOf(ConflictException.class);
        companyService.update(acme.getId(), new UpdateCompanyRequest("ACME", null, null, null));
        assertThat(acme.getName()).isEqualTo("ACME");
    }

    @Test
    void updateRejectsDomainTakenByAnotherCompany() {
        Company acme = withId(Fixtures.company("Acme"));
        Company beta = withId(Fixtures.company("Beta"));
        when(companyRepository.findById(acme.getId())).thenReturn(Optional.of(acme));
        when(companyRepository.findByDomainIgnoreCase("beta.com")).thenReturn(Optional.of(beta));

        assertThatThrownBy(() -> companyService.update(acme.getId(), new UpdateCompanyRequest(null, "beta.com", null, null)))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void deleteRemovesAnEmptyCompany() {
        Company empty = withId(Fixtures.company("Empty"));
        com.viralgaraj.lms.TestSecurity.asAdmin();
        when(companyRepository.findById(empty.getId())).thenReturn(Optional.of(empty));
        when(userRepository.countByCompany_Id(empty.getId())).thenReturn(0L);

        companyService.delete(empty.getId());

        org.mockito.Mockito.verify(companyRepository).delete(empty);
        com.viralgaraj.lms.TestSecurity.clear();
    }

    @Test
    void deleteIsRefusedWhenCompanyHasUsers() {
        Company busy = withId(Fixtures.company("Busy"));
        com.viralgaraj.lms.TestSecurity.asAdmin();
        when(companyRepository.findById(busy.getId())).thenReturn(Optional.of(busy));
        when(userRepository.countByCompany_Id(busy.getId())).thenReturn(3L);

        assertThatThrownBy(() -> companyService.delete(busy.getId())).isInstanceOf(ConflictException.class)
                .hasMessageContaining("3 users");
        org.mockito.Mockito.verify(companyRepository, org.mockito.Mockito.never()).delete(any());
        com.viralgaraj.lms.TestSecurity.clear();
    }

    @Test
    void deleteIsRefusedForTheCallersOwnCompany() {
        Company mine = withId(Fixtures.company("Mine"));
        com.viralgaraj.lms.TestSecurity.as(com.viralgaraj.lms.domain.enums.Role.ADMIN, UUID.randomUUID(), mine.getId());
        when(companyRepository.findById(mine.getId())).thenReturn(Optional.of(mine));

        assertThatThrownBy(() -> companyService.delete(mine.getId()))
                .isInstanceOf(com.viralgaraj.lms.common.exception.BadRequestException.class);
        com.viralgaraj.lms.TestSecurity.clear();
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

    @Test
    void createGrantsThePickedCoursesAndRejectsUnknownOnes() {
        org.mockito.Mockito.when(companyRepository.save(org.mockito.ArgumentMatchers.any()))
                .thenAnswer(inv -> {
                    com.viralgaraj.lms.domain.Company c = inv.getArgument(0);
                    c.setId(java.util.UUID.randomUUID());
                    return c;
                });
        com.viralgaraj.lms.domain.Course course = new com.viralgaraj.lms.domain.Course();
        course.setSlug("safety");
        org.mockito.Mockito.when(courseRepository.findBySlug("safety")).thenReturn(java.util.Optional.of(course));

        companyService.create(new CreateCompanyRequest("Umbrella", null, null, null, null,
                java.util.List.of("safety", "safety")));

        // Duplicates are ignored: one grant per course.
        org.mockito.Mockito.verify(companyCourseRepository, org.mockito.Mockito.times(1))
                .save(org.mockito.ArgumentMatchers.any());

        org.mockito.Mockito.when(courseRepository.findBySlug("nope")).thenReturn(java.util.Optional.empty());
        assertThatThrownBy(() -> companyService.create(new CreateCompanyRequest("Other", null, null, null, null,
                java.util.List.of("nope"))))
                .isInstanceOf(com.viralgaraj.lms.common.exception.ResourceNotFoundException.class);
    }
}
