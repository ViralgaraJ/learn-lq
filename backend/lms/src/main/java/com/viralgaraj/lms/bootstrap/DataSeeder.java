package com.viralgaraj.lms.bootstrap;

import com.viralgaraj.lms.domain.*;
import com.viralgaraj.lms.domain.enums.Audience;
import com.viralgaraj.lms.domain.enums.CourseLevel;
import com.viralgaraj.lms.domain.enums.QuizQuestionType;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Seeds demo data (company, departments, presenters, courses, quizzes, employees,
 * progress) when the database is empty. Mirrors the frontend seeds in src/data/*
 * so the API returns meaningful data out of the box. Disable with app.seed.enabled=false.
 */
@Slf4j
@Component
@org.springframework.core.annotation.Order(1)
@ConditionalOnProperty(name = "app.seed.enabled", havingValue = "true", matchIfMissing = true)
@RequiredArgsConstructor
public class DataSeeder implements ApplicationRunner {

    private static final String DEFAULT_PASSWORD = "password";

    private final CompanyRepository companyRepository;
    private final com.viralgaraj.lms.service.DepartmentProvisioner departmentProvisioner;
    private final UserRepository userRepository;
    private final PresenterRepository presenterRepository;
    private final CourseRepository courseRepository;
    private final CompanyCourseRepository companyCourseRepository;
    private final QuizRepository quizRepository;
    private final SectionRepository sectionRepository;
    private final VideoProgressRepository videoProgressRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final BroadcastRepository broadcastRepository;
    private final EmployeeScheduleRepository employeeScheduleRepository;
    private final PasswordEncoder passwordEncoder;

    @Override
    @Transactional
    public void run(org.springframework.boot.ApplicationArguments args) {
        if (companyRepository.count() > 0) {
            return;
        }
        log.info("Seeding demo data…");

        // Global catalog — courses/quizzes/presenters are shared by every company.
        seedPresenters();
        seedCourses();
        seedQuizzes();

        // The Platform tenant owns the single global super-admin.
        Company platform = companyRepository.save(Company.builder()
                .name("Spaize Trans Platform").domain("learniq.local").active(true).build());
        Department platformOps = departmentProvisioner.addByName(platform, "People Operations");
        userRepository.save(User.builder()
                .company(platform).email("admin@company.com").fullName("Admin Coordinator")
                .role(Role.ADMIN).status(UserStatus.ACTIVE).emailSuppressed(true).passwordHash(passwordEncoder.encode(DEFAULT_PASSWORD))
                .department(platformOps).joinedAt(LocalDate.of(2025, 1, 10))
                .build());

        // Tenant companies, each with its own HR + employees + broadcasts.
        List<User> employees = seedCompanies();
        seedProgress(employees);
        seedGlobalBroadcast();

        log.info("Seeding complete: {} companies, {} courses, {} users",
                companyRepository.count(), courseRepository.count(), userRepository.count());
    }

