package com.viralgaraj.lms;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.service.CompanyCatalogService;

import java.util.Comparator;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

/**
 * Stubs a mocked {@link CompanyCatalogService} to behave exactly like "no
 * company overrides exist" — i.e. today's pre-curriculum-override behavior
 * (raw course order, no lessons hidden). Tests of curriculum overrides
 * themselves live in CompanyCatalogServiceTest; everything else just needs
 * this identity behavior so existing assertions keep meaning what they meant.
 */
public final class CatalogStubs {

    private CatalogStubs() {
    }

    public static void identity(CompanyCatalogService mock) {
        lenient().when(mock.effectiveSections(any(), any())).thenAnswer(inv -> {
            Course course = inv.getArgument(0);
            return course.getSections().stream().sorted(Comparator.comparingInt(Section::getPosition)).toList();
        });
        lenient().when(mock.effectiveIndex(any(), any(), any())).thenAnswer(inv -> {
            Section section = inv.getArgument(1);
            return section.getPosition() - 1;
        });
        lenient().when(mock.previousEffective(any(), any(), any())).thenAnswer(inv -> {
            Course course = inv.getArgument(0);
            Section section = inv.getArgument(1);
            return course.getSections().stream()
                    .filter(s -> s.getPosition() == section.getPosition() - 1)
                    .findFirst().orElse(null);
        });
        lenient().when(mock.nextEffective(any(), any(), any())).thenAnswer(inv -> {
            Course course = inv.getArgument(0);
            Section section = inv.getArgument(1);
            return course.getSections().stream()
                    .filter(s -> s.getPosition() == section.getPosition() + 1)
                    .findFirst().orElse(null);
        });
    }
}
