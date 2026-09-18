package com.viralgaraj.lms.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/** Progress payloads (mirror CourseUserProgress in src/data/quizzes.ts). */
public final class ProgressDtos {

    private ProgressDtos() {
    }

    public record AttemptRecordResponse(String quizId, BigDecimal scorePct, boolean passed, Instant at) {
    }

    public record CourseUserProgressResponse(
            String userId,
            String courseSlug,
            Map<Integer, Boolean> videoCompleted,
            Map<String, Boolean> quizPassed,
            Map<String, List<AttemptRecordResponse>> attempts) {
    }

    public record MarkVideoRequest(@NotNull Integer sectionId) {
    }

    public record SubmitAttemptRequest(
            @NotBlank String quizId,
            BigDecimal scorePct,
            Boolean passed,
            /* questionId -> selected optionId(s); used for server-side re-grade. */
            Map<String, List<String>> answers) {
    }
}
