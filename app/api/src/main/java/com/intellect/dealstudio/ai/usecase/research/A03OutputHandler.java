package com.intellect.dealstudio.ai.usecase.research;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.intellect.dealstudio.ai.usecase.OutputHandler;

/**
 * A03 Technical & Architecture Landscape output handler (research wave, 12-Dec-2026). Spec v0.2 DE-01 AI-05.
 *
 * Renders the validated landscape as a versioned DRAFT TECH_LANDSCAPE artifact through {@link DerivedArtifactWriter}
 * (the table and kind the templated AiWorkflowArtifactsService branch wrote), so the Solution Landscape screens keep
 * working, now with real content:
 *   - confirmed and inferred systems are listed in separate sections (AI-05 "separate confirmed from inferred");
 *     hypotheses get their own section and are never shown as installed technology;
 *   - every row shows its evidence keys; the Sources section and CITATIONS_JSON resolve them to TABLE:ID;
 *   - dependency links (FACT, RFP_REVISION, PRODUCT_SCOPE) make the brief STALE when its inputs change (KN-02);
 *   - integration dependencies naming a product outside the opportunity's scope are dropped with a warning;
 *   - unknowns are a section of the brief, never silently left out.
 */
@Component
public class A03OutputHandler implements OutputHandler {

    private final DerivedArtifactWriter writer;

    public A03OutputHandler(DerivedArtifactWriter writer) {
        this.writer = writer;
    }

    @Override
    public String useCaseCode() {
        return "A03";
    }

    @Override
    @Transactional
    public Result apply(RunContext ctx, JsonNode output) {
        List<String> warnings = new ArrayList<>(ResearchText.texts(output.path("warnings")));
        Set<String> cited = new LinkedHashSet<>();
        Set<String> scope = new LinkedHashSet<>();
        ctx.pack().itemsFrom("OPPORTUNITY_PRODUCTS").forEach(p -> scope.add(String.valueOf(p.data().get("productCode"))));

        StringBuilder md = new StringBuilder("## Technical & Architecture Landscape (" + ctx.scope().oppRef() + ")\n");
        int systems = 0;
        for (String strength : List.of("CONFIRMED", "INFERRED", "HYPOTHESIS")) {
            List<JsonNode> rows = new ArrayList<>();
            output.path("systems").forEach(sy -> { if (strength.equals(sy.path("evidence_strength").asText())) rows.add(sy); });
            md.append("\n### ").append(switch (strength) {
                case "CONFIRMED" -> "Confirmed systems (verified Knowledge Book facts)";
                case "INFERRED" -> "Inferred systems (client RFP or internal records, not verified)";
                default -> "Hypotheses (disputed or weak evidence; do not treat as installed)";
            }).append('\n');
            if (rows.isEmpty()) {
                md.append("\n- None.\n");
                continue;
            }
            md.append("\n| System | Vendor | Domain | Status | Observed | Evidence |\n|---|---|---|---|---|---|\n");
            for (JsonNode sy : rows) {
                List<String> refs = ResearchText.texts(sy.path("evidence_refs"));
                cited.addAll(refs);
                md.append("| ").append(cell(sy.path("system_name").asText()))
                        .append(" | ").append(sy.path("vendor").isNull() ? "unknown" : cell(sy.path("vendor").asText()))
                        .append(" | ").append(sy.path("domain").asText())
                        .append(" | ").append(sy.path("status").asText())
                        .append(" | ").append(sy.path("observed_at").isNull() ? "undated" : cell(sy.path("observed_at").asText()))
                        .append(" | ").append(String.join(", ", refs)).append(" |\n");
                systems++;
            }
        }
        md.append("\n### Likely integration dependencies\n");
        int deps = 0;
        for (JsonNode d : output.path("integration_dependencies")) {
            String pid = d.path("product_id").asText();
            if (!scope.contains(pid)) {
                warnings.add("Integration dependency for product " + pid + " dropped: not in the opportunity's product scope.");
                continue;
            }
            List<String> refs = ResearchText.texts(d.path("evidence_refs"));
            cited.addAll(refs);
            md.append("\n- ").append(cell(d.path("dependency").asText())).append(" (").append(pid).append("; ")
                    .append(String.join(", ", refs)).append(')');
            deps++;
        }
        if (deps == 0) md.append("\n- None identified from the evidence.");
        for (JsonNode sy : output.path("systems")) {
            if (!sy.path("integration_hypothesis").isNull() && !sy.path("integration_hypothesis").isMissingNode()) {
                md.append("\n- Hypothesis: ").append(cell(sy.path("integration_hypothesis").asText()));
            }
        }
        List<String> unknowns = ResearchText.texts(output.path("unknowns"));
        md.append("\n\n### Unknown\n");
        if (unknowns.isEmpty()) md.append("\n- Nothing recorded as unknown.");
        unknowns.forEach(u -> md.append("\n- ").append(u));

        DerivedArtifactWriter.Written w = writer.write(ctx, "TECH_LANDSCAPE",
                "A03 Technical & Architecture Landscape — " + ctx.scope().oppRef(), md.toString(), cited);
        String summary = "A03 drafted Technical & Architecture Landscape v" + w.version() + " with " + systems
                + " system(s), " + deps + " integration dependenc" + (deps == 1 ? "y" : "ies") + " and " + unknowns.size()
                + " unknown(s), citing " + w.citations() + " source item(s)"
                + (w.superseded() > 0 ? "; earlier draft superseded." : ".");
        return new Result(1, summary, warnings);
    }

    static String cell(String s) {
        return s == null ? "" : s.replace("|", "/").replace("\n", " ");
    }
}
