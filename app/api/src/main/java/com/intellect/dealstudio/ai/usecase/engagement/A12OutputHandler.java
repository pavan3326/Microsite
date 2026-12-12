package com.intellect.dealstudio.ai.usecase.engagement;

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
import com.intellect.dealstudio.ai.usecase.delivery.DerivedArtifactWriter;

/**
 * A12 output handler: one versioned ENGAGEMENT_SUMMARY draft (DS_AI_DERIVED_ARTIFACT) - and NOTHING else
 * (branch feat/ai-usecases-delivery, 12-Dec-2026). Replaces the templated ENGAGEMENT_SUMMARY branch.
 *
 *  - Read only towards engagement data: this handler never touches DS_ENG_RECORD / DS_ENG_OUTCOME, so an
 *    engagement's status, schedule and AI-analysis state cannot change (brief: "must not change engagement status";
 *    spec v0.2 AI-46 "no automatic emails or calendar changes ... no automatic task creation").
 *  - AI-43 "reconcile counts to analytics": every metric is recomputed from the context pack; a reported value that
 *    differs is replaced by the source count and a warning names the mismatch.
 *  - AI-44: signals are written as "observed" and "inferred" side by side, with their evidence refs.
 *  - Next actions are SUGGESTIONS in the draft for the account owner to act on.
 */
@Component
public class A12OutputHandler implements OutputHandler {

    private final DerivedArtifactWriter writer;

    public A12OutputHandler(DerivedArtifactWriter writer) {
        this.writer = writer;
    }

    @Override
    public String useCaseCode() {
        return "A12";
    }

    @Override
    @Transactional
    public Result apply(RunContext ctx, JsonNode output) {
        Map<String, ContextItem> byKey = ctx.pack().byKey();
        List<String> warnings = new ArrayList<>();
        output.path("warnings").forEach(w -> warnings.add(w.asText()));
        Map<String, Long> truth = sourceMetrics(ctx);
        Map<String, Long> metrics = new LinkedHashMap<>();
        truth.forEach((k, v) -> {
            JsonNode reported = output.path("metrics").path(k);
            if (!reported.isMissingNode() && reported.asLong() != v) {
                warnings.add("Metric " + k + " reported as " + reported.asLong() + " but the source count is " + v + "; source count used.");
            }
            metrics.put(k, v);
        });

        Set<String> cited = new LinkedHashSet<>();
        String opp = ctx.scope().oppRef() != null ? ctx.scope().oppRef() : ctx.scope().scopeRef();
        StringBuilder md = new StringBuilder("## Engagement intelligence digest (" + opp + ")\n\n_Permitted engagement only ("
                + ctx.mode() + "). Suggestions for the account owner; nothing was sent, booked or changed._\n\n### Metrics\n");
        metrics.forEach((k, v) -> md.append("- ").append(k.replace('_', ' ')).append(": ").append(v).append('\n'));

        md.append("\n### Themes\n");
        for (JsonNode t : output.path("themes")) {
            md.append("- **").append(t.path("theme").asText()).append("** ").append(t.path("observation").asText())
                    .append(" _Reading:_ ").append(t.path("interpretation").asText()).append(" _Limit:_ ")
                    .append(t.path("uncertainty").asText()).append(refs(t.path("source_refs"), byKey, cited)).append('\n');
        }
        md.append("\n### Signals (observed vs inferred)\n| Type | Observed | Inferred | Suggested | Evidence |\n|---|---|---|---|---|\n");
        for (JsonNode s : output.path("signals")) {
            md.append("| ").append(s.path("type").asText()).append(" | ").append(cell(s.path("observed_fact").asText()))
                    .append(" | ").append(cell(s.path("inference").asText())).append(" | ").append(cell(s.path("suggested_action").asText()))
                    .append(" | ").append(cell(refs(s.path("evidence_refs"), byKey, cited).trim())).append(" |\n");
        }
        md.append("\n### Suggested next actions\n");
        int actions = 0;
        for (JsonNode a : output.path("next_actions")) {
            md.append("- [").append(a.path("owner_role").asText()).append("] ").append(a.path("action_type").asText()).append(": ")
                    .append(a.path("description").asText()).append(" (").append(a.path("rationale").asText()).append(")")
                    .append(refs(a.path("evidence_refs"), byKey, cited)).append('\n');
            actions++;
        }
        md.append("\n### Limitations\n");
        output.path("limitations").forEach(l -> md.append("- ").append(l.asText()).append('\n'));
        if (!warnings.isEmpty()) md.append("\n### Reviewer notes\n").append(String.join("\n", warnings.stream().map(w -> "- " + w).toList())).append('\n');

        writer.write(ctx, "A12", "ENGAGEMENT_SUMMARY", "A12 Engagement Intelligence Digest — " + opp, md.toString(), cited);
        return new Result(1, "A12 digest for " + opp + ": " + metrics.get("engagements_total") + " engagement(s), "
                + metrics.get("room_events_total") + " room event(s), " + output.path("signals").size() + " signal(s), "
                + actions + " suggested action(s).", warnings);
    }

    /** The metrics recomputed from the pack (the analytics of record for this run). */
    static Map<String, Long> sourceMetrics(RunContext ctx) {
        long total = 0, completed = 0, upcoming = 0, moved = 0, open = 0, events = 0, questions = 0, openQ = 0;
        for (ContextItem e : ctx.pack().itemsFrom("ENGAGEMENTS")) {
            total++;
            String s = String.valueOf(e.data().get("status"));
            if ("COMPLETED".equals(s)) completed++;
            else if ("PLANNED".equals(s) || "SCHEDULED".equals(s)) upcoming++;
            else if ("RESCHEDULED".equals(s) || "CANCELLED".equals(s)) moved++;
            if (e.data().get("outcomes") instanceof List<?> outcomes) {
                for (Object o : outcomes) if (o instanceof Map<?, ?> m && "OPEN".equals(m.get("status"))) open++;
            }
        }
        for (ContextItem a : ctx.pack().itemsFrom("ROOM_ACTIVITY")) {
            if (a.data().get("events") instanceof Number n) events += n.longValue();
        }
        for (ContextItem q : ctx.pack().itemsFrom("ROOM_QUESTIONS")) {
            questions++;
            if (!Boolean.TRUE.equals(q.data().get("answered"))) openQ++;
        }
        Map<String, Long> m = new LinkedHashMap<>();
        m.put("engagements_total", total);
        m.put("engagements_completed", completed);
        m.put("engagements_upcoming", upcoming);
        m.put("engagements_rescheduled_or_cancelled", moved);
        m.put("room_events_total", events);
        m.put("room_questions_total", questions);
        m.put("room_questions_open", openQ);
        m.put("open_outcomes", open);
        return m;
    }

    private static String refs(JsonNode keys, Map<String, ContextItem> byKey, Set<String> cited) {
        List<String> r = new ArrayList<>();
        for (JsonNode k : keys) {
            ContextItem i = byKey.get(k.asText());
            if (i == null) continue;
            cited.add(i.key());
            r.add(i.ref());
        }
        return r.isEmpty() ? "" : " [" + String.join(", ", r) + "]";
    }

    private static String cell(String s) {
        return s == null ? "" : s.replace("|", "/").replace("\n", " ");
    }
}
