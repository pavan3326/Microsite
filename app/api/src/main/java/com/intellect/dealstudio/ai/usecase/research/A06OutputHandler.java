package com.intellect.dealstudio.ai.usecase.research;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.intellect.dealstudio.ai.usecase.OutputHandler;
import com.intellect.dealstudio.ai.usecase.context.ContextItem;

/**
 * A06 Competitive Battlecard output handler (research wave, 12-Dec-2026). Spec v0.2 DE-03 AI-15, section 01
 * isolation ("Deal Room uses only the published, prospect-specific snapshot; no internal battlecards").
 *
 * Writes a versioned DRAFT COMPETITIVE_BATTLECARD artifact, INTERNAL. The existing PUB-01 gate in
 * AiWorkflowArtifactsService.publishArtifact already refuses to publish this kind to a Deal Room even after approval;
 * this handler adds the content-level guards:
 *   - a claim marked VERIFIED_INTERNAL must cite a Knowledge Book fact in the pack; otherwise it is shown as
 *     UNVERIFIED with a warning (AI-15 "no fabricated weaknesses"; DE-03 "no invented competitor weaknesses");
 *   - UNKNOWN comparisons are printed as unknown, never as a competitor disadvantage (AI-15 acceptance);
 *   - every claim shows its date or "undated" (AI-15 "date claims");
 *   - the markdown opens with an INTERNAL ONLY banner.
 */
@Component
public class A06OutputHandler implements OutputHandler {

    private final DerivedArtifactWriter writer;

    public A06OutputHandler(DerivedArtifactWriter writer) {
        this.writer = writer;
    }

    @Override
    public String useCaseCode() {
        return "A06";
    }

    @Override
    @Transactional
    public Result apply(RunContext ctx, JsonNode output) {
        List<String> warnings = new ArrayList<>(ResearchText.texts(output.path("warnings")));
        Set<String> cited = new LinkedHashSet<>();
        StringBuilder md = new StringBuilder("## Competitive Battlecard (" + ctx.scope().oppRef() + ")\n\n");
        md.append("**INTERNAL ONLY.** Never shared with the prospect or published to a Deal Room. Unknown means we hold no "
                + "approved evidence; it is not a competitor weakness.\n");

        Map<String, List<JsonNode>> byCompetitor = new LinkedHashMap<>();
        output.path("comparisons").forEach(c -> byCompetitor.computeIfAbsent(c.path("competitor").asText(), k -> new ArrayList<>()).add(c));
        int verified = 0;
        int unknown = 0;
        int downgraded = 0;
        for (Map.Entry<String, List<JsonNode>> e : byCompetitor.entrySet()) {
            md.append("\n### ").append(A03OutputHandler.cell(e.getKey()))
                    .append("\n\n| Dimension | What we know | Basis | Status | Dated | Our position | Evidence |\n|---|---|---|---|---|---|---|\n");
            for (JsonNode c : e.getValue()) {
                List<String> refs = ResearchText.texts(c.path("evidence_refs"));
                cited.addAll(refs);
                String status = c.path("verification_status").asText("UNKNOWN");
                if ("VERIFIED_INTERNAL".equals(status) && refs.stream().noneMatch(r -> isFact(ctx, r))) {
                    status = "UNVERIFIED";
                    downgraded++;
                    warnings.add(e.getKey() + " / " + c.path("dimension").asText()
                            + ": marked verified without citing a Knowledge Book fact; shown as UNVERIFIED.");
                }
                if ("VERIFIED_INTERNAL".equals(status)) verified++;
                if ("UNKNOWN".equals(status)) unknown++;
                md.append("| ").append(A03OutputHandler.cell(c.path("dimension").asText()))
                        .append(" | ").append(A03OutputHandler.cell(c.path("claim").asText()))
                        .append(" | ").append(A03OutputHandler.cell(c.path("comparison_basis").asText()))
                        .append(" | ").append(status)
                        .append(" | ").append(c.path("claim_date").isNull() ? "undated" : A03OutputHandler.cell(c.path("claim_date").asText()))
                        .append(" | ").append(c.path("differentiator").isNull() ? "none recorded" : A03OutputHandler.cell(c.path("differentiator").asText()))
                        .append(" | ").append(String.join(", ", refs)).append(" |\n");
            }
        }
        md.append("\n### Our differentiators (internal position, to be proven)\n");
        JsonNode diffs = output.path("differentiators");
        if (diffs.isEmpty()) md.append("\n- None recorded.");
        for (JsonNode d : diffs) {
            List<String> refs = ResearchText.texts(d.path("evidence_refs"));
            cited.addAll(refs);
            md.append("\n- ").append(A03OutputHandler.cell(d.path("statement").asText())).append(" (")
                    .append(d.path("claim_status").asText()).append("; ").append(String.join(", ", refs)).append(')');
        }
        md.append("\n\n### Questions to validate\n");
        List<String> qs = ResearchText.texts(output.path("validation_questions"));
        if (qs.isEmpty()) md.append("\n- None.");
        qs.forEach(q -> md.append("\n- ").append(q));
        List<String> unknowns = ResearchText.texts(output.path("unknowns"));
        md.append("\n\n### Unknown\n");
        if (unknowns.isEmpty()) md.append("\n- Nothing recorded as unknown.");
        unknowns.forEach(u -> md.append("\n- ").append(u));

        DerivedArtifactWriter.Written w = writer.write(ctx, "COMPETITIVE_BATTLECARD",
                "A06 Competitive Battlecard (internal) — " + ctx.scope().oppRef(), md.toString(), cited);
        String summary = "A06 drafted internal Competitive Battlecard v" + w.version() + " for " + byCompetitor.size()
                + " competitor(s): " + verified + " verified comparison(s), " + unknown + " unknown"
                + (downgraded > 0 ? ", " + downgraded + " downgraded to unverified" : "")
                + (w.superseded() > 0 ? "; earlier draft superseded." : ".");
        return new Result(1, summary, warnings);
    }

    private static boolean isFact(RunContext ctx, String key) {
        ContextItem i = ctx.pack().byKey(key).orElse(null);
        return i != null && "KNOWLEDGE_FACTS".equals(i.source());
    }
}
