package com.intellect.dealstudio.ai.usecase.outcome;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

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
 * A13 deterministic fixture: outcome summary, lessons and handover view derived from the masked context
 * (branch feat/ai-usecases-delivery, 12-Dec-2026). Replaces the templated OUTCOME_LEARNING markdown.
 *
 * Rules (spec v0.2 DE-11 AI-55, DE-10 AI-52):
 *   1. outcome_summary cites PURSUIT_OUTCOME and states stage, verdict and (when closed) outcome and reason.
 *   2. Lessons come only from what the pursuit recorded: each win theme / competitive edge line -> WIN_FACTOR
 *      (playbook); lost reason -> LOSS_FACTOR (playbook); customer feedback with a request/concern -> PRODUCT_GAP
 *      (answer-library); open QUESTION/ACTION outcomes -> PROCESS (template); a baseline frozen with open impacts ->
 *      DELIVERY_RISK (playbook).
 *   3. AI-52 duplicates: a lesson whose terms are at least 50 percent covered by a recorded LESSONS item is marked
 *      duplicate_of that lessonId instead of being proposed as new.
 *   4. Handover commitments are copied only from HANDOVER items with record COMMITMENT; the workstream follows the
 *      category. Never invented.
 *   5. unresolved: no frozen baseline, baseline not accepted by delivery, open commitments, open engagement outcomes.
 */
@Component
public class A13FixtureStrategy implements FixtureStrategy {

    private static final java.util.regex.Pattern CONCERN =
            java.util.regex.Pattern.compile("(concern|request|worr|risk|deeper|unclear|gap|missing)", java.util.regex.Pattern.CASE_INSENSITIVE);
    static final Map<String, String> WORKSTREAM = Map.of("SCOPE", "Solution delivery", "COMMERCIAL", "Commercial and contract",
            "SECURITY", "Security and compliance", "INTEGRATION", "Integration", "TIMELINE", "Programme management");

    private final ObjectMapper json;

    public A13FixtureStrategy(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "A13";
    }