    private void seedPresenters() {
        record P(String slug, String name, String title, String bio, String linkedin) {
        }
        List<P> presenters = List.of(
                new P("nayomal-balasuriya", "Dr. Nayomal Balasuriya", "Self-Awareness & Foundation Coach",
                        "Helps executives build ownership, emotional intelligence, and the discipline great careers stand on.", "nayomal-balasuriya"),
                new P("bathiya-arthnayake", "Bathiya Arthnayake", "Productivity & Habits Mentor",
                        "Teaches busy executives how to redesign their week around what matters most.", "bathiya-arthnayake"),
                new P("ramidu-randeni", "Ramidu Randeni", "Co-Mentor — Productivity & Habits",
                        "Brings deep operational experience to translating big habits into repeatable rituals.", "ramidu-randeni"),
                new P("wasana-maithree", "Dr. Wasana Maithree", "Communication & Interpersonal Skills Lead",
                        "Blends behavioural science with everyday workplace situations to build clear, empathetic communication.", "wasana-maithree"),
                new P("suranga-thennakoon", "Suranga Thennakoon", "Leadership & Management Faculty",
                        "Teaches the leadership transition from individual contributor to trusted, decisive leader.", "suranga-thennakoon"),
                new P("yasas-hewage", "Yasas Hewage", "Career Growth & Professional Excellence",
                        "Works with high performers to plan the next decade of their careers.", "yasas-hewage"),
                new P("hiran-amarasekara", "Professor Hiran Amarasekara", "AI for Business — Faculty",
                        "Translates the AI revolution into something every executive can use.", "hiran-amarasekara"),
                new P("prasanna-pathmanadan", "Prasanna Pathmanadan", "Personal Grooming & Etiquette",
                        "Teaches executive presence — grooming, etiquette, and the details that change how a room reads you.", "prasanna-pathmanadan"),
                new P("abdus-salam", "Abdus Salam", "Guest Speaker",
                        "Joins selected sessions sharing first-hand stories from the field.", "abdus-salam"));

        for (P p : presenters) {
            Presenter presenter = Presenter.builder()
                    .slug(p.slug()).name(p.name()).title(p.title()).bio(p.bio())
                    .build();
            presenter.addSocial(PresenterSocial.builder()
                    .kind("linkedin")
                    .label("linkedin.com/in/" + p.linkedin())
                    .href("https://www.linkedin.com/")
                    .position(0)
                    .build());
            presenterRepository.save(presenter);
        }
    }

