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
 * A05 Regulatory & Compliance Brief output handler (research wave, 12-Dec-2026). Spec v0.2 DE-01 AI-04.
 *
 * Renders a versioned DRAFT REGULATORY_BRIEF artifact (table and kind of the templated branch it replaces) with:
 *   - obligations grouped by status, so a draft or proposed rule is never shown next to an effective one as if equal
 *     (AI-04 acceptance "draft circular and effective rule are separated");
 *   - client-stated (RFP) obligations kept apart from verified knowledge ("unofficial commentary cannot establish a
 *     binding obligation");
 *   - every obligation with its clause / line reference and evidence keys ("every compliance claim links to original
 *     clause");
 *   - legal_review_required forced to true: an output saying false is overridden with a warning (AI-04 "flag legal
 *     review"); capability refs outside the product scope are dropped with a warning (AI-13);
 *   - unknowns as their own section.
 * The brief stays INTERNAL / DRAFT; client sharing needs legal sign-off and the existing approval and PUB-01 gate.
 */
@Component
public class A05OutputHandler implements OutputHandler {

    private final DerivedArtifactWriter writer;

    public A05OutputHandler(DerivedArtifactWriter writer) {
        this.writer = writer;
    }

    @Override
    public String useCaseCode() {
        return "A05";
    }

    @Override
    @Transactional
    public Result apply(RunContext ctx, JsonNode output) {
        List<String> warnings = new ArrayList<>(ResearchText.texts(output.path("warnings")));
        Set<String> cited = new LinkedHashSet<>();
        Set<String> scope = new LinkedHashSet<>();
        ctx.pack().itemsFrom("OPPORTUNITY_PRODUCTS").forEach(p -> scope.add(String.valueOf(p.data().get("productCode"))));
        JsonNode jur = output.path("jurisdiction");
        cited.add(jur.path("source_ref").asText());

        StringBuilder md = new StringBuilder("## Regulatory & Compliance Brief (" + ctx.scope().oppRef() + ")\n\n");
        md.append("Jurisdiction: ").append(jur.path("country").isNull() ? "unknown" : jur.path("country").asText())
                .append(". Every obligation below needs legal and compliance review before it is relied on or shared.\n");
        int total = 0;
        int overridden = 0;
        for (String origin : List.of("VERIFIED_KNOWLEDGE", "CLIENT_RFP")) {
            md.append("\n### ").append("VERIFIED_KNOWLEDGE".equals(origin)
                    ? "From verified Knowledge Book facts" : "Stated by the client in the RFP (not an official source)").append('\n');
            int n = 0;
            for (String status : List.of("CURRENT", "PROPOSED", "SUPERSEDED", "UNKNOWN")) {
                List<JsonNode> rows = new ArrayList<>();
                output.path("obligations").forEach(o -> {
                    if (origin.equals(o.path("origin").asText()) && status.equals(o.path("status").asText())) rows.add(o);
                });
                if (rows.isEmpty()) continue;
                md.append("\n#### Status: ").append(status).append("\n\n| Rule / clause | Regulator | Effective | Obligation | Applicability | Products | Evidence |\n|---|---|---|---|---|---|---|\n");
                for (JsonNode o : rows) {
                    if (!o.path("legal_review_required").asBoolean(true)) {
                        overridden++;
                        warnings.add("Obligation \"" + ResearchText.clip(o.path("obligation").asText(), 60)
                                + "\": legal review cannot be waived by AI; flagged for legal review.");
                    }
                    List<String> caps = new ArrayList<>();
                    for (String c : ResearchText.texts(o.path("capability_refs"))) {
                        if (scope.contains(c)) caps.add(c);
                        else warnings.add("Capability ref " + c + " dropped: not in the opportunity's product scope.");
                    }
                    List<String> refs = ResearchText.texts(o.path("evidence_refs"));
                    cited.addAll(refs);
                    md.append("| ").append(o.path("rule_id").isNull() ? "unknown" : A03OutputHandler.cell(o.path("rule_id").asText()))
                            .append(" | ").append(o.path("regulator").isNull() ? "unknown" : A03OutputHandler.cell(o.path("regulator").asText()))
                            .append(" | ").append(o.path("effective_date").isNull() ? "unknown" : o.path("effective_date").asText())
                            .append(" | ").append(A03OutputHandler.cell(o.path("obligation").asText()))
                            .append(" | ").append(o.path("applicability").asText())
                            .append(" | ").append(caps.isEmpty() ? "none" : String.join(", ", caps))
                            .append(" | ").append(String.join(", ", refs)).append(" |\n");
                    n++;
                }
            }
            if (n == 0) md.append("\n- None.\n");
            total += n;
        }
        md.append("\nLegal review required: yes, for every obligation.\n");
        List<String> unknowns = ResearchText.texts(output.path("unknowns"));
        md.append("\n### Unknown\n");
        if (unknowns.isEmpty()) md.append("\n- Nothing recorded as unknown.");
        unknowns.forEach(u -> md.append("\n- ").append(u));

        DerivedArtifactWriter.Written w = writer.write(ctx, "REGULATORY_BRIEF",
                "A05 Regulatory & Compliance Brief — " + ctx.scope().oppRef(), md.toString(), cited);
        String summary = "A05 drafted Regulatory & Compliance Brief v" + w.version() + " with " + total
                + " obligation(s), all flagged for legal review" + (overridden > 0 ? " (" + overridden + " override(s))" : "")
                + ", and " + unknowns.size() + " unknown(s)" + (w.superseded() > 0 ? "; earlier draft superseded." : ".");
        return new Result(1, summary, warnings);
    }
}
