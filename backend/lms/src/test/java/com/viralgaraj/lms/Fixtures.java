package com.viralgaraj.lms;

import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.QuizAttempt;
import com.viralgaraj.lms.domain.QuizOption;
import com.viralgaraj.lms.domain.QuizQuestion;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.VideoProgress;
import com.viralgaraj.lms.domain.enums.ContentStatus;
import com.viralgaraj.lms.domain.enums.CourseLevel;
import com.viralgaraj.lms.domain.enums.QuizQuestionType;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Concise domain builders for unit tests (JPA ids assigned manually). */
public final class Fixtures {

    private Fixtures() {
    }

    public static Company company(String name) {
        return Company.builder().id(UUID.randomUUID()).name(name).domain(name.toLowerCase() + ".com")
                .active(true).createdAt(Instant.now()).build();
    }

    public static Department department(Company company, String name) {
        return Department.builder().id(UUID.randomUUID()).company(company).name(name).build();
    }

    public static User user(Company company, Role role, String fullName) {
        return User.builder().id(UUID.randomUUID()).company(company).role(role)
                .fullName(fullName).email(fullName.toLowerCase().replace(' ', '.') + "@x.com")
                .status(UserStatus.ACTIVE).joinedAt(LocalDate.of(2025, 1, 1)).build();
    }

    public static User employee(Company company, String fullName) {
        return user(company, Role.EMPLOYEE, fullName);
    }

    /** A course with {@code sectionCount} sections at 2 videos / 7-day release. */
    public static Course course(String slug, int phase, LocalDate start, int sectionCount) {
        Course course = Course.builder().id(UUID.randomUUID()).slug(slug).phase(phase)
                .title(slug + " title").level(CourseLevel.Foundational)
                .defaultStartDate(start).videosPerRelease(2).releaseIntervalDays(7).build();
        for (int i = 1; i <= sectionCount; i++) {
            course.addSection(Section.builder().id(UUID.randomUUID()).position(i)
                    .title("Lesson " + i).build());
        }
        return course;
    }

    public static VideoProgress completedVideo(User user, Section section, Instant when) {
        return VideoProgress.builder().id(UUID.randomUUID()).user(user).section(section)
                .status(ContentStatus.COMPLETED).watchPercentage(BigDecimal.valueOf(100))
                .completedAt(when).build();
    }

    public static EmployeeSchedule schedule(User user, LocalDate programStart) {
        return EmployeeSchedule.builder().userId(user.getId()).user(user)
                .programStartDate(programStart).build();
    }

    /** Single-question quiz on a section (question with the given options). */
    public static Quiz quiz(Course course, Section section, String title, int passPct,
                            QuizQuestionType type, List<QuizOption> options) {
        Quiz quiz = Quiz.builder().id(UUID.randomUUID()).course(course).section(section)
                .title(title).passingScorePct(passPct).build();
        QuizQuestion q = QuizQuestion.builder().id(UUID.randomUUID()).position(1)
                .text("Q?").type(type).build();
        options.forEach(q::addOption);
        quiz.addQuestion(q);
        return quiz;
    }

    public static QuizOption option(String text, boolean correct) {
        return QuizOption.builder().id(UUID.randomUUID()).position(1).text(text).correct(correct).build();
    }

    public static QuizAttempt attempt(User user, Quiz quiz, int attemptNumber, double scorePct, boolean passed) {
        return QuizAttempt.builder().id(UUID.randomUUID()).user(user).quiz(quiz)
                .attemptNumber(attemptNumber).scorePct(BigDecimal.valueOf(scorePct)).passed(passed)
                .completedAt(Instant.now()).build();
    }
}