    private void seedCourses() {
        record C(String slug, int phase, String title, String subtitle, String duration,
                 CourseLevel level, List<String> presenters, List<String> sections, LocalDate start) {
        }
        List<C> courses = List.of(
                new C("self-awareness-foundation", 1, "Self Awareness & Foundation",
                        "Take ownership of your career and life. Build the mindset, discipline, and integrity every great leader stands on.",
                        "3h 20m", CourseLevel.Foundational, List.of("nayomal-balasuriya"),
                        List.of("Taking Ownership of Your Career & Life", "Growth Mindset vs Fixed Mindset (Executive Perspective)",
                                "Understanding Your Strengths & Weaknesses", "Emotional Intelligence at Work",
                                "Self-Discipline & Personal Accountability", "Managing Stress & Mental Resilience",
                                "Building Confidence Without Ego", "Values, Ethics & Professional Integrity"),
                        LocalDate.of(2026, 3, 1)),
                new C("personal-productivity-habits", 2, "Personal Productivity & Habits",
                        "Redesign how you spend your week. Replace busy with focused, and willpower with systems you can keep.",
                        "3h 40m", CourseLevel.Intermediate, List.of("bathiya-arthnayake", "ramidu-randeni"),
                        List.of("Time Management for Busy Executives", "Priority Management vs Task Management",
                                "Goal Setting That Actually Works", "Building High-Performance Daily Habits",
                                "Focus, Deep Work & Eliminating Distractions", "Overcoming Procrastination",
                                "Energy Management (Not Just Time)", "Work–Life Balance in the Sri Lankan Context"),
                        LocalDate.of(2026, 4, 19)),
                new C("communication-interpersonal", 3, "Communication & Interpersonal Skills",
                        "Communicate with clarity, empathy, and presence — even in the conversations you would rather avoid.",
                        "3h 30m", CourseLevel.Intermediate, List.of("wasana-maithree"),
                        List.of("Professional Communication Skills", "Active Listening & Empathy",
                                "Assertiveness Without Aggression", "Handling Difficult Conversations",
                                "Giving & Receiving Feedback Effectively", "Business Etiquette & Executive Presence",
                                "Managing Conflict at Work", "Influencing Without Authority"),
                        LocalDate.of(2026, 5, 10)),
                new C("leadership-management", 4, "Leadership & Management Skills",
                        "Make the jump from individual contributor to trusted, decisive, ethical leader of teams.",
                        "4h 30m", CourseLevel.Advanced, List.of("suranga-thennakoon"),
                        List.of("Transitioning from Staff to Leader", "Leadership Styles & When to Use Them",
                                "Building Trust as a Leader", "Decision-Making Under Pressure",
                                "Delegation Skills (Common Executive Mistakes)", "Motivating & Engaging Teams",
                                "Coaching & Mentoring Team Members", "Managing Poor Performance",
                                "Leading Through Change", "Ethical Leadership & Responsibility"),
                        LocalDate.of(2026, 5, 17)),
                new C("career-growth-excellence", 5, "Career Growth & Professional Excellence",
                        "Plan the next decade of your career — personal brand, networking, presence, and political fluency.",
                        "3h 30m", CourseLevel.Advanced, List.of("yasas-hewage"),
                        List.of("Career Planning & Personal Vision", "Building a Professional Personal Brand",
                                "Workplace Politics — How to Navigate Ethically", "Networking for Career Growth",
                                "Presentation Skills for Executives", "Continuous Learning & Upskilling",
                                "Managing Career Growth", "Preparing for Senior Leadership Roles"),
                        LocalDate.of(2026, 5, 31)),
                new C("financial-life-future", 6, "Financial, Life & Future Readiness",
                        "Build the financial foundation, health habits, and resilience that carry a career through good times and crises.",
                        "2h 50m", CourseLevel.Intermediate, List.of(),
                        List.of("Personal Financial Discipline for Professionals", "Money Mindset & Long-Term Security",
                                "Health, Wellness & Sustainable Performance", "Managing Family, Career & Social Expectations",
                                "Crisis Handling in Personal & Professional Life", "Building Resilience for Uncertain Times"),
                        LocalDate.of(2026, 6, 14)),
                new C("ai-business-grooming", 7, "AI for Business & Personal Grooming",
                        "Two tracks for the modern executive: how AI changes day-to-day work, and the etiquette that changes how the room reads you.",
                        "2h 40m", CourseLevel.Advanced, List.of("hiran-amarasekara", "prasanna-pathmanadan", "abdus-salam"),
                        List.of("AI for Business — Practical Overview", "AI Tools Every Executive Should Know",
                                "Decision-Making with AI in the Loop", "Personal Grooming for Executives",
                                "Business Etiquette in High-Stakes Rooms", "Guest Session with Abdus Salam"),
                        LocalDate.of(2026, 6, 28)));

        for (C c : courses) {
            Course course = Course.builder()
                    .slug(c.slug()).phase(c.phase()).title(c.title()).subtitle(c.subtitle())
                    .totalDuration(c.duration()).level(c.level())
                    .defaultStartDate(courseStartForPhase(c.phase())).videosPerRelease(2).releaseIntervalDays(7)
                    .build();
            for (String slug : c.presenters()) {
                presenterRepository.findBySlug(slug).ifPresent(course.getPresenters()::add);
            }
            int idx = 0;
            for (String title : c.sections()) {
                course.addSection(Section.builder()
                        .position(idx + 1)
                        .title(title)
                        .durationLabel((10 + ((idx * 3) % 12)) + " min")
                        .build());
                idx++;
            }
            courseRepository.save(course);
        }
    }

    /**
     * Drip start per phase, anchored to "now" so the catalog is always mid-flight:
     * phases 1-4 are in progress (started 4/3/2/1 weeks ago), phases 5-7 are
     * upcoming. Keeps the analytics dashboard meaningful regardless of run date.
     */
    /**
     * Drip start per phase, anchored to "now" so the whole catalog is mid-flight:
     * every course has already started (most-recent ~1 week ago), staggered so the
     * earlier phases are more mature. Combined with the per-employee completion
     * profiles this yields a realistic on-pace / at-risk spread in analytics.
     */
    private static LocalDate courseStartForPhase(int phase) {
        // phases 1-3 have some past-due windows (so falling behind reads as at-risk);
        // phases 4-7 only just started, so their first deadlines are still ahead.
        int[] offsetDays = {-24, -17, -10, -6, -4, -2, 0}; // phase 1..7
        int idx = Math.min(Math.max(phase - 1, 0), offsetDays.length - 1);
        return LocalDate.now().plusDays(offsetDays[idx]);
    }

