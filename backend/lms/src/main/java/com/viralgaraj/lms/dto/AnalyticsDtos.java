package com.viralgaraj.lms.dto;

/** HR analytics payloads (mirror src/data/analytics.ts). */
public final class AnalyticsDtos {

    private AnalyticsDtos() {
    }

    /**
     * {@code totalEmployees} is the headcount (every employee except pending access
     * requests). On pace / at risk / completed all / overdue count active accounts only;
     * invited and deactivated employees are in {@code notActive}, so the four add up to the total.
     */
    public record OrgKpi(
            int totalEmployees,
            int avgProgress,
            int onPace,
            int atRisk,
            int completedAll,
            int overdueSections,
            int notActive) {
    }

    /** Admin benchmarking row: one company's headline numbers. */
    public record CompanyRow(
            String id,
            String name,
            boolean active,
            int employees,
            int avgProgress,
            int onPace,
            int atRisk,
            int completedAll,
            int overdueSections) {
    }

    /**
     * {@code open}: active employees for whom the series has opened (not still waiting on the
     * series before it or on their start date). A series open to nobody can't be "behind" (H2).
     */
    public record CourseAvgRow(String slug, String title, String shortLabel, int avg, int open) {
    }

    public record FunnelRow(String slug, String title, String shortLabel, int completed, int inProgress, int notStarted) {
    }

    public record StatusSlice(String key, String name, int value) {
    }

    public record DeptRow(String department, int avg, int atRisk, int headcount) {
    }

    public record BucketRow(String bucket, int count) {
    }

    public record OverdueRow(String slug, String title, String shortLabel, int overdue) {
    }

    public record VelocityPoint(String week, int lessons) {
    }

    public record QuizStatRow(String quiz, int passRate, double avgAttempts) {
    }

    public record AtRiskRow(String id, String name, String department, int overdue, int percent) {
    }

    /** One company + department combination that has employees (analytics filter options). */
    public record FilterOption(String companyId, String companyName, String department) {
    }

    /** One lesson across the team: finished, overdue and not yet released, out of {@code total}. */
    public record LessonTeamRow(int position, String title, int done, int overdue, int notReleased, int total) {
    }

    /** A course's team totals and per-lesson status, everyone measured on their own schedule. */
    public record CourseTeamRow(String slug, String title, int phase, int enrolled, int completed, int inProgress,
                                int notStarted, int atRisk, int averagePercent,
                                java.util.List<LessonTeamRow> lessons) {
    }

    /** One person's standing in one course. */
    public record TeamMemberRow(String id, String name, String department, int percent, String pace) {
    }

    /** A course's team view: totals, lessons, and the people furthest behind first. */
    public record CourseTeamDetail(CourseTeamRow course, java.util.List<TeamMemberRow> team, int teamTotal) {
    }

    /** Every dashboard figure for one scope, from one progress calculation. */
    public record AnalyticsBundle(
            OrgKpi org,
            java.util.List<CourseAvgRow> byCourse,
            java.util.List<FunnelRow> funnel,
            java.util.List<StatusSlice> status,
            java.util.List<DeptRow> byDepartment,
            java.util.List<BucketRow> distribution,
            java.util.List<OverdueRow> overdue,
            java.util.List<VelocityPoint> velocity,
            java.util.List<QuizStatRow> quizStats,
            java.util.List<AtRiskRow> atRisk) {
    }
}
