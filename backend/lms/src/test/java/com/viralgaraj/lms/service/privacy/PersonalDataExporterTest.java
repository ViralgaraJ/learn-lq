package com.viralgaraj.lms.service.privacy;

import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class PersonalDataExporterTest {

    @Test
    void columnsBecomeCamelCase() {
        assertThat(PersonalDataExporter.camel("last_login_at")).isEqualTo("lastLoginAt");
        assertThat(PersonalDataExporter.camel("email")).isEqualTo("email");
    }

    @Test
    void valuesBecomePlainJson() {
        Instant t = Instant.parse("2026-12-24T10:15:30Z");
        assertThat(PersonalDataExporter.plain(Timestamp.from(t))).isEqualTo("2026-12-24T10:15:30Z");
        assertThat(PersonalDataExporter.plain(java.sql.Date.valueOf("2026-01-05"))).isEqualTo("2026-01-05");
        UUID id = UUID.randomUUID();
        assertThat(PersonalDataExporter.plain(id)).isEqualTo(id.toString());
        assertThat(PersonalDataExporter.plain(new BigDecimal("87.50"))).isEqualTo(87.5);
        assertThat(PersonalDataExporter.plain(new BigDecimal("3"))).isEqualTo(3L);
        assertThat(PersonalDataExporter.plain(new byte[] {1, 2})).isNull();
    }

    @Test
    void fileNamesAreSafeAndUnique() {
        Set<String> used = new HashSet<>();
        assertThat(PersonalDataExporter.uniqueFileName("Sam.Lee@Acme.com", used)).isEqualTo("sam.lee@acme.com");
        assertThat(PersonalDataExporter.uniqueFileName("sam.lee@acme.com", used)).isEqualTo("sam.lee@acme.com-2");
        assertThat(PersonalDataExporter.uniqueFileName("../../etc/passwd", used)).doesNotContain("/").startsWith("person");
    }

    @Test
    void csvCellsAreEscapedAndFormulaSafe() {
        assertThat(PersonalDataExporter.cell("=HYPERLINK(\"x\")")).isEqualTo("\"'=HYPERLINK(\"\"x\"\")\"");
        assertThat(PersonalDataExporter.cell(null)).isEmpty();
        String csv = PersonalDataExporter.peopleCsv(List.of(Map.of("email", "a@b.c", "fullName", "Ann", "lessonsCompleted", 4)));
        assertThat(csv).startsWith("\uFEFFEmail,Name").contains("\"a@b.c\",\"Ann\"").contains("\"4\"");
    }

    @Test
    void companyZipHasReadmeCompanyPeopleAndOneFilePerPerson() throws Exception {
        NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
        UUID cid = UUID.randomUUID();
        UUID uid = UUID.randomUUID();
        when(jdbc.queryForList(anyString(), anyMap())).thenAnswer(inv -> {
            String sql = inv.getArgument(0);
            if (sql.contains("from companies where id")) {
                return List.of(new java.util.HashMap<>(Map.of("id", cid, "name", "Acme Corp")));
            }
            if (sql.contains("as lessons_completed")) {
                return List.of(new java.util.HashMap<>(Map.of("id", uid, "email", "sam@acme.com", "full_name", "Sam")));
            }
            if (sql.contains("from users u join companies")) {
                return List.of(new java.util.HashMap<>(Map.of("id", uid, "email", "sam@acme.com")));
            }
            return List.of();
        });
        PersonalDataExporter exporter = new PersonalDataExporter(jdbc, JsonMapper.builder().build());

        byte[] zip = exporter.exportCompanyZip(cid);

        List<String> names = new java.util.ArrayList<>();
        try (var in = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(zip))) {
            for (var e = in.getNextEntry(); e != null; e = in.getNextEntry()) {
                names.add(e.getName());
            }
        }
        assertThat(names).containsExactly("README.txt", "company.json", "people.csv", "people/sam@acme.com.json");
    }

    @Test
    void unknownUserIsNotFound() {
        NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
        when(jdbc.queryForList(anyString(), anyMap())).thenReturn(List.of());
        PersonalDataExporter exporter = new PersonalDataExporter(jdbc, JsonMapper.builder().build());
        assertThatThrownBy(() -> exporter.exportUser(UUID.randomUUID())).isInstanceOf(ResourceNotFoundException.class);
    }
}
