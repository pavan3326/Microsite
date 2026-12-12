package com.intellect.dealstudio.ai.usecase.provider;

import com.fasterxml.jackson.databind.JsonNode;
import com.intellect.dealstudio.ai.usecase.ExecutionMode;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition;

/**
 * Structured-output provider behind the use-case runner (AI use-case framework, 11-Dec-2026).
 *
 * Spec v0.2 6.3 "Model adapters: implement generate, structured_generate ... validated against common schemas.
 * Model choice is configuration, not business logic" and 6.4 "Adapter contract". Unlike the legacy
 * {@code AiModelProvider} (one generic system prompt, free text) this takes the use case's own system prompt and
 * must return JSON text; the runner parses and validates it.
 *
 * Implementations (Spring beans, selected by {@link ProviderRouter} via
 * {@code dealstudio.ai.usecases.<CODE>.provider}):
 *   - {@code OPENAI}        {@link OpenAiCompatibleUseCaseProvider}: live, external.
 *   - {@code PURPLE_FABRIC} {@link PurpleFabricUseCaseProvider}: stub, reports NOT_CONFIGURED.
 *   - {@code FIXTURE}       {@link FixtureUseCaseProvider}: internal, deterministic, computed from the pack.
 */
public interface UseCaseModelProvider {

    enum Availability { AVAILABLE, NOT_CONFIGURED }

    /** Config code, e.g. OPENAI. */
    String code();

    /** True when content leaves the platform (then MASK applies and NOT_ALLOWED blocks it). */
    boolean external();

    Availability availability();

    /** LIVE_MODEL or DETERMINISTIC_FIXTURE. */
    ExecutionMode mode();

    /**
     * One call. Must not write to the database. Throws {@link ProviderException} on transport / provider errors;
     * returning text that is not valid JSON is allowed (the runner treats it as SCHEMA_INVALID and retries once).
     */
    ProviderResponse generate(ProviderRequest request);

    /**
     * @param definition     the use case
     * @param systemPrompt   the use case's instructions
     * @param userPrompt     the MASKED user prompt (schema + examples + masked context)
     * @param maskedContext  the same masked context as a JSON tree ({"items":[...]}) for fixture strategies
     * @param maxOutputTokens budget cap
     * @param attempt        1 for the first call, 2 for the retry
     * @param previousErrors validation errors of the previous attempt (null on attempt 1)
     */
    record ProviderRequest(UseCaseDefinition definition, String systemPrompt, String userPrompt,
                           JsonNode maskedContext, int maxOutputTokens, int attempt, String previousErrors) {}

    /** Raw text (expected JSON), the model label, the mode and token usage. */
    record ProviderResponse(String rawText, String modelLabel, ExecutionMode mode, int inputTokens, int outputTokens) {}

    /** Transport or provider failure (RATE_LIMIT / TIMEOUT / provider HTTP error). */
    class ProviderException extends RuntimeException {
        private final String errorCode;

        public ProviderException(String errorCode, String message) {
            super(message);
            this.errorCode = errorCode;
        }

        public String errorCode() {
            return errorCode;
        }
    }
}