    private void seedQuizzes() {
        Course saf = courseRepository.findBySlug("self-awareness-foundation").orElseThrow();

        // Sample quiz right after the very first video (section position 1). Once
        // this exists, playing lesson 2 requires passing it — so seedAttempts()
        // records a passing attempt for anyone who's completed lesson 1.
        Section safIntro = sectionRepository.findByCourseAndPosition(saf, 1).orElseThrow();
        Quiz quizIntro = Quiz.builder().course(saf).section(safIntro)
                .title("Self-Awareness Kickoff").passingScorePct(60).build();
        quizIntro.addQuestion(question(1, "What is self-awareness primarily about?", QuizQuestionType.single,
                List.of(opt("Understanding your own emotions, strengths, and blind spots", true),
                        opt("Knowing more facts than your colleagues", false),
                        opt("Always agreeing with feedback", false))));
        quizIntro.addQuestion(question(2, "Regularly reflecting on your reactions builds self-awareness.", QuizQuestionType.truefalse,
                List.of(opt("True", true), opt("False", false))));
        quizIntro.addQuestion(question(3, "Which habits strengthen self-awareness? (Select all that apply)", QuizQuestionType.multi,
                List.of(opt("Asking for honest feedback", true),
                        opt("Journaling and reflection", true),
                        opt("Ignoring your mistakes", false))));
        quizRepository.save(quizIntro);

        Section safSection = sectionRepository.findByCourseAndPosition(saf, 2).orElseThrow();
        Quiz quizSaf = Quiz.builder().course(saf).section(safSection)
                .title("Growth Mindset Check").passingScorePct(67).build();
        quizSaf.addQuestion(question(1, "Which statement best reflects a growth mindset?", QuizQuestionType.single,
                List.of(opt("Abilities can be developed through effort and learning", true),
                        opt("Talent is fixed at birth", false),
                        opt("Feedback is a personal attack", false))));
        quizSaf.addQuestion(question(2, "A fixed mindset treats failure as a useful learning opportunity.", QuizQuestionType.truefalse,
                List.of(opt("True", false), opt("False", true))));
        quizSaf.addQuestion(question(3, "Which of these are signs of a growth mindset? (Select all that apply)", QuizQuestionType.multi,
                List.of(opt("Embracing challenges", true),
                        opt("Persisting through setbacks", true),
                        opt("Avoiding all feedback", false))));
        quizRepository.save(quizSaf);

        Course lead = courseRepository.findBySlug("leadership-management").orElseThrow();
        Section leadSection = sectionRepository.findByCourseAndPosition(lead, 1).orElseThrow();
        Quiz quizLead = Quiz.builder().course(lead).section(leadSection)
                .title("From Staff to Leader").passingScorePct(50).build();
        quizLead.addQuestion(question(1, "A newly promoted leader's first priority should be:", QuizQuestionType.single,
                List.of(opt("Building trust with the team", true),
                        opt("Doing all the important work themselves", false),
                        opt("Avoiding difficult decisions", false))));
        quizLead.addQuestion(question(2, "Delegation means abandoning responsibility for the outcome.", QuizQuestionType.truefalse,
                List.of(opt("True", false), opt("False", true))));
        quizRepository.save(quizLead);

        // Intro quiz on lesson 1 of the remaining courses, so every course has a
        // checkpoint and the quiz-analytics chart has meaningful spread.
        seedIntroQuiz("personal-productivity-habits", "Productivity Foundations", 60,
                "The best way to protect deep work is to:",
                List.of(opt("Block focused time and remove distractions", true),
                        opt("Reply to every message instantly", false),
                        opt("Multitask across many things at once", false)),
                "Systems beat willpower for building lasting habits.", true);
        seedIntroQuiz("communication-interpersonal", "Communication Basics", 60,
                "Active listening mainly means:",
                List.of(opt("Fully understanding before responding", true),
                        opt("Waiting for your turn to talk", false),
                        opt("Winning the argument", false)),
                "Empathy improves difficult conversations.", true);
        seedIntroQuiz("career-growth-excellence", "Career Ownership", 60,
                "A strong professional brand is built on:",
                List.of(opt("Consistent, visible, reliable value", true),
                        opt("Self-promotion without substance", false),
                        opt("Never asking for feedback", false)),
                "Networking should only start when you need a job.", false);
        seedIntroQuiz("financial-life-future", "Financial Discipline", 60,
                "The foundation of personal financial security is:",
                List.of(opt("Spending less than you earn and saving consistently", true),
                        opt("Timing risky investments", false),
                        opt("Relying on a single income forever", false)),
                "Building resilience helps you handle uncertain times.", true);
        seedIntroQuiz("ai-business-grooming", "AI at Work", 60,
                "For executives, AI is best treated as:",
                List.of(opt("A tool that augments judgement, with a human in the loop", true),
                        opt("A replacement for all decision-making", false),
                        opt("Something to ignore", false)),
                "Executive presence is only about how you dress.", false);
    }

