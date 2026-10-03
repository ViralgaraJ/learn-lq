package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.repository.DepartmentRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DepartmentServiceTest {

    @Mock DepartmentRepository departmentRepository;
    @Mock CompanyService companyService;
    @Mock com.viralgaraj.lms.repository.UserRepository userRepository;
    @Mock com.viralgaraj.lms.repository.DepartmentCatalogRepository catalogRepository;
    DepartmentService departmentService;

    @org.junit.jupiter.api.BeforeEach
    void setup() {
        departmentService = new DepartmentService(departmentRepository, companyService, userRepository,
                new DepartmentProvisioner(departmentRepository, catalogRepository));
    }

    private final Company acme = Fixtures.company("Acme");

    @AfterEach
    void clear() {
        TestSecurity.clear();
    }

    @Test
    void hrListsOwnCompanyDepartments() {
        TestSecurity.asHr(acme.getId());
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(departmentRepository.findByCompanyOrderByNameAsc(acme))
                .thenReturn(List.of(Fixtures.department(acme, "Engineering"), Fixtures.department(acme, "Sales")));
        assertThat(departmentService.list(null)).containsExactly("Engineering", "Sales");
    }

    @Test
    void registrationListsAnActiveCompanysDepartmentsWithoutSignIn() {
        when(companyService.findById(acme.getId())).thenReturn(Optional.of(acme));
        when(departmentRepository.findByCompanyOrderByNameAsc(acme))
                .thenReturn(List.of(Fixtures.department(acme, "Engineering"), Fixtures.department(acme, "Sales")));
        assertThat(departmentService.listForRegistration(acme.getId())).containsExactly("Engineering", "Sales");
    }

    @Test
    void registrationShowsNoDepartmentsForAnInactiveCompany() {
        acme.setActive(false);
        when(companyService.findById(acme.getId())).thenReturn(Optional.of(acme));
        assertThat(departmentService.listForRegistration(acme.getId())).isEmpty();
    }

    @Test
    void registrationShowsNoDepartmentsForAnUnknownCompany() {
        java.util.UUID unknown = java.util.UUID.randomUUID();
        when(companyService.findById(unknown)).thenReturn(Optional.empty());
        assertThat(departmentService.listForRegistration(unknown)).isEmpty();
    }

    @Test
    void adminWithNoCompanyGetsDistinctUnion() {
        TestSecurity.asAdmin();
        when(departmentRepository.findAll()).thenReturn(List.of(
                Fixtures.department(acme, "Engineering"),
                Fixtures.department(Fixtures.company("Beta"), "Engineering"),
                Fixtures.department(acme, "Sales")));
        assertThat(departmentService.list(null)).containsExactly("Engineering", "Sales");
    }

    @Test
    void createRejectsDuplicate() {
        TestSecurity.asAdmin();
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(departmentRepository.existsByCompanyAndNameIgnoreCase(acme, "Engineering")).thenReturn(true);
        assertThatThrownBy(() -> departmentService.create("Engineering", acme.getId()))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void createSavesTrimmedName() {
        TestSecurity.asAdmin();
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(departmentRepository.existsByCompanyAndNameIgnoreCase(any(), any())).thenReturn(false);
        when(departmentRepository.findByCompanyOrderByNameAsc(acme)).thenReturn(List.of());
        when(catalogRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        departmentService.create("  Design  ", acme.getId());
        org.mockito.ArgumentCaptor<Department> saved = org.mockito.ArgumentCaptor.forClass(Department.class);
        verify(departmentRepository).save(saved.capture());
        assertThat(saved.getValue().getName()).isEqualTo("Design");
        // A brand-new name becomes a catalogue department other companies can join.
        verify(catalogRepository).save(any());
    }

    @Test
    void adminCreateRequiresCompanyId() {
        TestSecurity.asAdmin();
        assertThatThrownBy(() -> departmentService.create("Design", null))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void detailsCountsMembersAndEmployeesPerDepartment() {
        TestSecurity.asAdmin();
        Department eng = Fixtures.department(acme, "Engineering");
        Department sales = Fixtures.department(acme, "Sales");
        when(departmentRepository.findAll()).thenReturn(List.of(sales, eng));
        when(userRepository.countMembersByDepartment()).thenReturn(List.<Object[]>of(new Object[]{eng.getId(), 5L, 4L}));

        var details = departmentService.details(null);

        assertThat(details).extracting("name").containsExactly("Engineering", "Sales");
        assertThat(details.get(0).members()).isEqualTo(5);
        assertThat(details.get(0).employees()).isEqualTo(4);
        assertThat(details.get(1).members()).isZero();
    }

    @Test
    void renameRejectsDuplicateInSameCompanyButAllowsCaseChange() {
        TestSecurity.asAdmin();
        Department eng = Fixtures.department(acme, "Engineering");
        Department sales = Fixtures.department(acme, "Sales");
        when(departmentRepository.findById(eng.getId())).thenReturn(Optional.of(eng));
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "Sales")).thenReturn(Optional.of(sales));
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "ENGINEERING")).thenReturn(Optional.of(eng));

        assertThatThrownBy(() -> departmentService.rename(eng.getId(), "Sales")).isInstanceOf(ConflictException.class);
        assertThat(departmentService.rename(eng.getId(), "  ENGINEERING  ").name()).isEqualTo("ENGINEERING");
    }

    @Test
    void renameValidatesLength() {
        TestSecurity.asAdmin();
        Department eng = Fixtures.department(acme, "Engineering");
        when(departmentRepository.findById(eng.getId())).thenReturn(Optional.of(eng));
        assertThatThrownBy(() -> departmentService.rename(eng.getId(), "A")).isInstanceOf(BadRequestException.class);
    }

    @Test
    void deleteWithMembersIsRefusedUnlessTheyAreMovedOrUnassigned() {
        TestSecurity.asAdmin();
        Department eng = Fixtures.department(acme, "Engineering");
        when(departmentRepository.findById(eng.getId())).thenReturn(Optional.of(eng));
        when(userRepository.countByDepartment_Id(eng.getId())).thenReturn(3L);

        assertThatThrownBy(() -> departmentService.deleteById(eng.getId(), null, false))
                .isInstanceOf(ConflictException.class).hasMessageContaining("3 members");
        verify(departmentRepository, org.mockito.Mockito.never()).delete(any());
    }

    @Test
    void deleteMovesMembersToAnotherDepartmentOfTheSameCompany() {
        TestSecurity.asAdmin();
        Department eng = Fixtures.department(acme, "Engineering");
        Department ops = Fixtures.department(acme, "Ops");
        when(departmentRepository.findById(eng.getId())).thenReturn(Optional.of(eng));
        when(departmentRepository.findById(ops.getId())).thenReturn(Optional.of(ops));
        when(userRepository.countByDepartment_Id(eng.getId())).thenReturn(3L);

        departmentService.deleteById(eng.getId(), ops.getId(), false);

        verify(userRepository).moveDepartmentMembers(eng.getId(), ops);
        verify(departmentRepository).delete(eng);
    }

    @Test
    void deleteRefusesToMoveMembersIntoAnotherCompany() {
        TestSecurity.asAdmin();
        Department eng = Fixtures.department(acme, "Engineering");
        Department foreign = Fixtures.department(Fixtures.company("Beta"), "Ops");
        when(departmentRepository.findById(eng.getId())).thenReturn(Optional.of(eng));
        when(departmentRepository.findById(foreign.getId())).thenReturn(Optional.of(foreign));
        when(userRepository.countByDepartment_Id(eng.getId())).thenReturn(2L);

        assertThatThrownBy(() -> departmentService.deleteById(eng.getId(), foreign.getId(), false))
                .isInstanceOf(BadRequestException.class);
        verify(departmentRepository, org.mockito.Mockito.never()).delete(any());
    }

    @Test
    void deleteCanLeaveMembersUnassignedOrDeleteAnEmptyDepartment() {
        TestSecurity.asAdmin();
        Department eng = Fixtures.department(acme, "Engineering");
        Department empty = Fixtures.department(acme, "Empty");
        when(departmentRepository.findById(eng.getId())).thenReturn(Optional.of(eng));
        when(departmentRepository.findById(empty.getId())).thenReturn(Optional.of(empty));
        when(userRepository.countByDepartment_Id(eng.getId())).thenReturn(2L);
        when(userRepository.countByDepartment_Id(empty.getId())).thenReturn(0L);

        departmentService.deleteById(eng.getId(), null, true);
        departmentService.deleteById(empty.getId(), null, false);

        verify(userRepository).unassignDepartmentMembers(eng.getId());
        verify(departmentRepository).delete(eng);
        verify(departmentRepository).delete(empty);
    }

    @Test
    void oldDeleteByNameAlsoRefusesToOrphanMembers() {
        TestSecurity.asAdmin();
        Department eng = Fixtures.department(acme, "Engineering");
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "Engineering")).thenReturn(Optional.of(eng));
        when(userRepository.countByDepartment_Id(eng.getId())).thenReturn(1L);

        assertThatThrownBy(() -> departmentService.remove("Engineering", acme.getId())).isInstanceOf(ConflictException.class);
    }

    @Test
    void removeThrowsWhenMissing() {
        TestSecurity.asAdmin();
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "Ghost")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> departmentService.remove("Ghost", acme.getId()))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void removeDeletesAndReturnsRemaining() {
        TestSecurity.asHr(acme.getId());
        Department eng = Fixtures.department(acme, "Engineering");
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "Engineering")).thenReturn(Optional.of(eng));
        when(departmentRepository.findByCompanyOrderByNameAsc(acme)).thenReturn(List.of());
        departmentService.remove("Engineering", null); // HR ignores passed id, uses own company
        verify(departmentRepository).delete(eng);
    }

    @Test
    void renamingAStandardDepartmentLocallyKeepsTheLinkButStopsCatalogueSync() {
        TestSecurity.asAdmin();
        var eng = com.viralgaraj.lms.domain.DepartmentCatalog.builder().id(java.util.UUID.randomUUID()).name("Engineering").build();
        Department d = Fixtures.department(acme, "Engineering");
        d.setCatalog(eng);
        when(departmentRepository.findById(d.getId())).thenReturn(java.util.Optional.of(d));
        when(departmentRepository.findByCompanyAndNameIgnoreCase(any(), any())).thenReturn(java.util.Optional.empty());

        var renamed = departmentService.rename(d.getId(), "Tech");
        assertThat(d.getCatalog()).isSameAs(eng);
        assertThat(d.isNameCustomised()).isTrue();
        assertThat(renamed.standardName()).isEqualTo("Engineering");

        departmentService.rename(d.getId(), "Engineering");
        assertThat(d.isNameCustomised()).isFalse();
    }

    @Test
    void acrossCompaniesARenamedCopyIsListedUnderItsStandardName() {
        TestSecurity.asAdmin();
        var eng = com.viralgaraj.lms.domain.DepartmentCatalog.builder().id(java.util.UUID.randomUUID()).name("Engineering").build();
        Department tech = Fixtures.department(Fixtures.company("Beta"), "Tech");
        tech.setCatalog(eng);
        when(departmentRepository.findAll()).thenReturn(List.of(Fixtures.department(acme, "Engineering"), tech));
        assertThat(departmentService.list(null)).containsExactly("Engineering");
    }
}
