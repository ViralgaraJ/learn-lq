package com.viralgaraj.lms.service;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeFormatterBuilder;
import java.time.format.ResolverStyle;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reads the dates people actually put in spreadsheets: ISO {@code 2025-09-15},
 * {@code 2025/09/15}, {@code 15-Sep-2025}, {@code Sep 15, 2025}, Excel serial
 * numbers, and numeric day/month dates like {@code 15/09/2025} or {@code 9/15/2025}.
 *
 * <p>Numeric day/month dates are ambiguous ({@code 03/04/2025}). The order is decided
 * for the whole file from the rows that aren't ambiguous (a first part above 12 means
 * day-first, a second part above 12 means month-first); if the file never shows which,
 * or shows both, ambiguous rows are rejected rather than silently guessed.
 */
public final class ImportDates {

    public enum Order { DAY_FIRST, MONTH_FIRST, UNKNOWN, CONFLICTING }

    private static final Pattern NUMERIC = Pattern.compile("^(\\d{1,2})[/.\\-](\\d{1,2})[/.\\-](\\d{2}|\\d{4})$");
    private static final Pattern YEAR_FIRST = Pattern.compile("^(\\d{4})[/.\\-](\\d{1,2})[/.\\-](\\d{1,2})$");
    private static final Pattern EXCEL_SERIAL = Pattern.compile("^\\d{5}(\\.\\d+)?$");
    private static final LocalDate EXCEL_EPOCH = LocalDate.of(1899, 12, 30);

    private static final List<DateTimeFormatter> TEXT_FORMATS = List.of(
            f("d-MMM-uuuu"), f("d MMM uuuu"), f("d MMMM uuuu"), f("MMM d, uuuu"), f("MMMM d, uuuu"),
            f("MMM d uuuu"), f("d-MMM-uu"), f("EEE, d MMM uuuu"));

    private ImportDates() {
    }

    public record Result(LocalDate date, String error) {
        static Result ok(LocalDate d) {
            return new Result(d, null);
        }

        static Result fail(String e) {
            return new Result(null, e);
        }
    }

    /** Decide day-first vs month-first from every raw value in the file. */
    public static Order detectOrder(Collection<String> raws) {
        boolean dayFirst = false;
        boolean monthFirst = false;
        for (String raw : raws) {
            if (raw == null) {
                continue;
            }
            Matcher m = NUMERIC.matcher(raw.trim());
            if (!m.matches()) {
                continue;
            }
            int a = Integer.parseInt(m.group(1));
            int b = Integer.parseInt(m.group(2));
            if (a > 12 && b <= 12) {
                dayFirst = true;
            } else if (b > 12 && a <= 12) {
                monthFirst = true;
            }
        }
        if (dayFirst && monthFirst) {
            return Order.CONFLICTING;
        }
        return dayFirst ? Order.DAY_FIRST : monthFirst ? Order.MONTH_FIRST : Order.UNKNOWN;
    }

    public static Result parse(String raw, Order order) {
        String s = raw.trim();
        try {
            Matcher iso = YEAR_FIRST.matcher(s);
            if (iso.matches()) {
                return ok(LocalDate.of(Integer.parseInt(iso.group(1)), Integer.parseInt(iso.group(2)),
                        Integer.parseInt(iso.group(3))));
            }
            // Spreadsheet date-times: keep the date part.
            if (s.length() > 10 && s.charAt(4) == '-' && (s.charAt(10) == 'T' || s.charAt(10) == ' ')) {
                return parse(s.substring(0, 10), order);
            }
            if (EXCEL_SERIAL.matcher(s).matches()) {
                return ok(EXCEL_EPOCH.plusDays((long) Double.parseDouble(s)));
            }
            Matcher m = NUMERIC.matcher(s);
            if (m.matches()) {
                int a = Integer.parseInt(m.group(1));
                int b = Integer.parseInt(m.group(2));
                int year = Integer.parseInt(m.group(3));
                if (year < 100) {
                    year += 2000;
                }
                boolean dayFirst;
                if (a > 12) {
                    dayFirst = true;
                } else if (b > 12) {
                    dayFirst = false;
                } else if (a == b) {
                    dayFirst = true; // 05/05/2025 reads the same either way
                } else if (order == Order.DAY_FIRST || order == Order.MONTH_FIRST) {
                    dayFirst = order == Order.DAY_FIRST;
                } else {
                    return Result.fail("Ambiguous date \"" + raw.trim()
                            + "\" (day/month or month/day?). Use YYYY-MM-DD, e.g. 2025-09-15");
                }
                return ok(dayFirst ? LocalDate.of(year, b, a) : LocalDate.of(year, a, b));
            }
            for (DateTimeFormatter fmt : TEXT_FORMATS) {
                try {
                    return ok(LocalDate.parse(s, fmt));
                } catch (DateTimeException ignored) {
                    // try the next format
                }
            }
        } catch (DateTimeException | NumberFormatException e) {
            return Result.fail("Invalid date \"" + raw.trim() + "\". Use YYYY-MM-DD, e.g. 2025-09-15");
        }
        return Result.fail("Unrecognised date \"" + raw.trim() + "\". Use YYYY-MM-DD, e.g. 2025-09-15");
    }

    /** A join date must be plausible: not before 1950, and no more than a year ahead. */
    private static Result ok(LocalDate d) {
        if (d.getYear() < 1950 || d.isAfter(LocalDate.now().plusYears(1))) {
            return Result.fail("Join date " + d + " looks wrong. Use YYYY-MM-DD, e.g. 2025-09-15");
        }
        return Result.ok(d);
    }

    private static DateTimeFormatter f(String pattern) {
        return new DateTimeFormatterBuilder().parseCaseInsensitive().appendPattern(pattern)
                .toFormatter(Locale.ENGLISH).withResolverStyle(ResolverStyle.STRICT);
    }
}
