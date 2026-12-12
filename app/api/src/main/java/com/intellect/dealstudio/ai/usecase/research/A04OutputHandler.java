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
 * A04 Stakeholder & Buying Committee output handler (research wave, 12-Dec-2026). Spec v0.2 DE-02 AI-10.
 *
 * THE RULE OF THIS USE CASE: AI never confirms decision authority (DE-02 "decision-maker status is a user-confirmed
 * business classification"; AI-10 "review evidence and assign roles manually"; BR-04). So this handler:
 *   - never writes DS_OPP_STAKEHOLDER or DS_ORG_CONTACT (pursuit role, authority status, Deal Room invites untouched);
 *   - re-checks every member against the stakeholder row in the pack: USER_CONFIRMED is accepted only when the row's
 *     AUTHORITY_STATUS is already CONFIRMED. Any other USER_CONFIRMED (a live model over-reaching) is downgraded to
 *     UNCONFIRMED with a warning;
 *   - a member that does not cite a STAKEHOLDERS item is ignored with a warning (no invented people, AI-08);
 *   - writes one SUGGESTED Knowledge Book fact per member and per coverage gap (category STAKEHOLDER), each with a
 *     PENDING STAKEHOLDER_CANDIDATE review task, in the same queue the templated engine used.
 * Earlier open A04 proposals for the same opportunity are superseded first.
 */
@Component
public class A04OutputHandler implements OutputHandler {

    static final String ACTION = "Assign buying roles manually in Prospect Intelligence. AI never confirms decision authority or grants Deal Room access.";

    private final ResearchFactWriter writer;

    public A04OutputHandler(ResearchFactWriter writer) {
        this.writer = writer;
    }

    @Override
    public String useCaseCode() {
        return "A04";
    }

    @Override
    @Transactional
    public Result apply(RunContext ctx, JsonNode output) {
        List<String> warnings = new ArrayList<>(ResearchText.texts(output.path("warnings")));
        ResearchFactWriter.Session w = writer.open(ctx, "STAKEHOLDER_MAP");
        Set<String> covered = new LinkedHashSet<>();
        int members = 0;
        int downgraded = 0;
        for (JsonNode m : output.path("members")) {
            String key = m.path("source_ref").asText();
            ContextItem row = ctx.pack().byKey(key).orElse(null);
            if (row == null || !"STAKEHOLDERS".equals(row.source())) {
                warnings.add("Member citing " + key + " ignored: not a stakeholder of this opportunity.");
                continue;
            }
            if (!covered.add(key)) {
                warnings.add("Second entry for " + key + " ignored (one suggestion per stakeholder).");
                continue;
            }
            boolean rowConfirmed = "CONFIRMED".equals(String.valueOf(row.data().get("authorityStatus")));
            String state = m.path("confirmation_state").asText("UNCONFIRMED");
            if ("USER_CONFIRMED".equals(state) && !rowConfirmed) {
                state = "UNCONFIRMED";
                downgraded++;
                warnings.add(key + ": output claimed confirmed authority but no person has confirmed it; kept UNCONFIRMED.");
            }
            List<String> roles = ResearchText.texts(m.path("suggested_roles"));
            List<String> missing = ResearchText.texts(m.path("missing_information"));
            String name = String.valueOf(row.data().get("fullName"));
            Object title = row.data().get("jobTitle");
            String statement = "Buying role suggestion for " + name + (title == null ? "" : " (" + title + ")") + ": "
                    + String.join(", ", roles) + ". " + ("USER_CONFIRMED".equals(state) ? "Authority confirmed by the account team. "
                    : "Suggestion only; authority unconfirmed. ") + m.path("rationale").asText()
                    + (missing.isEmpty() ? "" : " Missing: " + String.join("; ", missing) + ".");
            List<String> evidence = new ArrayList<>(ResearchText.texts(m.path("evidence_refs")));
            if (!evidence.contains(key)) evidence.add(0, key);
            Strength strength = roles.contains("UNKNOWN") ? Strength.HYPOTHESIS
                    : "USER_CONFIRMED".equals(state) ? Strength.CONFIRMED : Strength.INFERRED;
            w.write("STAKEHOLDER", statement, strength, evidence, "STAKEHOLDER_CANDIDATE", ACTION);
            members++;
        }
        int gaps = 0;
        for (JsonNode g : output.path("coverage_gaps")) {
            w.write("STAKEHOLDER", "Buying committee gap (" + g.path("role").asText() + "): " + g.path("gap").asText(),
                    Strength.INFERRED, ResearchText.texts(g.path("evidence_refs")), "STAKEHOLDER_CANDIDATE", ACTION);
            gaps++;
        }
        List<String> unknowns = ResearchText.texts(output.path("unknowns"));
        unknowns.forEach(u -> warnings.add("UNKNOWN: " + u));
        String summary = "A04 suggested buying roles for " + members + " stakeholder(s) and " + gaps
                + " coverage gap(s) for review; no authority was confirmed by AI"
                + (downgraded > 0 ? " (" + downgraded + " over-claimed confirmation(s) downgraded)" : "")
                + (w.superseded() > 0 ? "; " + w.superseded() + " earlier open proposal(s) superseded." : ".");
        return new Result(members + gaps, summary, warnings);
    }
}
