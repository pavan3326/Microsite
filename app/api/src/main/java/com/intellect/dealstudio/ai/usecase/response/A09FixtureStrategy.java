package com.intellect.dealstudio.ai.usecase.response;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition;
import com.intellect.dealstudio.ai.usecase.delivery.MaskedContext;
import com.intellect.dealstudio.ai.usecase.delivery.TextMatch;
import com.intellect.dealstudio.ai.usecase.provider.FixtureStrategy;

/**
 * A09 deterministic fixture: cited response drafts computed from the assessed fit and approved answers (branch
 * feat/ai-usecases-delivery, 12-Dec-2026). Replaces the templated "Executive Response Draft" with fixed bullets.
 *
 * Rules (spec v0.2 AI-24):
 *   1. One response per requirement line that has FITMENT_FINDINGS; the line's best finding decides the label:
 *      FIT -> FULLY_COMPLIANT, PARTIAL -> PARTIALLY_COMPLIANT, all GAP -> NOT_COMPLIANT, otherwise QUALIFIED
 *      ("an unknown fit yields a qualified response rather than unconditional compliance").
 *   2. The draft quotes the approved answer A08 relied on (matched by answer-library ref), never new wording
 *      ("retrieve approved evidence and answer guidance"; "no unapproved promises").
 *   3. PARTIAL lists A08's unmet obligations as caveats; INTEGRATION / CUSTOMISATION dependencies become caveats.
 *   4. GAP states the limitation and offers to discuss alternatives - no commitment to custom build, dates or price.
 *   5. UNKNOWN states that compliance is not yet confirmed and records an unresolved point.
 *   6. Lines without a finding are listed in warnings (run A08 for them first).
 */
@Component
public class A09FixtureStrategy implements FixtureStrategy {

    private static final List<String> ORDER = List.of("FIT", "PARTIAL", "GAP", "UNKNOWN");

    private final ObjectMapper json;

    public A09FixtureStrategy(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "A09";
    }

    @Override
    public JsonNode generate(UseCaseDefinition definition, JsonNode maskedContext) {
        MaskedContext ctx = new MaskedContext(maskedContext);
        Map<String, List<JsonNode>> findingsByLine = new LinkedHashMap<>();
        for (JsonNode f : ctx.from("FITMENT_FINDINGS")) {
            findingsByLine.computeIfAbsent(MaskedContext.text(f, "lineRef"), k -> new ArrayList<>()).add(f);
        }
        Map<String, JsonNode> answerByRef = new HashMap<>();
        for (JsonNode a : ctx.from("LIBRARY_ANSWERS")) answerByRef.put(MaskedContext.text(a, "answerRef"), a);

        ObjectNode out = json.createObjectNode();
        ArrayNode responses = out.putArray("responses");
        ArrayNode warnings = out.putArray("warnings");
        int missing = 0;
        for (JsonNode line : ctx.from("REQUIREMENT_LINES")) {
            String lineRef = MaskedContext.text(line, "lineRef");
            List<JsonNode> findings = findingsByLine.get(lineRef);
            if (findings == null || findings.isEmpty()) {
                missing++;
                continue;
            }
            findings.sort((a, b) -> Integer.compare(ORDER.indexOf(MaskedContext.text(a, "fitStatus")),
                    ORDER.indexOf(MaskedContext.text(b, "fitStatus"))));
            JsonNode best = findings.get(0);
            String status = MaskedContext.text(best, "fitStatus");
            boolean allGap = findings.stream().allMatch(f -> "GAP".equals(MaskedContext.text(f, "fitStatus")));
            String product = MaskedContext.text(best, "productCode");

            ObjectNode r = responses.addObject();
            r.put("source_ref", MaskedContext.key(line));
            ArrayNode evidence = r.putArray("evidence_refs");
            findings.forEach(f -> evidence.add(MaskedContext.key(f)));
            ArrayNode assumptions = r.putArray("assumptions");
            ArrayNode caveats = r.putArray("caveats");
            ArrayNode unresolved = r.putArray("unresolved");
            if (!"ACCEPTED".equals(MaskedContext.text(best, "reviewStatus"))) {
                assumptions.add("Fit finding " + MaskedContext.key(best) + " is still a proposal; the functional lead has not accepted it.");
            }
            JsonNode quoted = null;
            for (JsonNode ref : best.path("data").path("evidenceAnswerRefs")) {
                quoted = answerByRef.get(ref.asText());
                if (quoted != null) break;
            }
            if (quoted != null) evidence.add(MaskedContext.key(quoted));
            String approved = quoted == null ? "" : MaskedContext.text(quoted, "answerText");
            String label;
            String draft;
            if ("FIT".equals(status) && !approved.isBlank()) {
                label = "FULLY_COMPLIANT";
                draft = approved;
                if ("CONFIGURATION".equals(MaskedContext.text(best, "fitClass"))) {
                    caveats.add("Met through configuration of the standard " + product + " product.");
                }
            } else if (("FIT".equals(status) || "PARTIAL".equals(status)) && !approved.isBlank()) {
                label = "PARTIALLY_COMPLIANT";
                draft = "Partly supported in " + product + ". " + TextMatch.firstSentence(approved, 600)
                        + " The remaining points will be confirmed in solution review.";
                best.path("data").path("unmetObligations").forEach(u -> caveats.add(u.asText()));
                best.path("data").path("dependencies").forEach(d -> caveats.add(d.asText()));
            } else if (allGap) {
                label = "NOT_COMPLIANT";
                draft = "This is not supported in the current release of " + product
                        + ". We would like to discuss alternatives with you during clarification.";
                caveats.add("No commitment to custom development, dates or price is made here.");
            } else {
                label = "QUALIFIED";
                draft = "We will confirm how " + product + " meets this requirement once our product team has reviewed it with you.";
                caveats.add("Compliance is not stated: the fit is unknown on current approved evidence.");
                unresolved.add("Line " + lineRef + ": product confirmation needed ("
                        + TextMatch.clip(MaskedContext.text(best, "rationale"), 200) + ").");
                best.path("data").path("dependencies").forEach(d -> unresolved.add(d.asText()));
            }
            r.put("compliance_label", label);
            r.put("draft_answer", TextMatch.clip(draft, 2000));
        }
        if (missing > 0) warnings.add(missing + " requirement line(s) have no fit finding; run A08 for them before drafting.");
        return out;
    }
}
