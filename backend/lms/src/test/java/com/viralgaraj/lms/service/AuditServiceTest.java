package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.domain.AuditEvent;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.domain.enums.AuditCategory;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.repository.AuditEventRepository;
import com.viralgaraj.lms.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AuditServiceTest {

    AuditEventRepository repository = mock(AuditEventRepository.class);
    UserRepository userRepository = mock(UserRepository.class);
    ObjectMapper objectMapper = JsonMapper.builder().build();
    AuditService service = new AuditService(repository, userRepository, objectMapper);

    Company acme = Fixtures.company("Acme");
    User hr = Fixtures.user(acme, Role.HR, "Hannah Ruwan");
    User sarah = Fixtures.employee(acme, "Sarah Johnson");

    @BeforeEach
    void setUp() {
        when(userRepository.findById(hr.getId())).thenReturn(Optional.of(hr));
    }

    @AfterEach
    void tearDown() {
        TestSecurity.clear();
    }

    @Test
    void hrChangesAreLoggedWithWhoWhatAndTheChangedFields() {
        TestSecurity.as(Role.HR, hr.getId(), acme.getId());

        service.record(AuditAction.EMPLOYEE_UPDATED, AuditService.Target.employee(sarah), "Edited Sarah",
                AuditService.Details.create().change("Department", "Sales", "Engineering").change("Name", "Same", "Same"));

        ArgumentCaptor<AuditEvent> saved = ArgumentCaptor.forClass(AuditEvent.class);
        verify(repository).save(saved.capture());
        AuditEvent e = saved.getValue();
        assertThat(e.getActorName()).isEqualTo("Hannah Ruwan");
        assertThat(e.getActorRole()).isEqualTo(Role.HR);
        assertThat(e.getCompanyName()).isEqualTo("Acme");
        assertThat(e.getCategory()).isEqualTo(AuditCategory.EMPLOYEES);
        assertThat(e.getTargetId()).isEqualTo(sarah.getId());
        assertThat(e.getTargetLabel()).contains("Sarah Johnson");
        assertThat(e.getOccurredAt()).isNotNull();
        // Only the field that really changed is kept.
        assertThat(e.getDetails()).contains("Department").contains("Engineering").doesNotContain("\"Name\"");
    }

    @Test
    void otherRolesAreNotLogged() {
        TestSecurity.asAdmin();
        service.record(AuditAction.EMPLOYEE_DELETED, AuditService.Target.employee(sarah), "Deleted Sarah", null);
        TestSecurity.asEmployee(sarah.getId(), acme.getId());
        service.record(AuditAction.PASSWORD_CHANGED, null, "Changed password", null);
        TestSecurity.clear();
        service.record(AuditAction.PASSWORD_CHANGED, null, "Changed password", null);

        verify(repository, never()).save(any());
    }

    @Test
    void recordAsLogsWithoutASignedInUserOnlyForHr() {
        service.recordAs(hr, AuditAction.EMAIL_CHANGED, null, "Confirmed their new email", null);
        service.recordAs(sarah, AuditAction.EMAIL_CHANGED, null, "Confirmed their new email", null);

        ArgumentCaptor<AuditEvent> saved = ArgumentCaptor.forClass(AuditEvent.class);
        verify(repository, times(1)).save(saved.capture());
        assertThat(saved.getValue().getActorId()).isEqualTo(hr.getId());
        assertThat(saved.getValue().getDetails()).isNull();
        assertThat(saved.getValue().getIp()).isNull(); // no web request in a unit test
    }
}
