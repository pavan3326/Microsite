package com.intellect.dealstudio.ai.usecase.context;

import java.util.List;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;

/**
 * Pluggable context source, driven by a use case's {@code contextRecipe} (AI use-case framework, 11-Dec-2026).
 *
 * Spec v0.2 6.3 "Knowledge retrieval ... with explicit product, release, geography, tenant, audience, source
 * version and ACL filters. Preserve source locators and citations." Implementations are Spring beans; the
 * {@link ContextAssembler} finds them by {@link #code()}. A source must:
 *   - read only within the resolved {@link UseCaseScope} (never cross-organisation / cross-room),
 *   - apply its own visibility rules (e.g. KNOWLEDGE_FACTS returns VERIFIED facts only),
 *   - return at most {@code spec.limit()} items, each with table + id provenance,
 *   - return an empty list (not throw) when there is nothing in scope; the recipe's {@code required} flag
 *     decides whether that fails the run.
 * Keys must be {@code CODE#n} with n starting at 1 so they are stable within one pack.
 */
public interface ContextSource {

    String code();

    List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec);
}
