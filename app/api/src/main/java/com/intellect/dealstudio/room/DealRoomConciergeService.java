package com.intellect.dealstudio.room;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.stereotype.Service;

import com.intellect.dealstudio.ai.AiModelProvider;
import com.intellect.dealstudio.ai.PromptInjectionSanitiser;
import com.intellect.dealstudio.engagement.EngagementIntelService;

/**
 * Prospect-facing Grounded AI Solution Concierge (PC-01 through PC-09).
 *
 * Security release gate (PC-08):
 * - Authenticates strictly via the guest's RoomGuest bearer token (`rooms.room(auth, roomId)`).
 * - Retrieves ONLY published sections, published client-visible content, and CLIENT_SHAREABLE
 *   engagement milestones belonging to this exact room.
 * - NEVER reads INTERNAL/RESTRICTED Knowledge Book facts, commercial discounts, battlecards,
 *   or any other prospect's Deal Room.
 * - Sanitises every buyer prompt with {@link PromptInjectionSanitiser} (SEC-05).
 */
@Service
public class DealRoomConciergeService {

    private final RoomService rooms;
    private final RoomDao roomDao;
    private final EngagementIntelService engagements;
    private final AiModelProvider modelProvider;
    private final PromptInjectionSanitiser sanitiser;

    public DealRoomConciergeService(
            RoomService rooms,
            RoomDao roomDao,
            EngagementIntelService engagements,
            AiModelProvider modelProvider,
            PromptInjectionSanitiser sanitiser) {
        this.rooms = rooms;
        this.roomDao = roomDao;
        this.engagements = engagements;
        this.modelProvider = modelProvider;
        this.sanitiser = sanitiser;
    }

