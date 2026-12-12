package com.intellect.dealstudio.ai.usecase;

import java.util.List;

/**
 * Outcome of {@link UseCaseRunner#run} (AI use-case framework, 11-Dec-2026).
 *
 * @param status     SUCCEEDED | PARTIAL | FAILED
 * @param errorCode  spec v0.2 6.2 taxonomy: SOURCE_UNAVAILABLE, SCHEMA_INVALID, POLICY_BLOCK, RATE_LIMIT,
 *                   TIMEOUT, PROVIDER_ERROR, NOT_CONFIGURED, OUTPUT_HANDLER_FAILED (null on success)
 * @param mode       how the output was produced (LIVE_MODEL / DETERMINISTIC_FIXTURE / NOT_SENT)
 */
public record UseCaseRunResult(
        long runId,
        String runRef,
        String useCaseCode,
        String status,
        String errorCode,
        String errorMessage,
        int created,
        ExecutionMode mode,
        String providerCode,
        String routeReason,
        int attempts,
        String summary,
        List<String> warnings) {

    public boolean failed() {
        return "FAILED".equals(status);
    }
}
