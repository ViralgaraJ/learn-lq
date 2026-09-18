package com.viralgaraj.lms.security;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtServiceTest {

    private static final String SECRET = "test-secret-that-is-at-least-32-bytes-long!!";
    private final JwtService jwtService = new JwtService(
            new JwtProperties(SECRET, "lms-test", 3600, 100000));

    private User sampleUser() {
        Company company = Fixtures.company("Acme");
        User user = Fixtures.user(company, Role.HR, "Jane Doe");
        user.setDepartment(Department.builder().company(company).name("Engineering").build());
        return user;
    }

    @Test
    void generatesTokenWithExpectedClaims() {
        User user = sampleUser();
        String token = jwtService.generateAccessToken(user);

        Claims claims = jwtService.parse(token).getPayload();
        assertThat(claims.getSubject()).isEqualTo(user.getId().toString());
        assertThat(claims.get("email", String.class)).isEqualTo(user.getEmail());
        assertThat(claims.get("role", String.class)).isEqualTo("HR");
        assertThat(claims.get("companyId", String.class)).isEqualTo(user.getCompany().getId().toString());
        assertThat(claims.get("department", String.class)).isEqualTo("Engineering");
        assertThat(claims.getIssuer()).isEqualTo("lms-test");
    }

    @Test
    void nullDepartmentSerialisesAsNullClaim() {
        User user = sampleUser();
        user.setDepartment(null);
        Claims claims = jwtService.parse(jwtService.generateAccessToken(user)).getPayload();
        assertThat(claims.get("department")).isNull();
    }

    @Test
    void parseRejectsTokenSignedWithADifferentSecret() {
        String foreign = new JwtService(new JwtProperties("another-secret-that-is-32-bytes-minimum!!", "lms-test", 3600, 1))
                .generateAccessToken(sampleUser());
        assertThatThrownBy(() -> jwtService.parse(foreign)).isInstanceOf(JwtException.class);
    }

    @Test
    void parseRejectsWrongIssuer() {
        String other = new JwtService(new JwtProperties(SECRET, "someone-else", 3600, 1))
                .generateAccessToken(sampleUser());
        assertThatThrownBy(() -> jwtService.parse(other)).isInstanceOf(JwtException.class);
    }

    @Test
    void parseRejectsExpiredToken() {
        String expired = new JwtService(new JwtProperties(SECRET, "lms-test", -10, 1))
                .generateAccessToken(sampleUser());
        assertThatThrownBy(() -> jwtService.parse(expired)).isInstanceOf(JwtException.class);
    }

    @Test
    void exposesAccessTtl() {
        assertThat(jwtService.getAccessTtlSeconds()).isEqualTo(3600);
    }
}
