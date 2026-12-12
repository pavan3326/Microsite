package com.intellect.dealstudio.ai.usecase.context;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;

/**
 * Builds a {@link ContextPack} from a use case's recipe (AI use-case framework, 11-Dec-2026).
 *
 * Spec v0.2 section 01 "AI capability gateway: ... input assembly" and 6.3 "Limit tool calls, depth and tokens".
 * For each recipe entry it calls the matching {@link ContextSource} bean, keeps at most {@code limit} items, and
 * then drops trailing items that would push the estimated input over {@code budget.maxInputTokens}. Dropped
 * items are COUNTED and reported (spec AI-18 "no silent omission"); the runner turns that into a PARTIAL run.
 * A required source that returns nothing raises {@link MissingContextException} so the run fails visibly with
 * SOURCE_UNAVAILABLE instead of producing a fabricated result (spec 6.2, AI-18 negative scenario).
 */
@Component
public class ContextAssembler {

    /** Rough, deterministic token estimate used for budgets everywhere in the framework. */
    public static int estimateTokens(String text) {
        return text == null ? 0 : (text.length() + 3) / 4;
    }

    private final Map<String, ContextSource> sources = new LinkedHashMap<>();
    private final ObjectMapper json;

    public ContextAssembler(List<ContextSource> beans, ObjectMapper json) {
        for (ContextSource s : beans) {
            ContextSource prev = sources.put(s.code(), s);
            if (prev != null) {
                throw new IllegalStateException("Two ContextSource beans share code " + s.code() + ": "
                        + prev.getClass().getName() + " and " + s.getClass().getName());
            }
        }
        this.json = json;
    }

    public boolean hasSource(String code) {
        return sources.containsKey(code);
    }

    public List<String> sourceCodes() {
        return List.copyOf(sources.keySet());
    }

    public ContextPack assemble(UseCaseDefinition def, UseCaseScope scope) {
        int reserve = estimateTokens(def.instructions()) + estimateTokens(def.outputSchema() == null ? "" : def.outputSchema().toString());
        int maxInput = def.budget().maxInputTokens();
        int used = reserve;
        List<ContextItem> kept = new ArrayList<>();
        List<String> warnings = new ArrayList<>();
        int omitted = 0;

        for (ContextSourceSpec spec : def.contextRecipe()) {
            ContextSource src = sources.get(spec.source());
            if (src == null) {
                // The registry validates this at startup; guard anyway so a bad override fails loudly.
                throw new IllegalStateException("Use case " + def.code() + " names unknown context source " + spec.source());
            }
            List<ContextItem> items = src.fetch(scope, spec);
            if (items.isEmpty()) {
                if (spec.required()) {
                    throw new MissingContextException(spec.source(),
                            "Required context " + spec.source() + " is empty for " + describe(scope) + ".");
                }
                warnings.add("Optional context " + spec.source() + " had no items in scope.");
                continue;
            }
            int sourceOmitted = 0;
            for (ContextItem item : items.size() > spec.limit() ? items.subList(0, spec.limit()) : items) {
                int cost = estimateTokens(render(item));
                if (used + cost > maxInput) {
                    sourceOmitted++;
                    continue;
                }
                used += cost;
                kept.add(item);
            }
            if (items.size() > spec.limit()) {
                int over = items.size() - spec.limit();
                sourceOmitted += over;
            }
            if (sourceOmitted > 0) {
                omitted += sourceOmitted;
                warnings.add(sourceOmitted + " item(s) from " + spec.source()
                        + " were not sent (recipe limit " + spec.limit() + " / input budget " + maxInput + " tokens).");
            }
            if (spec.required() && kept.stream().noneMatch(i -> i.source().equals(spec.source()))) {
                throw new MissingContextException(spec.source(),
                        "Required context " + spec.source() + " does not fit the input budget of " + maxInput + " tokens.");
            }
        }
        return new ContextPack(def.code(), def.version(), recipeHash(def), List.copyOf(kept), omitted, List.copyOf(warnings));
    }

    /** The JSON shape of one item as a model sees it (before masking). */
    public Map<String, Object> view(ContextItem item) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("key", item.key());
        m.put("source", item.source());
        m.put("locator", item.locator());
        m.put("data", item.data());
        return m;
    }

    private String render(ContextItem item) {
        try {
            return json.writeValueAsString(view(item));
        } catch (Exception e) {
            return String.valueOf(item.data());
        }
    }

    public String recipeHash(UseCaseDefinition def) {
        try {
            String canonical = def.code() + "|" + def.version() + "|" + json.writeValueAsString(def.contextRecipe());
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(canonical.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("Cannot hash recipe for " + def.code(), e);
        }
    }

    private static String describe(UseCaseScope s) {
        return s.scopeType() + " " + s.scopeRef();
    }

    /** A required recipe source returned nothing: the run fails with SOURCE_UNAVAILABLE, nothing is invented. */
    public static class MissingContextException extends RuntimeException {
        private final String sourceCode;

        public MissingContextException(String sourceCode, String message) {
            super(message);
            this.sourceCode = sourceCode;
        }

        public String sourceCode() {
            return sourceCode;
        }
    }
}
