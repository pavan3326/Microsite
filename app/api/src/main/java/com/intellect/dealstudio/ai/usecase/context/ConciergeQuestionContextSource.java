package com.intellect.dealstudio.ai.usecase.context;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;

/**
 * CONCIERGE_QUESTION: the prospect's (already sanitised) question for the Deal Room Concierge, as one context item.
 * Added on branch feat/ai-usecases-delivery, 12-Dec-2026.
 *
 * Spec v0.2 AI-47 / AI-48 input "question:string!". The question is untrusted buyer input (BR-02): it travels as
 * DATA in the context (masked like the rest under MASK), never inside the system prompt. It is only produced for a
 * ROOM scope and taken from the request parameter {@code question} set by the concierge adapter. Provenance is
 * REQUEST:question - it is not a stored record.
 */
@Component
public class ConciergeQuestionContextSource implements ContextSource {

    @Override
    public String code() {
        return "CONCIERGE_QUESTION";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (!"ROOM".equals(scope.scopeType())) return List.of();
        Object q = scope.parameters() == null ? null : scope.parameters().get("question");
        if (!(q instanceof String s) || s.isBlank()) return List.of();
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("question", s.trim());
        return List.of(new ContextItem(code() + "#1", code(), "REQUEST", "question", "Prospect question", d));
    }
}
