package com.viralgaraj.lms.dto;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Objects;

/**
 * How lesson and series lengths are written, from the processed videos' real durations
 * (video_assets.duration_seconds): "12:24" for a lesson, "3h 20m" / "45 min" for a series.
 */
public final class LessonLengths {

    private LessonLengths() {
    }

    /** A lesson's length as a clock: "9:28", or "1:02:03" past an hour. */
    public static String clock(BigDecimal seconds) {
        long s = seconds.setScale(0, RoundingMode.HALF_UP).longValue();
        long h = s / 3600;
        long m = (s % 3600) / 60;
        long sec = s % 60;
        return h > 0 ? String.format("%d:%02d:%02d", h, m, sec) : String.format("%d:%02d", m, sec);
    }

    /**
     * A series' total from its lessons' lengths (unknown ones are null and skipped), in the
     * way the series header shows it; null when no lesson has a length yet.
     */
    public static String total(List<BigDecimal> lessonSeconds) {
        List<BigDecimal> known = lessonSeconds.stream().filter(Objects::nonNull).toList();
        if (known.isEmpty()) {
            return null;
        }
        long minutes = known.stream().reduce(BigDecimal.ZERO, BigDecimal::add)
                .divide(BigDecimal.valueOf(60), 0, RoundingMode.HALF_UP).longValue();
        if (minutes < 60) {
            return Math.max(1, minutes) + " min";
        }
        long h = minutes / 60;
        long m = minutes % 60;
        return m == 0 ? h + "h" : h + "h " + m + "m";
    }
}