    /** Builds a small 2-question intro quiz on a course's given lesson. */
    private void seedIntroQuiz(String courseSlug, String title, int passPct,
                               String single, List<QuizOption> singleOpts, String trueFalse, boolean answerTrue) {
        Course course = courseRepository.findBySlug(courseSlug).orElseThrow();
        Section section = sectionRepository.findByCourseAndPosition(course, 1).orElseThrow();
        Quiz quiz = Quiz.builder().course(course).section(section).title(title).passingScorePct(passPct).build();
        quiz.addQuestion(question(1, single, QuizQuestionType.single, singleOpts));
        quiz.addQuestion(question(2, trueFalse, QuizQuestionType.truefalse,
                List.of(opt("True", answerTrue), opt("False", !answerTrue))));
        quizRepository.save(quiz);
    }

    private QuizQuestion question(int position, String text, QuizQuestionType type, List<QuizOption> options) {
        QuizQuestion q = QuizQuestion.builder().position(position).text(text).type(type).build();
        int pos = 1;
        for (QuizOption o : options) {
            o.setPosition(pos++);
            q.addOption(o);
        }
        return q;
    }

    private QuizOption opt(String text, boolean correct) {
        return QuizOption.builder().text(text).correct(correct).build();
    }

    /**
     * Seeds the tenant companies, each with its own HR + employees + broadcasts.
     * Returns every employee (across all companies) so progress can be seeded.
     */
    private List<User> seedCompanies() {
        String hash = passwordEncoder.encode(DEFAULT_PASSWORD);

        record E(String name, String email, String dept, LocalDate joined, Map<String, Integer> completed) {
        }
        record Co(String name, String domain, String hrName, String hrEmail, List<E> employees) {
        }
        // Completion profile per employee across the 7 courses (saf, pph, ci, lm, cg, fl, ai).
        List<Co> companies = List.of(
                new Co("Acme Corp", "acme.com", "Nadeesha Perera", "hr@acme.com", List.of(
                        new E("Sarah Johnson", "sarah.johnson@acme.com", "Engineering", LocalDate.of(2025, 8, 12),
                                completed(8, 8, 6, 6, 4, 3, 1)),
                        new E("Ravindu Jayasinghe", "ravindu.jayasinghe@acme.com", "Engineering", LocalDate.of(2025, 12, 12),
                                completed(8, 8, 8, 8, 5, 4, 2)),
                        new E("Priya Karunarathna", "priya.karunarathna@acme.com", "Finance", LocalDate.of(2025, 7, 15),
                                completed(8, 7, 6, 5, 3, 2, 1)),
                        new E("Mike Perera", "mike.perera@acme.com", "Operations", LocalDate.of(2025, 9, 1),
                                completed(7, 6, 5, 4, 3, 2, 0)))),
                new Co("Globex", "globex.com", "Tharindu Silva", "hr@globex.com", List.of(
                        new E("Dilani Senanayake", "dilani.senanayake@globex.com", "HR", LocalDate.of(2025, 10, 8),
                                completed(6, 6, 4, 4, 2, 2, 0)),
                        new E("Nimal Bandara", "nimal.bandara@globex.com", "Operations", LocalDate.of(2025, 11, 20),
                                completed(7, 6, 5, 4, 2, 2, 0)),
                        new E("Lisa Fernando", "lisa.fernando@globex.com", "Engineering", LocalDate.of(2025, 11, 3),
                                completed(8, 3, 2, 1, 0, 0, 0)))),
                new Co("Initech", "initech.com", "Amara Gunawardena", "hr@initech.com", List.of(
                        new E("James Silva", "james.silva@initech.com", "Marketing", LocalDate.of(2025, 10, 21),
                                completed(5, 3, 2, 1, 0, 0, 0)),
                        new E("Saman Wickrama", "saman.wickrama@initech.com", "Sales", LocalDate.of(2026, 1, 5),
                                completed(4, 2, 1, 0, 0, 0, 0)),
                        new E("Kasun Wijesinghe", "kasun.wijesinghe@initech.com", "Sales", LocalDate.of(2026, 2, 18),
                                completed(3, 1, 0, 0, 0, 0, 0)))));

        List<User> employees = new ArrayList<>();
        int scheduleIdx = 0;
        for (Co co : companies) {
            Company company = companyRepository.save(Company.builder()
                    .name(co.name()).domain(co.domain()).active(true).build());
            // Demo companies get the whole catalogue, so HR and employees have courses to see.
            courseRepository.findAllByOrderByPhaseAsc().forEach(course -> companyCourseRepository.save(
                    CompanyCourse.builder().company(company).course(course).build()));

            Map<String, Department> departments = new LinkedHashMap<>();
            Department peopleOps = departmentProvisioner.addByName(company, "People Operations");
            departments.put("People Operations", peopleOps);

            // Each company gets its own HR.
            userRepository.save(User.builder()
                    .company(company).email(co.hrEmail()).fullName(co.hrName())
                    .role(Role.HR).status(UserStatus.ACTIVE).emailSuppressed(true).passwordHash(hash)
                    .department(peopleOps).joinedAt(LocalDate.of(2025, 2, 1))
                    .build());

            for (E e : co.employees()) {
                // Standard names (Engineering, Finance…) link to the department catalogue.
                Department dept = departments.computeIfAbsent(e.dept(), n -> departmentProvisioner.addByName(company, n));
                User user = userRepository.save(User.builder()
                        .company(company).email(e.email()).fullName(e.name())
                        .role(Role.EMPLOYEE).status(UserStatus.ACTIVE).emailSuppressed(true).passwordHash(hash)
                        .department(dept).joinedAt(e.joined())
                        .build());
                employees.add(user);
                EMPLOYEE_COMPLETION.put(user.getId().toString(), e.completed());
                // Per-employee program start drives the video-unlock drip. Spread
                // 45–49 days back (always >= 45 so no completed lesson gets orphaned)
                // so current-lesson deadlines land across the window — yielding a
                // realistic mix of overdue and about-to-overdue alerts.
                employeeScheduleRepository.save(EmployeeSchedule.builder()
                        .user(user)
                        .programStartDate(LocalDate.now().minusDays(45 + (scheduleIdx++ % 5)))
                        .build());
            }

            seedBroadcastsFor(company);
        }
        return employees;
    }

