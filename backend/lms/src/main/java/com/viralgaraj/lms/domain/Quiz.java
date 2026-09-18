package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "quizzes")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Quiz extends Auditable {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "course_id", nullable = false)
    private Course course;

    /** The lesson this quiz appears after. */
    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "section_id", nullable = false, unique = true)
    private Section section;

    @Column(nullable = false)
    private String title;

    @Column(name = "passing_score_pct", nullable = false)
    private int passingScorePct;

    @Column(nullable = false)
    @Builder.Default
    private boolean randomize = false;

    /** 0 = unlimited retries. */
    @Column(name = "max_attempts", nullable = false)
    @Builder.Default
    private int maxAttempts = 0;

    @OneToMany(mappedBy = "quiz", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position ASC")
    @Builder.Default
    private List<QuizQuestion> questions = new ArrayList<>();

    public void addQuestion(QuizQuestion question) {
        question.setQuiz(this);
        this.questions.add(question);
    }
}
