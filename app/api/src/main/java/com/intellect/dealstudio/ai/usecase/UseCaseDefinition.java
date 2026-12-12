package com.intellect.dealstudio.ai.usecase;

import java.util.List;
import java.util.Map;

import com.fasterxml.jackson.databind.JsonNode;

/**
 * An AI use case, held as DATA (one versioned JSON per use case under {@code resources/ai/usecases/<CODE>.json}).
 *
 * Added 11-Dec-2026 (AI use-case framework). Before this, every agent shared one generic system prompt and
 * wrote templated statements. The Digital Experts spec v0.2 section 6.3 "Registry" asks for capability id,
 * version, prompt version, output schema, data classification, model policy, max steps, cost limit and owner
 * per capability; this record is that registry entry. Loaded and validated by {@link UseCaseRegistry}.
 *
 * @param code          stable use-case code, e.g. {@code A07}
 * @param version       definition version (bump on any prompt / schema / recipe change)
 * @param jobType       the DS_AI_JOB.JOB_TYPE this definition serves (AiJobWorker routes on it)
 * @param title         human title
 * @param specRef       the spec section(s) it implements, e.g. "DE-04 AI-18 + AI-19"
 * @param purpose       one-paragraph purpose
 * @param instructions  system prompt sent to a model provider
 * @param contextRecipe named context sources with limits and filters, in prompt order
 * @param outputSchema  JSON Schema of the result (validated by {@link OutputSchemaValidator})
 * @param examples      optional few-shot examples (appended to the prompt; never persisted as output)
 * @param modelTier     PARSER | EXTRACTION | SYNTHESIS (cost routing hint)
 * @param maskingPolicy NONE | MASK | NOT_ALLOWED
 * @param budget        token and call caps
 * @param reviewPolicy  whether a human must review and where outputs land
 */
public record UseCaseDefinition(
        String code,
        String version,
        String jobType,
        String title,
        String specRef,
        String purpose,
        String instructions,
        List<ContextSourceSpec> contextRecipe,
        JsonNode outputSchema,
        List<JsonNode> examples,
        String modelTier,
        MaskingPolicy maskingPolicy,
        Budget budget,
        ReviewPolicy reviewPolicy) {

    /** BR-08: whether content may leave the platform, and whether it is pseudonymised first. */
    public enum MaskingPolicy {
        /** Sent as-is (public or non-sensitive inputs only). */
        NONE,
        /** Pseudonymised per request before any provider call; unmasked before persisting. */
        MASK,
        /** Never sent to an external provider; internal / fixture providers only, reason recorded. */
        NOT_ALLOWED
    }

    /**
     * One named context source in the recipe.
     *
     * @param source   ContextSource bean code, e.g. RFP_ROWS
     * @param limit    max items taken from this source
     * @param required if true and the source returns nothing, the run fails with SOURCE_UNAVAILABLE (no fabrication)
     * @param filters  source-specific filters (e.g. {"status":"VERIFIED"})
     */
    public record ContextSourceSpec(String source, int limit, boolean required, Map<String, Object> filters) {}

    /** Spec BR-07 "limit tool actions, cost, retries". maxCallsPerJob bounds attempts including the one retry. */
    public record Budget(int maxInputTokens, int maxOutputTokens, int maxCallsPerJob) {}

    /** BR-04: outputs stay proposals until a human accepts them; landsIn names the workspace/table. */
    public record ReviewPolicy(boolean humanReviewRequired, String landsIn) {}

    /** Copy with a different masking policy (used by tests and by policy overrides). */
    public UseCaseDefinition withMaskingPolicy(MaskingPolicy policy) {
        return new UseCaseDefinition(code, version, jobType, title, specRef, purpose, instructions, contextRecipe,
                outputSchema, examples, modelTier, policy, budget, reviewPolicy);
    }

    /** Copy with a different budget (used by tests and by policy overrides). */
    public UseCaseDefinition withBudget(Budget b) {
        return new UseCaseDefinition(code, version, jobType, title, specRef, purpose, instructions, contextRecipe,
                outputSchema, examples, modelTier, maskingPolicy, b, reviewPolicy);
    }
}
