package com.intellect.dealstudio.ai.usecase.concierge;

import java.util.ArrayList;
import java.util.List;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.intellect.dealstudio.ai.usecase.OutputHandler;

/**
 * Deal Room Concierge output handler (branch feat/ai-usecases-delivery, 12-Dec-2026). Deliberately writes NOTHING:
 * spec v0.2 AI-50 "No write-back: the concierge cannot change canonical data, room content or the bid". It exists
 * because the registry requires a handler per use case; the answer is returned by {@link ConciergeUseCaseAdapter}.
 */
@Component
public class ConciergeOutputHandler implements OutputHandler {

    @Override
    public String useCaseCode() {
        return "CONCIERGE";
    }

    @Override
    public Result apply(RunContext ctx, JsonNode output) {
        List<String> warnings = new ArrayList<>();
        output.path("warnings").forEach(w -> warnings.add(w.asText()));
        return new Result(0, "Concierge answer " + output.path("support_status").asText() + " (nothing stored).", warnings);
    }
}
