package com.intellect.dealstudio.ai;

import java.util.Map;

import org.springframework.stereotype.Component;

/**
 * Default model-agnostic adapter when live LLM credentials are not configured.
 *
 * Clearly labels output as deterministic fixture/local synthesis and routes by task tier
 * (`PARSER` -> 1 unit, `EXTRACTION` -> 1 unit, `SYNTHESIS` -> 2 units) so budget guardrails
 * remain measurable without fabricating external LLM responses.
 */
@Component
public class DeterministicFixtureModelProvider implements AiModelProvider {

    @Override
    public String providerCode() {
        return "DETERMINISTIC_FIXTURE";
    }

    @Override
    public boolean isLiveModelConfigured() {
        return false;
    }

    @Override
    public ModelSynthesisResult synthesise(TaskTier tier, String agentCode, String promptSummary, Map<String, Object> context) {
        int units = switch (tier) {
            case PARSER -> 1;
            case EXTRACTION -> 1;
            case SYNTHESIS -> 1;
        };
        String modelLabel = switch (tier) {
            case PARSER -> "local-deterministic-parser";
            case EXTRACTION -> "local-deterministic-extractor";
            case SYNTHESIS -> "local-deterministic-synthesiser";
        };
        String summary = "[" + agentCode + " / " + modelLabel + "] " + promptSummary;
        return new ModelSynthesisResult(providerCode(), modelLabel, tier, true, units, summary);
    }
}
