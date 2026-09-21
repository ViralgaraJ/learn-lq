package com.viralgaraj.lms.dto;

import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.QuizOption;
import com.viralgaraj.lms.domain.QuizQuestion;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;

import java.util.List;

/** Quiz payloads (keyed by courseSlug + sectionId; mirror src/data/quizzes.ts). */
public final class QuizDtos {

    private QuizDtos() {
    }

    public record OptionResponse(String id, String text, Boolean correct) {
        static OptionResponse from(QuizOption o, boolean includeCorrect) {
            return new OptionResponse(o.getId().toString(), o.getText(), includeCorrect ? o.isCorrect() : null);
        }
    }

    public record QuestionResponse(String id, String text, String type, List<OptionResponse> options) {
        static QuestionResponse from(QuizQuestion q, boolean includeCorrect) {
            List<OptionResponse> options = q.getOptions().stream()
                    .map(o -> OptionResponse.from(o, includeCorrect))
                    .toList();
            return new QuestionResponse(q.getId().toString(), q.getText(), q.getType().name(), options);
        }
    }

    public record QuizResponse(
            String id,
            String courseSlug,
            int sectionId,
            String title,
            int passingScorePct,
            List<QuestionResponse> questions) {

        public static QuizResponse from(Quiz quiz, boolean includeCorrect) {
            List<QuestionResponse> questions = quiz.getQuestions().stream()
                    .map(q -> QuestionResponse.from(q, includeCorrect))
                    .toList();
            return new QuizResponse(
                    quiz.getId().toString(),
                    quiz.getCourse().getSlug(),
                    quiz.getSection().getPosition(),
                    quiz.getTitle(),
                    quiz.getPassingScorePct(),
                    questions);
        }
    }

    /** Admin quiz-management row: quiz metadata plus where it sits and how employees are doing. */
    public record QuizAdminRow(
            String id,
            String title,
            String courseSlug,
            String courseTitle,
            boolean coursePublished,
            int sectionId,
            String lessonTitle,
            int passingScorePct,
            int questions,
            int attempts,
            int employees,
            int passedEmployees,
            int avgScorePct,
            java.time.Instant updatedAt) {
    }

    public record OptionInput(@NotBlank String text, boolean correct) {
    }

    public record QuestionInput(
            @NotBlank String text,
            @NotBlank String type,
            @NotEmpty @Valid List<OptionInput> options) {
    }

    public record QuizInput(
            @NotBlank String courseSlug,
            @Min(1) int sectionId,
            @NotBlank String title,
            @Min(0) @Max(100) int passingScorePct,
            @NotEmpty @Valid List<QuestionInput> questions) {
    }
}