    @Override
    public JsonNode generate(UseCaseDefinition definition, JsonNode maskedContext) {
        MaskedContext ctx = new MaskedContext(maskedContext);
        JsonNode p = ctx.first("PURSUIT_OUTCOME");
        List<JsonNode> handover = ctx.from("HANDOVER");
        List<JsonNode> engagements = ctx.from("ENGAGEMENTS");
        List<JsonNode> recorded = ctx.from("LESSONS");

        ObjectNode out = json.createObjectNode();
        ObjectNode summary = out.putObject("outcome_summary");
        StringBuilder s = new StringBuilder("Pursuit at stage " + or(MaskedContext.text(p, "stage"), "unknown"));
        if (!MaskedContext.text(p, "bidVerdict").isBlank()) s.append("; bid verdict ").append(MaskedContext.text(p, "bidVerdict"));
        String close = MaskedContext.text(p, "closeOutcome");
        if (!close.isBlank()) {
            s.append("; closed ").append(close);
            if (!MaskedContext.text(p, "closeLostReason").isBlank()) s.append(" (reason: ").append(MaskedContext.text(p, "closeLostReason")).append(")");
            if (!MaskedContext.text(p, "closeCompetitor").isBlank()) s.append(" against ").append(MaskedContext.text(p, "closeCompetitor"));
        } else {
            s.append("; not yet closed");
        }
        if (!MaskedContext.text(p, "closeSummary").isBlank()) s.append(". ").append(TextMatch.clip(MaskedContext.text(p, "closeSummary"), 300));
        summary.put("text", s.append('.').toString());
        summary.putArray("source_refs").add(MaskedContext.key(p));

        ArrayNode lessons = out.putArray("lessons");
        for (String line : lines(MaskedContext.text(p, "winThemes") + "\n" + MaskedContext.text(p, "competitiveEdge"))) {
            lesson(lessons, recorded, "Win theme to reuse: " + line, "WIN_FACTOR", "playbook", MaskedContext.key(p));
        }
        if (!MaskedContext.text(p, "closeLostReason").isBlank()) {
            lesson(lessons, recorded, "Loss factor to address earlier: " + MaskedContext.text(p, "closeLostReason"), "LOSS_FACTOR",
                    "playbook", MaskedContext.key(p));
        }
        int openOutcomes = 0;
        for (JsonNode e : engagements) {
            String fb = MaskedContext.text(e, "customerFeedback");
            if (!fb.isBlank() && CONCERN.matcher(fb).find()) {
                lesson(lessons, recorded, "Prepare an approved answer for: " + TextMatch.clip(fb, 300), "PRODUCT_GAP", "answer-library",
                        MaskedContext.key(e));
            }
            for (JsonNode o : e.path("data").path("outcomes")) {
                if (!"OPEN".equals(o.path("status").asText())) continue;
                openOutcomes++;
                lesson(lessons, recorded, "Close " + o.path("kind").asText().toLowerCase(java.util.Locale.ROOT) + " items before handover: "
                        + TextMatch.clip(o.path("summary").asText(), 300), "PROCESS", "template", MaskedContext.key(e));
            }
        }

        ObjectNode h = out.putObject("handover");
        ArrayNode commitments = h.putArray("commitments");
        ArrayNode exclusions = h.putArray("exclusions");
        ArrayNode assumptions = h.putArray("assumptions");
        ArrayNode unresolved = h.putArray("unresolved");
        JsonNode baseline = null;
        int openCommitments = 0;
        for (JsonNode i : handover) {
            switch (MaskedContext.text(i, "record")) {
                case "BASELINE" -> baseline = i;
                case "COMMITMENT" -> {
                    String cat = MaskedContext.text(i, "category");
                    ObjectNode c = commitments.addObject();
                    c.put("statement", MaskedContext.text(i, "statement"));
                    c.put("category", cat);
                    c.put("workstream", WORKSTREAM.getOrDefault(cat, "Solution delivery"));
                    c.put("source_ref", MaskedContext.key(i));
                    c.put("clause_locator", or(i.path("locator").asText(), MaskedContext.key(i)));
                    if (!"FULFILLED".equals(MaskedContext.text(i, "status"))) openCommitments++;
                    if (MaskedContext.text(i, "statement").toLowerCase(java.util.Locale.ROOT).matches(".*\\b(exclud|not in scope|out of scope).*")) {
                        exclusions.add(MaskedContext.text(i, "statement"));
                    }
                }
                default -> { }
            }
        }
        if (baseline == null) {
            unresolved.add("No frozen solution baseline exists; commitments cannot be traced and the handover cannot be finalised.");
        } else {
            if (!baseline.path("data").path("deliveryAccepted").asBoolean(false)) {
                unresolved.add("Baseline " + MaskedContext.text(baseline, "baselineRef") + " is frozen but not yet accepted by delivery.");
            }
            long impacts = baseline.path("data").path("openImpactsAtFreeze").asLong(0);
            if (impacts > 0) {
                assumptions.add("Baseline was frozen with " + impacts + " open impact(s); delivery inherits them as known risks.");
                lesson(lessons, recorded, "Freeze the baseline only after open impacts are closed; " + impacts + " were open at freeze.",
                        "DELIVERY_RISK", "playbook", MaskedContext.key(baseline));
            }
        }
        if (openCommitments > 0) unresolved.add(openCommitments + " commitment(s) are not yet fulfilled.");
        if (openOutcomes > 0) unresolved.add(openOutcomes + " engagement outcome(s) are still open.");
        out.putArray("warnings");
        return out;
    }

    private static void lesson(ArrayNode lessons, List<JsonNode> recorded, String text, String category, String destination, String evidence) {
        Set<String> terms = TextMatch.terms(text);
        String dup = null;
        double best = 0;
        for (JsonNode r : recorded) {
            double c = TextMatch.coverage(terms, TextMatch.terms(MaskedContext.text(r, "lessonText") + " " + MaskedContext.text(r, "reason")));
            if (c >= 0.5 && c > best) {
                best = c;
                dup = MaskedContext.text(r, "lessonId");
            }
        }
        ObjectNode l = lessons.addObject();
        l.put("lesson", TextMatch.clip(text, 600));
        l.put("category", category);
        l.put("destination", destination);
        l.putArray("evidence_refs").add(evidence);
        if (dup == null) l.putNull("duplicate_of"); else l.put("duplicate_of", dup);
    }

    private static List<String> lines(String text) {
        List<String> out = new ArrayList<>();
        for (String l : text.split("[\\n;]")) {
            String t = l.replaceAll("^[\\s\\-*0-9.)]+", "").trim();
            if (t.length() >= 8) out.add(TextMatch.clip(t, 300));
        }
        return out;
    }

    private static String or(String v, String d) {
        return v == null || v.isBlank() ? d : v;
    }
}
