package com.intellect.dealstudio.ai.usecase.research;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.intellect.dealstudio.ai.usecase.OutputHandler;
import com.intellect.dealstudio.ai.usecase.context.ContextItem;
import com.intellect.dealstudio.ai.usecase.research.ResearchFactWriter.Strength;

/**
 * A01 Prospect & Product Intelligence output handler (research wave, 12-Dec-2026). Spec v0.2 DE-01 AI-01 + AI-06.
 *
 * Writes PROPOSALS only, through {@link ResearchFactWriter}: each finding and each opportunity hypothesis becomes a
 * SUGGESTED Knowledge Book fact with its cited evidence and a PENDING FACT_REVIEW task (DS_AI_REVIEW_TASK), so a
 * person approves it before it enters the Knowledge Book. In particular:
 *   - AI-06 "no automatic opportunity creation, no CRM write until accepted": a hypothesis is a fact of category
 *     OPPORTUNITY_HYPOTHESIS and kind HYPOTHESIS; no opportunity, product scope or CRM record is touched;
 *   - AI-13 "only valid catalogue IDs": product ids not in the opportunity's product scope are dropped with a warning;
 *   - AI-01 "do not merge similarly named companies": the canonical organisation is never edited; if the output names
 *     a different legal name than the record, that is a warning for the reviewer, not an update;
 *   - unknowns are returned to the review task summary and the run warnings, never written as facts.
 * Earlier open A01 proposals for the same organisation / opportunity are superseded first (idempotent re-run).
 */
@Component
public class A01OutputHandler implements OutputHandler {

    private final ResearchFactWriter writer;

    public A01OutputHandler(ResearchFactWriter writer) {
        this.writer = writer;
    }

    @Override
    public String useCaseCode() {
        return "A01";
    }

    @Override
    @Transactional
    public Result apply(RunContext ctx, JsonNode output) {
        List<String> warnings = new ArrayList<>(ResearchText.texts(output.path("warnings")));
        ContextItem org = ctx.pack().itemsFrom("ORG_PROFILE").stream().findFirst().orElse(null);
        String recorded = org == null ? null : String.valueOf(org.data().get("legalName"));
        String claimed = output.path("entity").path("legal_name").asText(null);
        if (recorded != null && claimed != null && !recorded.equalsIgnoreCase(claimed.trim())) {
            warnings.add("Entity check: output names \"" + claimed + "\" but the organisation record is \"" + recorded
                    + "\". Nothing was merged; confirm the entity before accepting any finding.");
        }
        Set<String> productScope = new LinkedHashSet<>();
        ctx.pack().itemsFrom("OPPORTUNITY_PRODUCTS").forEach(p -> productScope.add(String.valueOf(p.data().get("productCode"))));

        ResearchFactWriter.Session w = writer.open(ctx, "PROSPECT_RESEARCH");
        int findings = 0;
        for (JsonNode f : output.path("findings")) {
            String type = f.path("finding_type").asText("PROFILE");
            w.write(type.equals("IDENTITY") ? "PROFILE" : type, f.path("statement").asText(),
                    Strength.of(f.path("claim_status").asText()), ResearchText.texts(f.path("evidence_refs")),
                    "FACT_REVIEW", "Check the finding against an official source, then approve or reject.");
            findings++;
        }
        int hyps = 0;
        int gaps = 0;
        for (JsonNode h : output.path("opportunity_hypotheses")) {
            List<String> kept = new ArrayList<>();
            for (String p : ResearchText.texts(h.path("product_ids"))) {
                if (productScope.contains(p)) kept.add(p);
                else warnings.add("Hypothesis \"" + ResearchText.clip(h.path("need").asText(), 60) + "\": product " + p
                        + " is not in the opportunity's product scope; dropped.");
            }
            boolean gap = h.path("gap").asBoolean(false) || kept.isEmpty();
            String statement = (gap ? "Gap hypothesis" : "Opportunity hypothesis") + " (" + h.path("priority").asText("LOW")
                    + "): " + h.path("need").asText() + (kept.isEmpty() ? "" : " -> " + String.join(", ", kept)) + ". "
                    + h.path("rationale").asText() + validation(h.path("validation_questions"));
            w.write("OPPORTUNITY_HYPOTHESIS", statement, Strength.HYPOTHESIS, ResearchText.texts(h.path("evidence_refs")),
                    "FACT_REVIEW", "Validate with the account team. Accepting this does not create an opportunity or change scope.");
            hyps++;
            if (gap) gaps++;
        }
        List<String> unknowns = ResearchText.texts(output.path("unknowns"));
        unknowns.forEach(u -> warnings.add("UNKNOWN: " + u));
        String summary = "A01 proposed " + findings + " profile finding(s) and " + hyps + " opportunity hypothesis(es)"
                + (gaps > 0 ? " (" + gaps + " gap)" : "") + " for the Knowledge Book review queue; " + unknowns.size()
                + " item(s) remain unknown without external research"
                + (w.superseded() > 0 ? "; " + w.superseded() + " earlier open proposal(s) superseded." : ".");
        return new Result(findings + hyps, summary, warnings);
    }

    private static String validation(JsonNode qs) {
        List<String> q = ResearchText.texts(qs);
        return q.isEmpty() ? "" : " Validate: " + String.join(" ", q);
    }
}
