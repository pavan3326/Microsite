package com.intellect.dealstudio.ai.usecase;

/**
 * How a use-case result was produced (AI use-case framework, 11-Dec-2026).
 *
 * Recorded on every context pack, run and output row so validation and the UI can label simulated AI honestly
 * (spec v0.2 7.2 "retain ... provider and version"; existing HttpLlmModelProvider rule "never masquerading
 * fixture responses as live LLM output").
 */
public enum ExecutionMode {
    /** A configured model provider (OpenAI-compatible or Purple Fabric) produced the output. */
    LIVE_MODEL,
    /** The internal deterministic fixture strategy computed the output from the context pack. */
    DETERMINISTIC_FIXTURE,
    /** Nothing was sent (the run failed before any provider call, e.g. SOURCE_UNAVAILABLE). */
    NOT_SENT
}
