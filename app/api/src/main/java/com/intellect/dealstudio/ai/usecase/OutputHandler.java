package com.intellect.dealstudio.ai.usecase;

import java.util.List;

import com.fasterxml.jackson.databind.JsonNode;
import com.intellect.dealstudio.ai.usecase.context.ContextPack;

/**
 * Writes a validated, UNMASKED use-case result into the existing business tables (AI use-case framework,
 * 11-Dec-2026). One bean per use case.
 *
 * Spec v0.2 section 01 "Runtime cannot write directly to canonical data" and BR-04: a handler writes
 * PROPOSALS (candidate / draft / review rows), never approved canonical records. It must link every row to its
 * source via the pack ({@link ContextPack#byKey(String)} resolves a cited {@code source_ref} to table + id) and
 * must be idempotent per run (supersede earlier proposals on the same input rather than duplicating them).
 * Implementations should be {@code @Transactional} so a result lands completely or not at all.
 */
public interface OutputHandler {

    String useCaseCode();

    Result apply(RunContext ctx, JsonNode output);

    /**
     * @param created  number of reviewable rows written
     * @param summary  one line for the job / review queue
     * @param warnings things the reviewer must see (e.g. duplicates, compound requirements)
     */
    record Result(int created, String summary, List<String> warnings) {}

    /** Everything a handler needs about the run. */
    record RunContext(UseCaseDefinition definition, UseCaseScope scope, ContextPack pack, long runId, String runRef,
                      ExecutionMode mode, String actor) {}
}
