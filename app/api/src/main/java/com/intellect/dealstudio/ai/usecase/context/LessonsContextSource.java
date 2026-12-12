package com.intellect.dealstudio.ai.usecase.context;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * LESSONS: lessons already recorded (DS_ENG_LESSON) for the same account or against the same competitor.
 * Added for A13 (branch feat/ai-usecases-delivery, 12-Dec-2026).
 *
 * Spec v0.2 DE-10 AI-52 "detect exact duplicates, semantic duplicates": A13 must not propose a lesson that is
 * already recorded, so the existing lessons are context. Provenance DS_ENG_LESSON:LESSON_NO.
 */
@Component
public class LessonsContextSource implements ContextSource {

    private final DeliveryContextDao dao;
    private final SpineDao spine;

    public LessonsContextSource(DeliveryContextDao dao, SpineDao spine) {
        this.dao = dao;
        this.spine = spine;
    }

    @Override
    public String code() {
        return "LESSONS";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.oppRef() == null) return List.of();
        String account = spine.opportunitySummary(scope.oppRef()).map(o -> (String) o.get("accountName")).orElse(null);
        String competitor = dao.pursuitOutcome(scope.oppRef()).map(o -> (String) o.get("competitor")).orElse(null);
        if (account == null && competitor == null) return List.of();
        List<ContextItem> out = new ArrayList<>();
        int n = 0;
        for (Map<String, Object> l : dao.lessons(account, competitor)) {
            Map<String, Object> d = new LinkedHashMap<>(l);
            d.remove("lessonNo");
            n++;
            out.add(new ContextItem(code() + "#" + n, code(), "DS_ENG_LESSON", String.valueOf(l.get("lessonNo")),
                    "Lesson " + l.get("lessonId"), d));
        }
        return out;
    }
}
