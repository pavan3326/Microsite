package com.intellect.dealstudio.ai.usecase.context;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;

/**
 * ROOM_QUESTIONS: explicit buyer questions asked in the opportunity's Deal Rooms (DS_ROOM_QUESTION).
 * Added for A12 (branch feat/ai-usecases-delivery, 12-Dec-2026).
 *
 * Spec v0.2 AI-44 input "question_refs:id[]" ("engagement, explicit questions -> signal"): an explicit question is
 * an observed fact a signal can rest on. The asker's name and role are not given (minimise data); topic, text,
 * when asked and whether it is answered are. Provenance DS_ROOM_QUESTION:QUESTION_ID.
 */
@Component
public class RoomQuestionsContextSource implements ContextSource {

    private final DeliveryContextDao dao;

    public RoomQuestionsContextSource(DeliveryContextDao dao) {
        this.dao = dao;
    }

    @Override
    public String code() {
        return "ROOM_QUESTIONS";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.oppRef() == null) return List.of();
        List<ContextItem> out = new ArrayList<>();
        int n = 0;
        for (Map<String, Object> q : dao.roomQuestions(scope.oppRef())) {
            Map<String, Object> d = new LinkedHashMap<>(q);
            d.remove("questionId");
            n++;
            out.add(new ContextItem(code() + "#" + n, code(), "DS_ROOM_QUESTION", String.valueOf(q.get("questionId")),
                    "Room " + q.get("roomRef") + " / question " + q.get("questionNo"), d));
        }
        return out;
    }
}