    private static final Map<String, Map<String, Integer>> EMPLOYEE_COMPLETION = new LinkedHashMap<>();

    private Map<String, Integer> completed(int saf, int pph, int ci, int lm, int cg, int fl, int ai) {
        Map<String, Integer> m = new LinkedHashMap<>();
        m.put("self-awareness-foundation", saf);
        m.put("personal-productivity-habits", pph);
        m.put("communication-interpersonal", ci);
        m.put("leadership-management", lm);
        m.put("career-growth-excellence", cg);
        m.put("financial-life-future", fl);
        m.put("ai-business-grooming", ai);
        return m;
    }

    private void seedProgress(List<User> employees) {
        int dayOffset = 0;
        for (User employee : employees) {
            Map<String, Integer> completion = EMPLOYEE_COMPLETION.getOrDefault(employee.getId().toString(), Map.of());
            for (Map.Entry<String, Integer> entry : completion.entrySet()) {
                Course course = courseRepository.findBySlug(entry.getKey()).orElse(null);
                if (course == null) {
                    continue;
                }
                List<Section> sections = sectionRepository.findByCourseOrderByPositionAsc(course);
                int count = Math.min(entry.getValue(), sections.size());
                for (int i = 0; i < count; i++) {
                    Section section = sections.get(i);
                    Instant completedAt = Instant.now().minus((dayOffset++ % 56), ChronoUnit.DAYS);
                    videoProgressRepository.save(VideoProgress.builder()
                            .user(employee).section(section)
                            .status(com.viralgaraj.lms.domain.enums.ContentStatus.COMPLETED)
                            .watchPercentage(java.math.BigDecimal.valueOf(100))
                            .completedAt(completedAt)
                            .build());
                }
            }
            seedAttempts(employee, completion);
        }
    }