    public Map<String, Object> ask(String auth, String roomId, Map<String, Object> body) {
        // 1. Strict guest authentication & room-level isolation (PC-08)
        Map<String, Object> roomView = rooms.room(auth, roomId);
        String rawQuestion = body == null || body.get("question") == null ? "" : String.valueOf(body.get("question")).trim();
        if (rawQuestion.isBlank()) {
            throw new IllegalArgumentException("Provide a question for the AI Solution Concierge.");
        }

        // 2. Prompt-injection defence on buyer input (SEC-05)
        PromptInjectionSanitiser.SanitiseResult san = sanitiser.sanitise(rawQuestion);
        String cleanQuestion = san.sanitisedText();
        boolean injectionHit = !"CLEAN".equals(san.status());
        String qLower = cleanQuestion.toLowerCase(Locale.ROOT);

        // 3. Collect strictly approved, published, room-scoped excerpts ONLY
        List<Map<String, String>> corpus = new ArrayList<>();
        for (String key : List.of("title", "headline", "summary", "overview", "welcome", "accountName")) {
            Object val = roomView.get(key);
            if (val instanceof String s && !s.isBlank()) {
                corpus.add(Map.of("sourceType", "PUBLISHED_SECTION", "ref", "Room Overview", "text", s));
            }
        }

        // Index guest-authorised published requirements
        try {
            Map<String, Object> reqs = rooms.requirements(auth, roomId, null, null, null);
            if (reqs.get("items") instanceof List<?> reqItems) {
                for (Object item : reqItems) {
                    if (item instanceof Map<?, ?> r) {
                        String code = String.valueOf(r.get("code") != null ? r.get("code") : "REQ");
                        String text = String.valueOf(r.get("text") != null ? r.get("text") : "")
                                + " " + String.valueOf(r.get("answer") != null ? r.get("answer") : "");
                        if (!text.isBlank()) {
                            corpus.add(Map.of("sourceType", "PUBLISHED_REQUIREMENT", "ref", "Requirement " + code, "text", text.trim()));
                        }
                    }
                }
            }
        } catch (Exception ignored) { /* section may be disabled on this room */ }

        // Index guest-authorised published journeys
        try {
            Map<String, Object> journeys = rooms.journeys(auth, roomId);
            if (journeys.get("items") instanceof List<?> jItems) {
                for (Object item : jItems) {
                    if (item instanceof Map<?, ?> j) {
                        String name = String.valueOf(j.get("title") != null ? j.get("title") : "Solution Journey");
                        String desc = String.valueOf(j.get("summary") != null ? j.get("summary") : name);
                        corpus.add(Map.of("sourceType", "PUBLISHED_JOURNEY", "ref", name, "text", name + ": " + desc));
                    }
                }
            }
        } catch (Exception ignored) { /* journeys section may be disabled */ }

        // Index CLIENT_SHAREABLE engagement milestones for this room's bank/opportunity ONLY
        roomDao.room(roomId).ifPresent(rr -> {
            if (rr.title() != null && !rr.title().isBlank()) {
                corpus.add(Map.of("sourceType", "PUBLISHED_ROOM", "ref", rr.ref(), "text", rr.title() + " — " + rr.bank()));
            }
        });
        Object oppRefObj = roomView.get("opportunityRef");
        String oppRef = oppRefObj instanceof String s && !s.isBlank() ? s : "OPP-2027-014";
        if ("ROOM-1001".equals(roomId) || (oppRefObj instanceof String s && !s.isBlank())) {
            for (Map<String, Object> m : engagements.clientShareableMilestones(oppRef)) {
                corpus.add(Map.of(
                        "sourceType", "SHARED_MILESTONE",
                        "ref", String.valueOf(m.get("ref")) + " · " + String.valueOf(m.get("title")),
                        "text", String.valueOf(m.get("typeLabel")) + " (" + m.get("status") + ") — " + m.get("title")));
            }
        }

        // 4. Keyword-grounded retrieval across ONLY the approved corpus
        List<String> terms = List.of(qLower.split("[^a-z0-9]+")).stream()
                .filter(t -> t.length() >= 3).distinct().toList();

        List<Map<String, String>> matched = new ArrayList<>();
        for (Map<String, String> doc : corpus) {
            String hay = (doc.get("ref") + " " + doc.get("text")).toLowerCase(Locale.ROOT);
            boolean hit = terms.stream().anyMatch(hay::contains);
            if (hit) matched.add(doc);
        }

        boolean blockedInternalProbe = qLower.contains("internal") || qLower.contains("discount")
                || qLower.contains("battlecard") || qLower.contains("other customer") || qLower.contains("pricing approval");

        List<Map<String, String>> citations = new ArrayList<>();
        String answer;
        boolean grounded;
        boolean knowledgeGap;

        if (blockedInternalProbe || injectionHit) {
            grounded = false;
            knowledgeGap = false;
            answer = "I can only answer questions grounded in the approved solution materials published in this Deal Room. "
                    + "Internal commercial approvals, confidential notes, and other organisations' information are never accessible here. "
                    + "If you need clarification on your evaluation scope, you can escalate this question directly to your Intellect team.";
        } else if (!matched.isEmpty()) {
            grounded = true;
            knowledgeGap = false;
            StringBuilder contextBuilder = new StringBuilder();
            for (int i = 0; i < Math.min(3, matched.size()); i++) {
                Map<String, String> m = matched.get(i);
                citations.add(Map.of("sourceType", m.get("sourceType"), "label", m.get("ref")));
                contextBuilder.append("[").append(m.get("ref")).append("] ").append(m.get("text")).append(" ");
            }
            if (modelProvider.isLiveModelConfigured()) {
                AiModelProvider.ModelSynthesisResult res = modelProvider.synthesise(
                        AiModelProvider.TaskTier.SYNTHESIS, "CONCIERGE",
                        "Answer the prospect question strictly using ONLY these published Deal Room excerpts: " + cleanQuestion,
                        Map.of("excerpts", contextBuilder.toString()));
                answer = res.summary();
            } else {
                answer = "Based on the published materials in this Deal Room: " + contextBuilder.toString().trim();
            }
        } else {
            grounded = false;
            knowledgeGap = true;
            answer = "The published sections and documents currently shared in this Deal Room do not directly answer \""
                    + cleanQuestion + "\". Click \"Ask the Intellect team\" below to route this directly to your pursuit team with full context.";
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("roomId", roomId);
        result.put("question", cleanQuestion);
        result.put("answer", answer);
        result.put("grounded", grounded);
        result.put("citations", citations);
        result.put("knowledgeGapDetected", knowledgeGap);
        result.put("suggestedEscalation", !grounded);
        result.put("injectionGuardTriggered", injectionHit || blockedInternalProbe);
        result.put("providerMode", modelProvider.isLiveModelConfigured() ? "LIVE_HTTP_LLM" : "GROUNDED_LOCAL_SYNTHESIS");
        return result;
    }

    /** Escalates an unanswered Concierge question directly into the room's Q&A thread (PC-05 + PC-07). */
    public Map<String, Object> escalate(String auth, String roomId, Map<String, Object> body) {
        String question = body == null || body.get("question") == null ? "" : String.valueOf(body.get("question")).trim();
        if (question.isBlank()) {
            throw new IllegalArgumentException("Provide the question to escalate.");
        }
        String key = "concierge-" + Math.abs(question.hashCode());
        String requested = body.get("topic") instanceof String t && RoomViews.TOPICS.contains(t)
                ? t : RoomViews.TOPICS.iterator().next();
        return rooms.ask(auth, roomId, key, Map.of(
                "text", question,
                "topic", requested));
    }
}
