package com.intellect.dealstudio.ai.usecase.context;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The context assembled for one use-case request (AI use-case framework, 11-Dec-2026).
 *
 * Unmasked and in memory only. What is persisted (DS_AI_CONTEXT_PACK) is the item refs, the recipe hash and the
 * MASKED prompt, never this object's raw data or the masking map (spec v0.2 BR-08, 6.4 "Audit ... input hashes,
 * source versions").
 *
 * @param useCaseCode    definition code
 * @param useCaseVersion definition version
 * @param recipeHash     SHA-256 of code + version + recipe, so a result can be tied to the exact recipe
 * @param items          items in recipe order, each with provenance
 * @param omittedCount   items dropped to respect the input-token budget (reported, never silent)
 * @param warnings       human-readable notes about omissions or empty optional sources
 */
public record ContextPack(
        String useCaseCode,
        String useCaseVersion,
        String recipeHash,
        List<ContextItem> items,
        int omittedCount,
        List<String> warnings) {

    public List<ContextItem> itemsFrom(String sourceCode) {
        return items.stream().filter(i -> i.source().equals(sourceCode)).toList();
    }

    public Optional<ContextItem> byKey(String key) {
        return items.stream().filter(i -> i.key().equals(key)).findFirst();
    }

    public Map<String, ContextItem> byKey() {
        return items.stream().collect(Collectors.toMap(ContextItem::key, Function.identity(), (a, b) -> a));
    }
}
