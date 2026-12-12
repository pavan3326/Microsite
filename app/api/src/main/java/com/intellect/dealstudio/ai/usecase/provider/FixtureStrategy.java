package com.intellect.dealstudio.ai.usecase.provider;

import com.fasterxml.jackson.databind.JsonNode;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition;

/**
 * Per-use-case deterministic strategy used by {@link FixtureUseCaseProvider} (AI use-case framework, 11-Dec-2026).
 *
 * Rule from the brief and spec v0.2 7.2 ("a reviewer must be able to reproduce each material claim"): the fixture
 * output must be COMPUTED FROM THE CONTEXT PACK by deterministic rules, never a constant string. Two different
 * inputs must give two different outputs. The strategy receives exactly what a live model would see (the masked
 * context), returns JSON that must pass the definition's outputSchema, and must cite items by their {@code key}.
 * Every registered use case needs one (the registry fails startup otherwise).
 */
public interface FixtureStrategy {

    String useCaseCode();

    JsonNode generate(UseCaseDefinition definition, JsonNode maskedContext);
}
