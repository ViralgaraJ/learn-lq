package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.DepartmentCatalog;
import com.viralgaraj.lms.dto.DepartmentDtos.AddToCompaniesResult;
import com.viralgaraj.lms.dto.DepartmentDtos.CatalogEntryRequest;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.DepartmentCatalogRepository;
import com.viralgaraj.lms.repository.DepartmentRepository;
import com.viralgaraj.lms.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DepartmentCatalogServiceTest {

    @Mock DepartmentCatalogRepository catalogRepository;
    @Mock DepartmentRepository departmentRepository;
    @Mock CompanyRepository companyRepository;
    @Mock UserRepository userRepository;
    @Mock DepartmentService departmentService;

    DepartmentProvisioner provisioner;
    DepartmentCatalogService service;

    private final Company acme = Fixtures.company("Acme");
    private final Company beta = Fixtures.company("Beta");
    private final Company gamma = Fixtures.company("Gamma");
    private final DepartmentCatalog engineering = DepartmentCatalog.builder()
            .id(UUID.randomUUID()).name("Engineering").code("ENG").active(true).build();

    @BeforeEach
    void setup() {
        provisioner = new DepartmentProvisioner(departmentRepository, catalogRepository);
        service = new DepartmentCatalogService(catalogRepository, departmentRepository, companyRepository,
                userRepository, provisioner, departmentService);
        lenient().when(catalogRepository.findById(engineering.getId())).thenReturn(Optional.of(engineering));
        for (Company c : List.of(acme, beta, gamma)) {
            lenient().when(companyRepository.findById(c.getId())).thenReturn(Optional.of(c));
        }
    }

    private Department dept(Company c, String name, DepartmentCatalog catalog) {
        return Department.builder().id(UUID.randomUUID()).company(c).name(name).catalog(catalog).build();
    }

    // ── Add to companies ─────────────────────────────────────────────────────

    @Test
    void addToCompaniesCreatesLinksOrSkipsPerCompany() {
        // Acme: nothing yet → new department. Beta: made its own "engineering" → linked.
        // Gamma: already has the standard one → skipped.
        Department betaOwn = dept(beta, "engineering", null);
        when(departmentRepository.findByCompanyAndCatalog_Id(acme, engineering.getId())).thenReturn(Optional.empty());
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "Engineering")).thenReturn(Optional.empty());
        when(departmentRepository.findByCompanyAndCatalog_Id(beta, engineering.getId())).thenReturn(Optional.empty());
        when(departmentRepository.findByCompanyAndNameIgnoreCase(beta, "Engineering")).thenReturn(Optional.of(betaOwn));
        when(departmentRepository.findByCompanyAndCatalog_Id(gamma, engineering.getId()))
                .thenReturn(Optional.of(dept(gamma, "Engineering", engineering)));

        AddToCompaniesResult r = service.addToCompanies(engineering.getId(),
                List.of(acme.getId(), beta.getId(), gamma.getId(), acme.getId()));

        assertThat(r).isEqualTo(new AddToCompaniesResult(1, 1, 1));
        assertThat(betaOwn.getCatalog()).isSameAs(engineering);
        ArgumentCaptor<Department> saved = ArgumentCaptor.forClass(Department.class);
        verify(departmentRepository).save(saved.capture());
        assertThat(saved.getValue().getCompany()).isSameAs(acme);
        assertThat(saved.getValue().getCatalog()).isSameAs(engineering);
    }

    @Test
    void anArchivedEntryCannotBeAddedToCompanies() {
        engineering.setActive(false);
        assertThatThrownBy(() -> service.addToCompanies(engineering.getId(), List.of(acme.getId())))
                .isInstanceOf(BadRequestException.class);
        verify(departmentRepository, never()).save(any());
    }

    // ── Rename / archive ─────────────────────────────────────────────────────

    @Test
    void renamingAnEntryRenamesLinkedCopiesExceptLocalRenamesAndClashes() {
        Department follows = dept(acme, "Engineering", engineering);
        Department localRename = dept(beta, "Tech", engineering);
        localRename.setNameCustomised(true);
        Department clashes = dept(gamma, "Engineering", engineering);
        when(departmentRepository.findByCatalog_Id(engineering.getId())).thenReturn(List.of(follows, localRename, clashes));
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "Product Engineering")).thenReturn(Optional.empty());
        when(departmentRepository.findByCompanyAndNameIgnoreCase(beta, "Product Engineering")).thenReturn(Optional.empty());
        when(departmentRepository.findByCompanyAndNameIgnoreCase(gamma, "Product Engineering"))
                .thenReturn(Optional.of(dept(gamma, "Product Engineering", null)));
        when(departmentRepository.findAll()).thenReturn(List.of());
        when(catalogRepository.findAllByOrderBySortOrderAscNameAsc()).thenReturn(List.of(engineering));

        service.update(engineering.getId(), new CatalogEntryRequest("Product Engineering", null, null, null, null, null));

        assertThat(engineering.getName()).isEqualTo("Product Engineering");
        assertThat(follows.getName()).isEqualTo("Product Engineering");
        assertThat(localRename.getName()).isEqualTo("Tech");
        assertThat(clashes.getName()).isEqualTo("Engineering");
    }

    @Test
    void archivingKeepsCompanyDepartmentsAndStopsOfferingIt() {
        engineering.setDefaultForNewCompanies(true);
        service.archive(engineering.getId());
        assertThat(engineering.isActive()).isFalse();
        assertThat(engineering.isDefaultForNewCompanies()).isFalse();
        verify(departmentRepository, never()).delete(any());
    }

    @Test
    void createRejectsDuplicateNamesAndBadCodes() {
        when(catalogRepository.findByNameIgnoreCase("engineering")).thenReturn(Optional.of(engineering));
        assertThatThrownBy(() -> service.create(new CatalogEntryRequest("engineering", null, null, null, null, null)))
                .isInstanceOf(ConflictException.class);

        assertThatThrownBy(() -> service.create(new CatalogEntryRequest("Legal", "no spaces!", null, null, null, null)))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void removeFromCompanyDelegatesToTheSafeDelete() {
        Department acmeEng = dept(acme, "Engineering", engineering);
        when(departmentRepository.findByCompanyAndCatalog_Id(acme, engineering.getId())).thenReturn(Optional.of(acmeEng));
        UUID moveTo = UUID.randomUUID();

        service.removeFromCompany(engineering.getId(), acme.getId(), moveTo, false);

        verify(departmentService).deleteById(acmeEng.getId(), moveTo, false);
    }

    // ── Provisioner (company creation / add by name) ─────────────────────────

    @Test
    void addingByAStandardNameLinksToTheCatalogue() {
        when(catalogRepository.findByNameIgnoreCase("engineering")).thenReturn(Optional.of(engineering));
        when(departmentRepository.save(any(Department.class))).thenAnswer(inv -> inv.getArgument(0));

        Department d = provisioner.addByName(acme, "  engineering ");

        assertThat(d.getCatalog()).isSameAs(engineering);
        assertThat(d.getName()).isEqualTo("Engineering");
    }

    @Test
    void addingANewNameCreatesItOnceInTheCatalogue() {
        when(departmentRepository.save(any(Department.class))).thenAnswer(inv -> inv.getArgument(0));
        when(catalogRepository.save(any(DepartmentCatalog.class))).thenAnswer(inv -> {
            DepartmentCatalog e = inv.getArgument(0);
            e.setId(UUID.randomUUID());
            return e;
        });

        Department d = provisioner.addByName(acme, "Skunkworks");

        // Not company-only any more: the next company that types it joins this one.
        assertThat(d.getCatalog()).isNotNull();
        assertThat(d.getCatalog().getName()).isEqualTo("Skunkworks");
        assertThat(d.getCatalog().isDefaultForNewCompanies()).isFalse();
    }

    @Test
    void aCompanyCannotGetTheSameDepartmentTwice() {
        when(departmentRepository.existsByCompanyAndNameIgnoreCase(acme, "Engineering")).thenReturn(true);
        assertThatThrownBy(() -> provisioner.addByName(acme, "Engineering")).isInstanceOf(ConflictException.class);

        // Also when the company renamed its copy locally.
        when(catalogRepository.findByNameIgnoreCase("engineering")).thenReturn(Optional.of(engineering));
        when(departmentRepository.findByCompanyAndCatalog_Id(acme, engineering.getId()))
                .thenReturn(Optional.of(Department.builder().company(acme).name("Tech").catalog(engineering).build()));
        assertThatThrownBy(() -> provisioner.addByName(acme, "engineering"))
                .isInstanceOf(ConflictException.class).hasMessageContaining("Tech");
    }

    /** A1: an entry no company uses can be deleted for good. */
    @Test
    void anUnusedEntryCanBeDeletedPermanently() {
        when(departmentRepository.findByCatalog_Id(engineering.getId())).thenReturn(List.of());

        service.deletePermanently(engineering.getId());

        verify(catalogRepository).delete(engineering);
    }

    /** A1: one still used by a company must be removed from it (or archived) first. */
    @Test
    void anEntryACompanyUsesIsNotDeleted() {
        com.viralgaraj.lms.domain.Department copy = Fixtures.department(acme, "Engineering");
        when(departmentRepository.findByCatalog_Id(engineering.getId())).thenReturn(List.of(copy));

        assertThatThrownBy(() -> service.deletePermanently(engineering.getId()))
                .isInstanceOf(com.viralgaraj.lms.common.exception.ConflictException.class)
                .hasMessageContaining("used by 1 company");
        verify(catalogRepository, never()).delete(any());
    }

    @Test
    void archivedNamesMustBeRestoredFirst() {
        engineering.setActive(false);
        when(catalogRepository.findByNameIgnoreCase("Engineering")).thenReturn(Optional.of(engineering));
        assertThatThrownBy(() -> provisioner.addByName(acme, "Engineering")).isInstanceOf(BadRequestException.class);
    }

    @Test
    void aLocalRenameCannotTakeAnotherDepartmentsName() {
        DepartmentCatalog sales = DepartmentCatalog.builder().id(UUID.randomUUID()).name("Sales").build();
        Department acmeEng = Department.builder().company(acme).name("Engineering").catalog(engineering).build();
        when(catalogRepository.findByNameIgnoreCase("Sales")).thenReturn(Optional.of(sales));
        assertThatThrownBy(() -> provisioner.assertLocalNameAllowed(acmeEng, "Sales")).isInstanceOf(ConflictException.class);
        when(catalogRepository.findByNameIgnoreCase("Tech")).thenReturn(Optional.empty());
        provisioner.assertLocalNameAllowed(acmeEng, "Tech");
    }

    @Test
    void provisioningAtCompanyCreationRefusesArchivedEntries() {
        engineering.setActive(false);
        assertThatThrownBy(() -> provisioner.provision(acme, List.of(engineering.getId()), List.of()))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void provisioningAddsStandardAndCustomDepartments() {
        when(departmentRepository.findByCompanyAndCatalog_Id(acme, engineering.getId())).thenReturn(Optional.empty());
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "Engineering")).thenReturn(Optional.empty());
        when(departmentRepository.save(any(Department.class))).thenAnswer(inv -> inv.getArgument(0));
        when(catalogRepository.save(any(DepartmentCatalog.class))).thenAnswer(inv -> inv.getArgument(0));

        provisioner.provision(acme, List.of(engineering.getId(), engineering.getId()), List.of("Skunkworks"));

        ArgumentCaptor<Department> saved = ArgumentCaptor.forClass(Department.class);
        verify(departmentRepository, org.mockito.Mockito.times(2)).save(saved.capture());
        assertThat(saved.getAllValues()).extracting(Department::getName).containsExactly("Engineering", "Skunkworks");
    }
}
