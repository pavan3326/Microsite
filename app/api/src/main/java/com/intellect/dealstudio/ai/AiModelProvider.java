package com.intellect.dealstudio.ai;

import java.util.Map;

/**
 * Model-agnostic provider SPI (Companion 03 Section 6).
 *
 * Keeps agents decoupled from any single LLM vendor and supports task-tier routing
 * (PARSER -> EXTRACTION -> SYNTHESIS) with explicit token/unit budget accounting.
 */
public interface AiModelProvider {

    enum TaskTier {
        PARSER,
        EXTRACTION,
        SYNTHESIS
    }

    String providerCode();

    boolean isLiveModelConfigured();

    ModelSynthesisResult synthesise(TaskTier tier, String agentCode, String promptSummary, Map<String, Object> context);

    record ModelSynthesisResult(
            String providerCode,
            String modelLabel,
            TaskTier tier,
            boolean fixtureMode,
            int estimatedUnits,
            String summary) {}
}
