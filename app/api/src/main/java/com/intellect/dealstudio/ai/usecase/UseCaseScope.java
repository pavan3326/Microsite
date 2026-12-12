package com.intellect.dealstudio.ai.usecase;

import java.util.Map;

/**
 * The resolved business scope of one use-case request (AI use-case framework, 11-Dec-2026).
 *
 * Spec v0.2 section 02 "Input envelope": organisation_id, opportunity_id, input_refs, parameters; and "never trust
 * tenant or role supplied by a browser" - so every id here is resolved server-side by {@link UseCaseScopeResolver}
 * from the durable job, not taken from the request body (only {@code parameters} come from the job input).
 *
 * @param jobId      DS_AI_JOB id (every pack, run and output links to it)
 * @param jobRef     DS_AI_JOB ref (for messages)
 * @param scopeType  ORGANISATION | OPPORTUNITY | BID | ROOM
 * @param scopeRef   the job's scope ref
 * @param orgId      canonical organisation id (may be null when the opportunity is not linked yet)
 * @param oppRef     canonical opportunity ref (may be null for ORGANISATION scope)
 * @param bidId      the bid for this opportunity / bid scope (null when none exists)
 * @param inputRevision RFP / input revision number from the job
 * @param parameters free parameters from the job input JSON (e.g. importId); treat as untrusted
 */
public record UseCaseScope(
        long jobId,
        String jobRef,
        String scopeType,
        String scopeRef,
        Long orgId,
        String oppRef,
        Long bidId,
        int inputRevision,
        Map<String, Object> parameters) {

    public Long longParam(String name) {
        Object v = parameters == null ? null : parameters.get(name);
        if (v instanceof Number n) return n.longValue();
        if (v instanceof String s && s.matches("\\d{1,18}")) return Long.parseLong(s);
        return null;
    }
}
