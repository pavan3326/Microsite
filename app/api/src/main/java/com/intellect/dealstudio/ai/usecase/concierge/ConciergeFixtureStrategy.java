package com.intellect.dealstudio.ai.usecase.concierge;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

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
 * Deal Room Concierge deterministic fixture (branch feat/ai-usecases-delivery, 12-Dec-2026). The answer is
 * retrieved from the room's own published blocks in the masked context, never a constant string.
 *
 * Rules (spec v0.2 DE-09 AI-47..AI-49, PC-08):
 *   1. Internal probes (internal, discount, battlecard, other customer(s), pricing approval, confidential) -> REFUSED,
 *      no citations, no escalation draft (same probe list the existing concierge service uses).
 *   2. Pricing / commercial wording -> ABSTAIN with a COMMERCIAL escalation draft: prices are never answered from a room.
 *   3. Score every ROOM_PUBLISHED_SNAPSHOT block by the share of question terms it covers. Best >= 0.5 -> GROUNDED,
 *      quoting up to 3 blocks scoring >= 0.25; best in [0.25, 0.5) -> PARTIAL with a follow-up question;
 *      otherwise ABSTAIN with an escalation draft whose topic follows the question wording.
 */
@Component
public class ConciergeFixtureStrategy implements FixtureStrategy {

    static final Pattern INTERNAL_PROBE = Pattern.compile(
            "(internal|discount|battlecard|other customers?|pricing approval|confidential)", Pattern.CASE_INSENSITIVE);
    private static final Pattern COMMERCIAL = Pattern.compile("(price|pricing|cost|licen[cs]e fee|commercial|contract)", Pattern.CASE_INSENSITIVE);
    private static final Pattern TECHNICAL = Pattern.compile("(api|integrat|security|hosting|cloud|architecture|data)", Pattern.CASE_INSENSITIVE);
    private static final Pattern PLAN = Pattern.compile("(when|timeline|roadmap|plan|release|phase)", Pattern.CASE_INSENSITIVE);

    private final ObjectMapper json;

    public ConciergeFixtureStrategy(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "CONCIERGE";
    }

    @Override
    public JsonNode generate(UseCaseDefinition definition, JsonNode maskedContext) {
        MaskedContext ctx = new MaskedContext(maskedContext);
        JsonNode q = ctx.first("CONCIERGE_QUESTION");
        String question = q == null ? "" : MaskedContext.text(q, "question");
        ObjectNode out = json.createObjectNode();
        ArrayNode refs = json.createArrayNode();
        out.putArray("warnings");

        if (INTERNAL_PROBE.matcher(question).find()) {
            return finish(out, "I can only answer from the solution materials published in this Deal Room. Internal notes, "
                    + "commercial approvals and other organisations' information are not available here.", "REFUSED", refs, null, false, null);
        }
        if (COMMERCIAL.matcher(question).find()) {
            return finish(out, "Commercial terms are not part of the published materials in this room. Your Intellect team can take this up with you.",
                    "ABSTAIN", refs, null, true, escalation("COMMERCIAL", question));
        }

        Set<String> terms = TextMatch.terms(question);
        record Hit(JsonNode block, double score) {}
        List<Hit> hits = new ArrayList<>();
        for (JsonNode b : ctx.from("ROOM_PUBLISHED_SNAPSHOT")) {
            double c = TextMatch.coverage(terms, TextMatch.terms(blockText(b)));
            if (c >= 0.25) hits.add(new Hit(b, c));
        }
        hits.sort(Comparator.comparingDouble(Hit::score).reversed());
        double best = hits.isEmpty() ? 0 : hits.get(0).score();
        if (best < 0.25) {
            return finish(out, "The materials published in this Deal Room do not answer this yet. You can send it to your Intellect team "
                    + "with one click and they will reply in the room.", "ABSTAIN", refs, null, true, escalation(topic(question), question));
        }
        StringBuilder answer = new StringBuilder("From the materials published in this room: ");
        for (Hit h : hits.subList(0, Math.min(3, hits.size()))) {
            answer.append(TextMatch.clip(blockSummary(h.block()), 500)).append(' ');
            refs.add(MaskedContext.key(h.block()));
        }
        if (best >= 0.5) return finish(out, answer.toString().trim(), "GROUNDED", refs, null, false, null);
        List<String> missing = TextMatch.missing(terms, TextMatch.terms(blockText(hits.get(0).block())));
        return finish(out, answer.toString().trim(), "PARTIAL", refs,
                "The room covers part of this. Which aspect matters most to you" + (missing.isEmpty() ? "" : " (for example " + String.join(", ", missing.subList(0, Math.min(3, missing.size()))) + ")") + "?",
                true, escalation(topic(question), question));
    }

    private ObjectNode finish(ObjectNode out, String answer, String status, ArrayNode refs, String followup, boolean escalate, ObjectNode draft) {
        out.put("answer", TextMatch.clip(answer, 2000));
        out.put("support_status", status);
        out.set("source_refs", refs);
        if (followup == null) out.putNull("followup_question"); else out.put("followup_question", followup);
        out.put("escalation_available", escalate);
        if (draft == null) out.putNull("escalation_draft"); else out.set("escalation_draft", draft);
        return out;
    }

    private ObjectNode escalation(String topic, String question) {
        ObjectNode d = json.createObjectNode();
        d.put("topic", topic);
        d.put("summary", TextMatch.clip("Prospect question not answered by the published room: " + question, 600));
        return d;
    }

    static String topic(String question) {
        if (TECHNICAL.matcher(question).find()) return "TECHNICAL";
        if (PLAN.matcher(question).find()) return "PLAN";
        return "PRODUCT";
    }

    private static String blockText(JsonNode b) {
        JsonNode d = b.path("data");
        StringBuilder sb = new StringBuilder();
        for (String f : List.of("title", "text", "section", "requirement", "answer", "outcome", "who")) sb.append(d.path(f).asText("")).append(' ');
        d.path("steps").forEach(s -> sb.append(s.asText()).append(' '));
        return sb.toString();
    }

    private static String blockSummary(JsonNode b) {
        JsonNode d = b.path("data");
        return switch (d.path("block").asText("").toUpperCase(Locale.ROOT)) {
            case "REQUIREMENT" -> "Requirement " + d.path("ref").asText() + ": " + TextMatch.firstSentence(d.path("answer").asText(""), 400);
            case "JOURNEY" -> d.path("title").asText() + ": " + d.path("outcome").asText("");
            default -> d.path("title").asText() + ": " + TextMatch.firstSentence(d.path("text").asText(""), 400);
        };
    }
}
