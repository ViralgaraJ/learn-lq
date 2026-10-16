package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.common.exception.SeatLimitException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.PlatformSettings;
import com.viralgaraj.lms.dto.SeatDtos.SeatUsage;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.CompanySeatGrantRepository;
import com.viralgaraj.lms.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class SeatServiceTest {

    @Mock CompanyRepository companyRepository;
    @Mock CompanySeatGrantRepository grantRepository;
    @Mock UserRepository userRepository;
    @Mock PlatformSettingsService platformSettingsService;
    @InjectMocks SeatService service;

    Company acme = Fixtures.company("Acme");

    @BeforeEach
    void setUp() {
        when(platformSettingsService.current()).thenReturn(PlatformSettings.builder().defaultEmployeeLimit(100).build());
        when(companyRepository.findById(acme.getId())).thenReturn(Optional.of(acme));
        when(companyRepository.lockById(acme.getId())).thenReturn(Optional.of(acme));
    }

    @AfterEach
    void tearDown() {
        TestSecurity.clear();
    }

    private void seats(long used, long extra) {
        when(userRepository.countSeatsUsed(acme.getId())).thenReturn(used);
        when(grantRepository.sumSeats(acme.getId())).thenReturn(extra);
    }

    @Test
    void theLimitIsTheDefaultOrTheCompanyBasePlusPackages() {
        seats(87, 0);
        SeatUsage u = service.usage(acme.getId());
        assertThat(u.limit()).isEqualTo(100);
        assertThat(u.customBase()).isFalse();
        assertThat(u.remaining()).isEqualTo(13);
        assertThat(u.percent()).isEqualTo(87);

        acme.setEmployeeLimit(40);
        seats(87, 50);
        u = service.usage(acme.getId());
        assertThat(u.baseLimit()).isEqualTo(40);
        assertThat(u.customBase()).isTrue();
        assertThat(u.limit()).isEqualTo(90);
        assertThat(u.remaining()).isEqualTo(3);
    }

    @Test
    void hrCanFillTheLastSeatButNotGoPastIt() {
        TestSecurity.asHr(acme.getId());
        seats(99, 0);
        assertThatCode(() -> service.reserve(acme.getId(), 1, "add an employee")).doesNotThrowAnyException();

        seats(100, 0);
        assertThatThrownBy(() -> service.reserve(acme.getId(), 1, "add an employee"))
                .isInstanceOf(SeatLimitException.class)
                .hasMessageContaining("all 100");
    }

    @Test
    void anImportNeedingMoreSeatsThanAreLeftIsRefusedWithTheNumbers() {
        TestSecurity.asHr(acme.getId());
        seats(75, 0);
        assertThatThrownBy(() -> service.reserve(acme.getId(), 40, "import these 40 employees"))
                .isInstanceOf(SeatLimitException.class)
                .hasMessageContaining("need 40 seats")
                .hasMessageContaining("only 25 left")
                .hasMessageContaining("75 of 100");
    }

    @Test
    void adminsAreNotLimitedAndNothingIsLocked() {
        TestSecurity.asAdmin();
        seats(500, 0);
        assertThatCode(() -> service.reserve(acme.getId(), 10, "add employees")).doesNotThrowAnyException();
        verify(companyRepository, never()).lockById(any());
    }

    @Test
    void theCompanyRowIsLockedWhileHrTakesASeat() {
        TestSecurity.asHr(acme.getId());
        seats(10, 0);
        service.reserve(acme.getId(), 1, "add an employee");
        verify(companyRepository).lockById(acme.getId());
    }
}
