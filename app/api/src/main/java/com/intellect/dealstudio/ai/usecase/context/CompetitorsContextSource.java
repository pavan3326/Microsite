package com.intellect.dealstudio.ai.usecase.context;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;
import com.intellect.dealstudio.ai.usecase.research.ResearchContextDao;

/**
 * COMPETITORS: the named competitors of one pursuit, one item per competitor. Added 12-Dec-2026 for A06
 * (Competitive Battlecard) and A10 (Win Strategy).
 *
 * Spec v0.2 AI-15 input "competitor_ids:id[]!  comparison_dimensions:string[]" and main flow 01 "Sales selects named
 * competitors and comparison dimensions". There is no competitor master table, so a competitor is identified by name:
 *   1. the competitor recorded on the pursuit (DS_PUR_OPPORTUNITY.COMPETITOR, then CLOSE_COMPETITOR);
 *   2. names the user gave in the job input ({@code competitors}: array or comma-separated string).
 * Job input is untrusted (spec 02 "never trust ... supplied by a browser"): at most 5 names, 2-80 printable
 * characters each, duplicates (case-insensitive) dropped. {@code dimensions} in the job input (at most 8, 2-60
 * characters) replaces the default comparison dimensions; the default list is an assumption recorded in the A06
 * definition because the spec names no default.
 * Every item carries the dimensions so the fixture and a live model see the same comparison frame.
 */
@Component
public class CompetitorsContextSource implements ContextSource {

    /** Default comparison dimensions when the user names none (assumption; spec AI-15 is silent). */
    public static final List<String> DEFAULT_DIMENSIONS = List.of(
            "Functional coverage", "Implementation approach", "Hosting and deployment", "Regulatory fit", "Commercial model");

    private final ResearchContextDao dao;

    public CompetitorsContextSource(ResearchContextDao dao) {
        this.dao = dao;
    }

    @Override
    public String code() {
        return "COMPETITORS";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        List<String> dimensions = names(scope.parameters() == null ? null : scope.parameters().get("dimensions"), 8, 60);
        if (dimensions.isEmpty()) dimensions = DEFAULT_DIMENSIONS;

        Set<String> seen = new LinkedHashSet<>();
        List<ContextItem> out = new ArrayList<>();
        if (scope.oppRef() != null) {
            Map<String, Object> p = dao.pursuitProfile(scope.oppRef()).orElse(Map.of());
            for (String field : List.of("competitor", "closeCompetitor")) {
                for (String name : names(p.get(field), 5, 80)) {
                    if (!seen.add(name.toLowerCase(Locale.ROOT))) continue;
                    out.add(item(out.size() + 1, "DS_PUR_OPPORTUNITY", scope.oppRef(),
                            "Pursuit record " + scope.oppRef() + " / " + ("competitor".equals(field) ? "competitor" : "close competitor"),
                            name, "PURSUIT_RECORD", dimensions));
                }
            }
        }
        for (String name : names(scope.parameters() == null ? null : scope.parameters().get("competitors"), 5, 80)) {
            if (!seen.add(name.toLowerCase(Locale.ROOT))) continue;
            out.add(item(out.size() + 1, "DS_AI_JOB", String.valueOf(scope.jobId()),
                    "AI job " + scope.jobRef() + " / competitors named by the user", name, "JOB_INPUT", dimensions));
        }
        return out.size() > spec.limit() ? out.subList(0, spec.limit()) : out;
    }

    private ContextItem item(int n, String table, String id, String locator, String name, String origin, List<String> dims) {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("name", name);
        d.put("origin", origin);
        d.put("dimensions", dims);
        return new ContextItem(code() + "#" + n, code(), table, id, locator, d);
    }

    /** Accepts an array or a comma / semicolon separated string; keeps clean, bounded names only. */
    static List<String> names(Object raw, int max, int maxLen) {
        List<String> parts = new ArrayList<>();
        if (raw instanceof List<?> l) {
            l.forEach(x -> parts.add(String.valueOf(x)));
        } else if (raw instanceof String s) {
            for (String x : s.split("[,;]")) parts.add(x);
        }
        List<String> out = new ArrayList<>();
        for (String p : parts) {
            String t = p == null ? "" : p.trim().replaceAll("\\s+", " ");
            if (t.length() < 2 || t.length() > maxLen || !t.matches("[\\p{L}\\p{N} &.'()/+-]+")) continue;
            if (out.stream().anyMatch(o -> o.equalsIgnoreCase(t))) continue;
            out.add(t);
            if (out.size() >= max) break;
        }
        return out;
    }
}
