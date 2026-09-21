package com.viralgaraj.lms.dto;

/** HR analytics payloads (mirror src/data/analytics.ts). */
public final class AnalyticsDtos {

    private AnalyticsDtos() {
    }

    public record OrgKpi(
            int totalEmployees,
            int avgProgress,
            int onPace,
            int atRisk,
            int completedAll,
            int overdueSections) {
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

    public record CourseAvgRow(String slug, String title, String shortLabel, int avg) {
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
}
