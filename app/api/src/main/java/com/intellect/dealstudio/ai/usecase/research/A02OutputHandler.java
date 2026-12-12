package com.intellect.dealstudio.ai.usecase.research;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.intellect.dealstudio.ai.usecase.OutputHandler;
import com.intellect.dealstudio.ai.usecase.research.ResearchFactWriter.Strength;

/**
 * A02 Strategic Priorities & Initiatives output handler (research wave, 12-Dec-2026). Spec v0.2 DE-01 AI-01
 * "strategic_priorities: claim[]" and AI-03 implications.
 *
 * Each priority becomes a SUGGESTED Knowledge Book fact (category STRATEGY, kind by claim status) with its evidence
 * and a PENDING PRIORITY_INSIGHT review task, the same queue the templated engine used, so the Executive Briefing and
 * A10 only see a priority once a person has approved it (KNOWLEDGE_FACTS feeds VERIFIED facts only).
 *   - the observed date, theme and implication are kept in the statement (DS_KNW_FACT has no columns for them);
 *     an undated priority says so;
 *   - product ids outside the opportunity's product scope are dropped with a warning (AI-13);
 *   - unknowns go to the run warnings and the review summary, never into the Knowledge Book.
 * Earlier open A02 proposals for the same organisation / opportunity are superseded first.
 */
@Component
public class A02OutputHandler implements OutputHandler {

    private final ResearchFactWriter writer;

    public A02OutputHandler(ResearchFactWriter writer) {
        this.writer = writer;
    }

    @Override
    public String useCaseCode() {
        return "A02";
    }

    @Override
    @Transactional
    public Result apply(RunContext ctx, JsonNode output) {
        List<String> warnings = new ArrayList<>(ResearchText.texts(output.path("warnings")));
        Set<String> scope = new LinkedHashSet<>();
        ctx.pack().itemsFrom("OPPORTUNITY_PRODUCTS").forEach(p -> scope.add(String.valueOf(p.data().get("productCode"))));

        ResearchFactWriter.Session w = writer.open(ctx, "STRATEGIC_PRIORITIES");
        int n = 0;
        for (JsonNode p : output.path("priorities")) {
            List<String> pids = new ArrayList<>();
            for (String id : ResearchText.texts(p.path("product_ids"))) {
                if (scope.contains(id)) pids.add(id);
                else warnings.add("Priority \"" + ResearchText.clip(p.path("priority").asText(), 60) + "\": product " + id
                        + " is not in the opportunity's product scope; dropped.");
            }
            String observed = p.path("observed_at").isNull() ? "undated" : "observed " + p.path("observed_at").asText();
            String statement = p.path("priority").asText() + " [theme " + p.path("theme").asText("OTHER") + "; " + observed
                    + (pids.isEmpty() ? "" : "; products " + String.join(", ", pids)) + "] " + p.path("implication").asText("");
            w.write("STRATEGY", statement.trim(), Strength.of(p.path("claim_status").asText()),
                    ResearchText.texts(p.path("evidence_refs")), "PRIORITY_INSIGHT",
                    "Confirm the priority with the prospect or an official source before it frames the executive brief.");
            n++;
        }
        List<String> unknowns = ResearchText.texts(output.path("unknowns"));
        unknowns.forEach(u -> warnings.add("UNKNOWN: " + u));
        String summary = "A02 proposed " + n + " strategic priorit" + (n == 1 ? "y" : "ies")
                + " for the Knowledge Book review queue; " + unknowns.size() + " item(s) remain unknown"
                + (w.superseded() > 0 ? "; " + w.superseded() + " earlier open proposal(s) superseded." : ".");
        return new Result(n, summary, warnings);
    }
}
