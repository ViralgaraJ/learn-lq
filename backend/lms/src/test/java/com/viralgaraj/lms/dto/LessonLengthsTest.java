package com.viralgaraj.lms.dto;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** S4: lengths come from the processed videos, as the manual test measured them. */
class LessonLengthsTest {

    private static BigDecimal s(String v) {
        return new BigDecimal(v);
    }

    @Test
    void aLessonShowsItsRealLength() {
        assertThat(LessonLengths.clock(s("744.20"))).isEqualTo("12:24");
        assertThat(LessonLengths.clock(s("568"))).isEqualTo("9:28");
        assertThat(LessonLengths.clock(s("519.6"))).isEqualTo("8:40");
        assertThat(LessonLengths.clock(s("3723"))).isEqualTo("1:02:03");
    }

    @Test
    void aSeriesTotalAddsUpItsLessonsAndSkipsUnknownOnes() {
        // 12:24 + 14:40 + 9:28 = 36:32 -> 37 min
        assertThat(LessonLengths.total(Arrays.asList(s("744"), null, s("880"), s("568")))).isEqualTo("37 min");
        assertThat(LessonLengths.total(List.of(s("7200"), s("1200")))).isEqualTo("2h 20m");
        assertThat(LessonLengths.total(List.of(s("3600")))).isEqualTo("1h");
    }

    @Test
    void noLengthsMeansNoTotal() {
        assertThat(LessonLengths.total(Arrays.asList(null, null))).isNull();
        assertThat(LessonLengths.total(List.of())).isNull();
    }
}