    /**
     * Records quiz attempts for every quiz whose lesson the employee has finished.
     * Everyone eventually passes (so lesson gating stays consistent), but a
     * deterministic ~1-in-3 slice needed a second try — giving the analytics
     * charts realistic first-time pass rates (<100%) and avg-attempts (>1).
     */
    private void seedAttempts(User employee, Map<String, Integer> completion) {
        for (Quiz quiz : quizRepository.findAll()) {
            String slug = quiz.getCourse().getSlug();
            int sectionPos = quiz.getSection().getPosition();
            if (completion.getOrDefault(slug, 0) < sectionPos) {
                continue; // employee hasn't reached this lesson yet
            }
            boolean retried = Math.floorMod(employee.getId().hashCode() * 31 + quiz.getId().hashCode(), 3) == 0;
            int attemptNo = 1;
            if (retried) {
                quizAttemptRepository.save(QuizAttempt.builder()
                        .user(employee).quiz(quiz).attemptNumber(attemptNo++)
                        .scorePct(java.math.BigDecimal.valueOf(40)).passed(false)
                        .completedAt(Instant.now().minus(5, ChronoUnit.DAYS))
                        .build());
            }
            quizAttemptRepository.save(QuizAttempt.builder()
                    .user(employee).quiz(quiz).attemptNumber(attemptNo)
                    .scorePct(java.math.BigDecimal.valueOf(retried ? 80 : 100)).passed(true)
                    .completedAt(Instant.now().minus(3, ChronoUnit.DAYS))
                    .build());
        }
    }

    /** Company-scoped broadcasts (visible only to that tenant). */
    private void seedBroadcastsFor(Company company) {
        record B(String title, String message, Audience audience, String sentAt) {
        }
        List<B> broadcasts = List.of(
                new B("Q3 leadership cohort kicks off Monday",
                        "The Leadership & Management track opens for all managers next week. Please complete the first two lessons before the live session.",
                        Audience.employees, "2026-06-18T09:00:00.000Z"),
                new B("Reminder: finish onboarding by month-end",
                        "Anyone still in the Self-Awareness Foundation series should aim to wrap up by June 30 to stay on schedule.",
                        Audience.employees, "2026-06-15T14:30:00.000Z"),
                new B("HR: new at-risk escalation workflow",
                        "At-risk employees now surface in your Notifications feed. Please follow up within 48 hours of an alert.",
                        Audience.hr, "2026-06-10T11:15:00.000Z"));

        for (B b : broadcasts) {
            broadcastRepository.save(Broadcast.builder()
                    .company(company)
                    .title(b.title())
                    .message(b.message())
                    .audience(b.audience())
                    .sentAt(Instant.parse(b.sentAt()))
                    .build());
        }
    }

    /** A platform-wide broadcast (null company) shown to every tenant. */
    private void seedGlobalBroadcast() {
        broadcastRepository.save(Broadcast.builder()
                .company(null)
                .title("Welcome to Spaize Trans")
                .message("New series are added to the shared catalog regularly. Check your dashboard for the latest.")
                .audience(Audience.all)
                .sentAt(Instant.parse("2026-06-01T08:00:00.000Z"))
                .build());
    }
}
