package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.SupportContact;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.SupportDtos.SupportContactSettings;
import com.viralgaraj.lms.dto.SupportDtos.UpdateSupportContactRequest;
import com.viralgaraj.lms.repository.SupportContactRepository;
import com.viralgaraj.lms.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SupportContactServiceTest {

    @Mock SupportContactRepository repository;
    @Mock UserRepository userRepository;
    @InjectMocks SupportContactService service;

    private SupportContact stored(SupportContact c) {
        lenient().when(repository.findById(SupportContact.ID)).thenReturn(Optional.of(c));
        lenient().when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        return c;
    }

    @Test
    void savesTidiedValuesAndRecordsWhoChangedThem() {
        Company acme = Fixtures.company("Acme");
        User admin = Fixtures.user(acme, Role.ADMIN, "Root");
        stored(SupportContact.builder().build());
        when(userRepository.findById(admin.getId())).thenReturn(Optional.of(admin));

        SupportContactSettings s = service.update(new UpdateSupportContactRequest(
                "  +94 11 234  5678 ", " Mon–Fri, 8:30 AM – 5:30 PM ", " Help@SpaizeTrans.LK ",
                "Within 1 business day", "  ", true), admin.getId());

        assertThat(s.contact().hotlinePhone()).isEqualTo("+94 11 234 5678");
        assertThat(s.contact().hotlineHours()).isEqualTo("Mon–Fri, 8:30 AM – 5:30 PM");
        assertThat(s.contact().supportEmail()).isEqualTo("help@spaizetrans.lk");
        assertThat(s.contact().note()).isNull();
        assertThat(s.showOnSignIn()).isTrue();
        assertThat(s.updatedByName()).isEqualTo(admin.getFullName());
    }

    @Test
    void refusesSomethingThatIsNotAPhoneNumber() {
        stored(SupportContact.builder().build());
        for (String bad : new String[] {"call us", "123", "+94 11 234 5678 ext 9", "1234567890123456"}) {
            assertThatThrownBy(() -> service.update(new UpdateSupportContactRequest(bad, null, null, null, null, true), null))
                    .as(bad).isInstanceOf(BadRequestException.class).hasMessageContaining("phone number");
        }
        verify(repository, never()).save(any());
    }

    @Test
    void refusesAnInvalidEmail() {
        stored(SupportContact.builder().build());
        assertThatThrownBy(() -> service.update(new UpdateSupportContactRequest(null, null, "help@", null, null, true), null))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("support email");
    }

    @Test
    void aNoteWithoutAnyWayToContactIsRefused() {
        stored(SupportContact.builder().build());
        assertThatThrownBy(() -> service.update(new UpdateSupportContactRequest(null, null, null, null, "Call us", false), null))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("hotline number or a support email");
    }

    @Test
    void hoursAndResponseTimeAreDroppedWithoutTheirPhoneOrEmail() {
        stored(SupportContact.builder().build());
        SupportContactSettings s = service.update(new UpdateSupportContactRequest(
                null, "9 to 5", "help@acme.com", "Same day", null, true), null);
        assertThat(s.contact().hotlineHours()).isNull();
        assertThat(s.contact().emailResponseTime()).isEqualTo("Same day");
    }

    @Test
    void theSignInPageGetsTheContactOnlyWhenAllowedAndSet() {
        SupportContact c = stored(SupportContact.builder().supportEmail("help@acme.com").showOnSignIn(true).build());
        assertThat(service.publicContact()).isPresent();
        c.setShowOnSignIn(false);
        assertThat(service.publicContact()).isEmpty();
        assertThat(service.contact().supportEmail()).isEqualTo("help@acme.com"); // signed-in users still see it
        c.setShowOnSignIn(true);
        c.setSupportEmail(null);
        assertThat(service.publicContact()).isEmpty();
    }
}
