package com.intellect.dealstudio.ai.usecase.outcome;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.intellect.dealstudio.ai.usecase.OutputHandler;
import com.intellect.dealstudio.ai.usecase.context.ContextItem;
import com.intellect.dealstudio.ai.usecase.delivery.DerivedArtifactWriter;

/**
 * A13 output handler: one versioned OUTCOME_LESSON draft (DS_AI_DERIVED_ARTIFACT) and nothing else
 * (branch feat/ai-usecases-delivery, 12-Dec-2026). Replaces the templated OUTCOME_LEARNING branch.
 *
 *  - AI-55 "trace each commitment to source": a commitment that does not cite a HANDOVER item backed by a
 *    DS_HND_COMMITMENT row is dropped with a reviewer warning; the clause locator shown is the pack's own locator.
 *  - AI-55 "draft cannot become immutable baseline until authorized acceptance" / AI-57 "no automatic acceptance":
 *    this handler never writes DS_HND_BASELINE, DS_HND_COMMITMENT or DS_PUR_HANDOVER.
 *  - DE-10 AI-52: lessons are proposals; nothing is written to DS_ENG_LESSON (the knowledge owner records them).
 *    Lessons marked duplicate_of are listed separately so the reviewer does not record them twice.
 *  - Lessons without evidence in the pack are dropped (BR-02 no unsupported claim).
 */
@Component
public class A13OutputHandler implements OutputHandler {

    private final DerivedArtifactWriter writer;

    public A13OutputHandler(DerivedArtifactWriter writer) {
        this.writer = writer;
    }

    @Override
    public String useCaseCode() {
        return "A13";
    }

    @Override
    @Transactional
    public Result apply(RunContext ctx, JsonNode output) {
        Map<String, ContextItem> byKey = ctx.pack().byKey();
        List<String> warnings = new ArrayList<>();
        output.path("warnings").forEach(w -> warnings.add(w.asText()));
        Set<String> cited = new LinkedHashSet<>();
        String opp = ctx.scope().oppRef() != null ? ctx.scope().oppRef() : ctx.scope().scopeRef();

        StringBuilder md = new StringBuilder("## Outcome learning and handover (" + opp + ")\n\n_Internal draft (" + ctx.mode()
                + "). Lessons and the baseline are accepted by people; nothing was recorded or frozen._\n\n### Outcome\n");
        JsonNode summary = output.path("outcome_summary");
        md.append(summary.path("text").asText()).append(refs(summary.path("source_refs"), byKey, cited)).append('\n');

        StringBuilder fresh = new StringBuilder();
        StringBuilder dups = new StringBuilder();
        int newLessons = 0;
        for (JsonNode l : output.path("lessons")) {
            String r = refs(l.path("evidence_refs"), byKey, cited);
            if (r.isEmpty()) {
                warnings.add("Lesson dropped, no evidence in the context: " + l.path("lesson").asText());
                continue;
            }
            String line = "- [" + l.path("category").asText() + " -> " + l.path("destination").asText() + "] " + l.path("lesson").asText() + r + '\n';
            if (l.path("duplicate_of").isTextual() && !l.path("duplicate_of").asText().isBlank()) {
                dups.append(line.replaceFirst("\n$", " (already recorded as " + l.path("duplicate_of").asText() + ")\n"));
            } else {
                fresh.append(line);
                newLessons++;
            }
        }
        md.append("\n### Proposed lessons\n").append(fresh.isEmpty() ? "- None.\n" : fresh);
        if (!dups.isEmpty()) md.append("\n### Already recorded (not proposed again)\n").append(dups);

        JsonNode h = output.path("handover");
        md.append("\n### Handover commitments\n| Category | Workstream | Commitment | Source |\n|---|---|---|---|\n");
        int commitments = 0;
        for (JsonNode c : h.path("commitments")) {
            ContextItem src = byKey.get(c.path("source_ref").asText());
            if (src == null || !"DS_HND_COMMITMENT".equals(src.table())) {
                warnings.add("Commitment dropped, it does not trace to a recorded baseline commitment: " + c.path("statement").asText());
                continue;
            }
            cited.add(src.key());
            commitments++;
            md.append("| ").append(c.path("category").asText()).append(" | ").append(cell(c.path("workstream").asText())).append(" | ")
                    .append(cell(c.path("statement").asText())).append(" | ").append(src.ref()).append(" (").append(cell(src.locator())).append(") |\n");
        }
        if (commitments == 0) md.append("| - | - | No traced commitments. | - |\n");
        section(md, "Exclusions", h.path("exclusions"));
        section(md, "Assumptions", h.path("assumptions"));
        section(md, "Unresolved", h.path("unresolved"));
        if (!warnings.isEmpty()) md.append("\n### Reviewer notes\n").append(String.join("\n", warnings.stream().map(w -> "- " + w).toList())).append('\n');

        writer.write(ctx, "A13", "OUTCOME_LESSON", "A13 Outcome Learning and Handover — " + opp, md.toString(), cited);
        return new Result(1, "A13 for " + opp + ": " + newLessons + " new lesson(s), " + commitments + " traced commitment(s), "
                + h.path("unresolved").size() + " unresolved point(s).", warnings);
    }

    private static void section(StringBuilder md, String title, JsonNode items) {
        if (items.isEmpty()) return;
        md.append("\n### ").append(title).append('\n');
        items.forEach(i -> md.append("- ").append(i.asText()).append('\n'));
    }

    private static String refs(JsonNode keys, Map<String, ContextItem> byKey, Set<String> cited) {
        List<String> r = new ArrayList<>();
        for (JsonNode k : keys) {
            ContextItem i = byKey.get(k.asText());
            if (i == null) continue;
            cited.add(i.key());
            r.add(i.ref());
        }
        return r.isEmpty() ? "" : " [" + String.join(", ", r) + "]";
    }

    private static String cell(String s) {
        return s == null ? "" : s.replace("|", "/").replace("\n", " ");
    }
}
