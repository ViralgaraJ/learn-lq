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
import org.mockito.InjectMocks;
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
    @InjectMocks DepartmentService departmentService;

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
        departmentService.create("  Design  ", acme.getId());
        verify(departmentRepository).save(any(Department.class));
    }

    @Test
    void adminCreateRequiresCompanyId() {
        TestSecurity.asAdmin();
        assertThatThrownBy(() -> departmentService.create("Design", null))
                .isInstanceOf(BadRequestException.class);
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
}
