package com.viralgaraj.lms.service;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** S3: the seats line is generated from the number, so a description restating it isn't kept. */
class SeatPackageNoteTest {

    @Test
    void aDescriptionThatOnlyRestatesTheSeatsIsNotStored() {
        assertThat(SeatPackageService.packageNote("Room for 25 more employees.")).isNull();
        assertThat(SeatPackageService.packageNote("  room for 1,000 more employees ")).isNull();
        assertThat(SeatPackageService.packageNote("   ")).isNull();
        assertThat(SeatPackageService.packageNote(null)).isNull();
    }

    @Test
    void aRealNoteIsKeptTrimmed() {
        assertThat(SeatPackageService.packageNote("  Billed yearly. ")).isEqualTo("Billed yearly.");
        assertThat(SeatPackageService.packageNote("Room for 25 more employees, plus a kickoff session."))
                .isEqualTo("Room for 25 more employees, plus a kickoff session.");
    }
}
