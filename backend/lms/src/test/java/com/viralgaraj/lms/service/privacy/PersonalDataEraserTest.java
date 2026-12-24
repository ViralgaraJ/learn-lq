package com.viralgaraj.lms.service.privacy;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.service.privacy.PersonalDataEraser.CompanyErasure;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class PersonalDataEraserTest {

    @Mock NamedParameterJdbcTemplate jdbc;
    PersonalDataEraser eraser;

    final UUID companyId = UUID.randomUUID();
    final UUID adminCompany = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        eraser = new PersonalDataEraser(jdbc);
        when(jdbc.queryForList(contains("select name from companies"), anyMap(), eq(String.class)))
                .thenReturn(List.of("Acme Corp"));
        when(jdbc.queryForObject(contains("role = 'ADMIN'"), anyMap(), eq(Integer.class))).thenReturn(0);
    }

    @Test
    void erasesEveryoneThenTheCompanyAndReportsIt() {
        UUID a = UUID.randomUUID();
        UUID b = UUID.randomUUID();
        when(jdbc.queryForList(contains("select id, email, full_name from users"), anyMap())).thenReturn(List.of(
                Map.of("id", a, "email", "a@acme.com", "full_name", "Ann A"),
                Map.of("id", b, "email", "b@acme.com", "full_name", "Ben B")));

        CompanyErasure report = eraser.eraseCompany(companyId, "  Acme Corp ", adminCompany);

        assertThat(report.companyName()).isEqualTo("Acme Corp");
        assertThat(report.peopleDeleted()).isEqualTo(2);
        assertThat(Duration.between(report.erasedAt(), report.goneFromBackupsBy())).isEqualTo(Duration.ofDays(14));
        InOrder order = inOrder(jdbc);
        order.verify(jdbc).update(contains("delete from email_outbox"), anyMap());
        order.verify(jdbc).update(eq("delete from audit_events where company_id = :cid"), anyMap());
        order.verify(jdbc).update(eq("delete from users where company_id = :cid"), anyMap());
        order.verify(jdbc).update(eq("delete from companies where id = :cid"), anyMap());
    }

    @Test
    void theNameMustMatchExactly() {
        assertThatThrownBy(() -> eraser.eraseCompany(companyId, "acme corp", adminCompany))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("Type the company name");
        verify(jdbc, never()).update(anyString(), anyMap());
    }

    @Test
    void notTheAdminsOwnCompany() {
        assertThatThrownBy(() -> eraser.eraseCompany(companyId, "Acme Corp", companyId))
                .isInstanceOf(BadRequestException.class);
        verify(jdbc, never()).update(anyString(), anyMap());
    }

    @Test
    void notACompanyWithAdminAccounts() {
        when(jdbc.queryForObject(contains("role = 'ADMIN'"), anyMap(), eq(Integer.class))).thenReturn(1);
        assertThatThrownBy(() -> eraser.eraseCompany(companyId, "Acme Corp", adminCompany))
                .isInstanceOf(ConflictException.class).hasMessageContaining("admin accounts");
        verify(jdbc, never()).update(anyString(), anyMap());
    }

    @Test
    void unknownCompanyIsNotFound() {
        when(jdbc.queryForList(contains("select name from companies"), anyMap(), eq(String.class))).thenReturn(List.of());
        assertThatThrownBy(() -> eraser.eraseCompany(companyId, "x", adminCompany))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @SuppressWarnings("unchecked")
    @Test
    void tracesClearOutboxActivityLogAndSeatRecords() {
        UUID id = UUID.randomUUID();
        eraser.eraseTraces(id, "sam@acme.com", "Sam Lee");

        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<Map<String, Object>> params = ArgumentCaptor.forClass(Map.class);
        verify(jdbc, org.mockito.Mockito.atLeastOnce()).update(sql.capture(), params.capture());
        String all = String.join("\n", sql.getAllValues());
        assertThat(all).contains("delete from email_outbox", "actor_email = :redacted", "ip = null",
                "target_label = :deleted", "requested_by_name", "decided_by_name", "granted_by_name");
        assertThat(params.getValue()).containsEntry("uid", id).containsEntry("email", "sam@acme.com")
                .containsEntry("name", "Sam Lee").containsEntry("deleted", "Deleted user");
    }

    @Test
    void emailBecomesALiteralPattern() {
        assertThat(PersonalDataEraser.regexLiteral("a.b+c@x.com")).isEqualTo("a\\.b\\+c@x\\.com");
        assertThat("A.B+C@X.COM".matches("(?i)" + PersonalDataEraser.regexLiteral("a.b+c@x.com"))).isTrue();
        assertThat("aXb+c@x.com".matches("(?i)" + PersonalDataEraser.regexLiteral("a.b+c@x.com"))).isFalse();
    }
}
