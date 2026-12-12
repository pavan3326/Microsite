package com.intellect.dealstudio.ai.usecase.engagement;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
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
 * A12 deterministic fixture: engagement digest computed from the masked context (branch feat/ai-usecases-delivery,
 * 12-Dec-2026). Replaces the templated "Engagement Intelligence Digest" that only printed a stakeholder count.
 *
 * Rules (spec v0.2 DE-08):
 *   1. Metrics are counted from the items (AI-43 "reconcile counts to analytics"): engagements by status, the sum of
 *      ROOM_ACTIVITY event counts, ROOM_QUESTIONS total / unanswered, OPEN outcomes.
 *   2. Themes: one per room-activity metric (top 5 by events) and one per demonstrated module of COMPLETED
 *      engagements. Fewer than 3 events -> "insufficient to interpret" (AI-43 acceptance "sparse activity labelled
 *      insufficient").
 *   3. Signals (AI-44 "distinguish observed from inferred"): customer feedback with positive words -> INTEREST;
 *      with request / concern words -> CONCERN; an unanswered room question or an OPEN QUESTION outcome ->
 *      UNRESOLVED; activity of 3+ events on one item -> INTEREST. Every inference says it is not a buying commitment.
 *   4. Next actions (AI-46): RESOLVE_QUESTION for each unanswered room question (owner by topic: TECHNICAL -> TEC,
 *      COMMERCIAL -> LEG, PRODUCT -> FNL, PLAN -> SEL); PREPARE_SESSION for each SCHEDULED engagement. An OPEN outcome
 *      that already has an action is NOT turned into a new action ("an open assigned clarification does not generate
 *      duplicate action"); it is listed under limitations instead.
 */
@Component
public class A12FixtureStrategy implements FixtureStrategy {

    private static final Pattern POSITIVE = Pattern.compile("(prais|strong|positive|liked|impress|keen|interest|support)", Pattern.CASE_INSENSITIVE);
    private static final Pattern CONCERN = Pattern.compile("(concern|request|worr|risk|deeper|unclear|object|question)", Pattern.CASE_INSENSITIVE);
    private static final Map<String, String> TOPIC_OWNER = Map.of("TECHNICAL", "TEC", "COMMERCIAL", "LEG", "PRODUCT", "FNL", "PLAN", "SEL");

    private final ObjectMapper json;

    public A12FixtureStrategy(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "A12";
    }

    @Override
    public JsonNode generate(UseCaseDefinition definition, JsonNode maskedContext) {
        MaskedContext ctx = new MaskedContext(maskedContext);
        List<JsonNode> engagements = ctx.from("ENGAGEMENTS");
        List<JsonNode> activity = ctx.from("ROOM_ACTIVITY");
        List<JsonNode> questions = ctx.from("ROOM_QUESTIONS");

        ObjectNode out = json.createObjectNode();
        ObjectNode metrics = out.putObject("metrics");
        int completed = 0, upcoming = 0, moved = 0, openOutcomes = 0;
        for (JsonNode e : engagements) {
            switch (MaskedContext.text(e, "status")) {
                case "COMPLETED" -> completed++;
                case "PLANNED", "SCHEDULED" -> upcoming++;
                case "RESCHEDULED", "CANCELLED" -> moved++;
                default -> { }
            }
            for (JsonNode o : e.path("data").path("outcomes")) if ("OPEN".equals(o.path("status").asText())) openOutcomes++;
        }
        long events = 0;
        for (JsonNode a : activity) events += a.path("data").path("events").asLong(0);
        int openQuestions = 0;
        for (JsonNode q : questions) if (!q.path("data").path("answered").asBoolean(false)) openQuestions++;
        metrics.put("engagements_total", engagements.size());
        metrics.put("engagements_completed", completed);
        metrics.put("engagements_upcoming", upcoming);
        metrics.put("engagements_rescheduled_or_cancelled", moved);
        metrics.put("room_events_total", events);
        metrics.put("room_questions_total", questions.size());
        metrics.put("room_questions_open", openQuestions);
        metrics.put("open_outcomes", openOutcomes);

        ArrayNode themes = out.putArray("themes");
        ArrayNode signals = out.putArray("signals");
        ArrayNode actions = out.putArray("next_actions");
        ArrayNode limitations = out.putArray("limitations");
        limitations.add("Engagement is not proof of purchase intent; signals are possibilities for the account team to test.");

        for (JsonNode a : activity.subList(0, Math.min(5, activity.size()))) {
            long n = a.path("data").path("events").asLong(0);
            long visitors = a.path("data").path("visitors").asLong(0);
            String label = MaskedContext.text(a, "label");
            ObjectNode t = themes.addObject();
            t.put("theme", TextMatch.clip(MaskedContext.text(a, "eventKind") + ": " + label, 160));
            t.putArray("source_refs").add(MaskedContext.key(a));
            t.put("observation", n + " event(s) from " + visitors + " visitor(s) between " + MaskedContext.text(a, "firstAt")
                    + " and " + MaskedContext.text(a, "lastAt") + ".");
            t.put("interpretation", n >= 3 ? "Repeated attention to '" + TextMatch.clip(label, 80) + "'." : "Activity is insufficient to interpret.");
            t.put("uncertainty", "Counts show views, not who decides or why; internal or test traffic cannot be ruled out.");
            if (n >= 3) {
                ObjectNode s = signals.addObject();
                s.put("type", "INTEREST");
                s.put("observed_fact", "'" + TextMatch.clip(label, 80) + "' had " + n + " event(s) from " + visitors + " visitor(s).");
                s.put("inference", "Possible interest in this content; not a buying commitment.");
                s.putArray("evidence_refs").add(MaskedContext.key(a));
                s.put("suggested_action", "Offer a short walkthrough of this content at the next session.");
            }
        }

        Map<String, List<String>> modules = new LinkedHashMap<>();
        for (JsonNode e : engagements) {
            if ("COMPLETED".equals(MaskedContext.text(e, "status"))) {
                for (String m : MaskedContext.text(e, "demoModules").split(",")) {
                    if (!m.isBlank()) modules.computeIfAbsent(m.trim(), k -> new ArrayList<>()).add(MaskedContext.key(e));
                }
            }
            String feedback = MaskedContext.text(e, "customerFeedback");
            if (!feedback.isBlank()) {
                boolean concern = CONCERN.matcher(feedback).find();
                boolean positive = POSITIVE.matcher(feedback).find();
                if (positive) signal(signals, "INTEREST", e, "Feedback recorded after '" + MaskedContext.text(e, "title") + "': " + feedback,
                        "Possible interest in what was shown; not a buying commitment.", "Confirm the interest with the business sponsor.");
                if (concern) signal(signals, "CONCERN", e, "Feedback recorded after '" + MaskedContext.text(e, "title") + "': " + feedback,
                        "A point the evaluators may still want covered.", "Plan how the next session answers it.");
            }
            for (JsonNode o : e.path("data").path("outcomes")) {
                if ("QUESTION".equals(o.path("kind").asText()) && "OPEN".equals(o.path("status").asText())) {
                    signal(signals, "UNRESOLVED", e, "Open question from '" + MaskedContext.text(e, "title") + "': " + o.path("summary").asText(),
                            "The client is waiting on an answer.", "Already assigned; track it to closure.");
                }
            }
            if ("SCHEDULED".equals(MaskedContext.text(e, "status")) || "PLANNED".equals(MaskedContext.text(e, "status"))) {
                ObjectNode act = actions.addObject();
                act.put("action_type", "PREPARE_SESSION");
                act.put("description", "Prepare '" + MaskedContext.text(e, "title") + "' (" + MaskedContext.text(e, "currentPlannedAt") + ").");
                act.put("rationale", "Upcoming engagement with objective: " + TextMatch.clip(MaskedContext.text(e, "objective"), 200));
                act.put("owner_role", ownerForTeam(MaskedContext.text(e, "ownerTeam")));
                act.putArray("evidence_refs").add(MaskedContext.key(e));
            }
        }
        modules.forEach((m, keys) -> {
            ObjectNode t = themes.addObject();
            t.put("theme", "Demonstrated: " + TextMatch.clip(m, 140));
            ArrayNode refs = t.putArray("source_refs");
            keys.forEach(refs::add);
            t.put("observation", "Shown in " + keys.size() + " completed engagement(s).");
            t.put("interpretation", keys.size() > 1 ? "A recurring topic in the evaluation." : "Covered once so far.");
            t.put("uncertainty", "Being shown a module does not mean the client has prioritised it.");
        });

        for (JsonNode q : questions) {
            if (q.path("data").path("answered").asBoolean(false)) continue;
            String topic = MaskedContext.text(q, "topic");
            signal(signals, "UNRESOLVED", q, "Unanswered " + topic.toLowerCase(Locale.ROOT) + " question in the Deal Room: "
                    + TextMatch.clip(MaskedContext.text(q, "questionText"), 200), "The buying team is waiting on an answer.",
                    "Answer it in the Deal Room Q&A.");
            ObjectNode act = actions.addObject();
            act.put("action_type", "RESOLVE_QUESTION");
            act.put("description", "Answer Deal Room question " + MaskedContext.text(q, "questionNo") + " (" + topic + ").");
            act.put("rationale", "Unanswered explicit buyer question.");
            act.put("owner_role", TOPIC_OWNER.getOrDefault(topic, "SEL"));
            act.putArray("evidence_refs").add(MaskedContext.key(q));
        }
        if (openOutcomes > 0) {
            limitations.add(openOutcomes + " open engagement outcome(s) already have an owner; no duplicate action is proposed for them.");
        }
        if (activity.isEmpty()) limitations.add("No Deal Room activity in the window; room engagement cannot be assessed.");
        out.putArray("warnings");
        return out;
    }

    private static void signal(ArrayNode signals, String type, JsonNode item, String fact, String inference, String action) {
        ObjectNode s = signals.addObject();
        s.put("type", type);
        s.put("observed_fact", TextMatch.clip(fact, 400));
        s.put("inference", inference);
        s.putArray("evidence_refs").add(MaskedContext.key(item));
        s.put("suggested_action", action);
    }

    private static String ownerForTeam(String team) {
        return switch (team) {
            case "TECHNOLOGY" -> "TEC";
            case "PRESALES", "PRODUCT" -> "FNL";
            case "COMMERCIAL" -> "LEG";
            default -> "SEL";
        };
    }
}
