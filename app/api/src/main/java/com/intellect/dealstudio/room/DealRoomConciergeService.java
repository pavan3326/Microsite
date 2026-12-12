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
 *
 * <p>11-Dec-2026 security fixes:
 * <ul>
 *   <li>Prompt echo: when no live model answered (no key, or the live call failed and the provider fell back), the
 *       fixture "summary" is our own instruction text ("[CONCIERGE / local-deterministic-synthesiser] Answer the
 *       prospect question strictly using ONLY ..."), and it was returned to the prospect as the answer. The guest now
 *       only ever gets a live model answer or an answer assembled from this room's own published excerpts; a fixture
 *       result is never shown.</li>
 *   <li>Cross-room milestones: the opportunity defaulted to OPP-2027-014 and ROOM-1001 always read it, so one room's
 *       milestones could surface in another room. Milestones now come only from the opportunity this room is itself
 *       linked to (DS_ROOM_ROOM.OPP_REF); a room with no link gets none.</li>
 *   <li>A question the published content does not answer gets a plain "can't answer from this room" reply with the
 *       escalate option, and no internal wording.</li>
 * </ul>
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

        // Index CLIENT_SHAREABLE engagement milestones for this room's own opportunity ONLY.
        // rooms.room(auth, roomId) above has already proved the guest's seat belongs to this room ref, so the row
        // looked up here is the guest's own room.
        RoomDao.RoomRow ownRoom = roomDao.room(roomId).orElse(null);
        if (ownRoom != null && ownRoom.title() != null && !ownRoom.title().isBlank()) {
            corpus.add(Map.of("sourceType", "PUBLISHED_ROOM", "ref", ownRoom.ref(), "text", ownRoom.title() + " — " + ownRoom.bank()));
        }
        // 11-Dec-2026: no hard-coded OPP-2027-014 / ROOM-1001 fallback; no link means no milestones.
        String oppRef = ownRoom == null ? null : roomDao.opportunityRef(ownRoom.roomId()).orElse(null);
        if (oppRef != null) {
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
        boolean liveAnswered = false;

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
            String excerptAnswer = "Based on the published materials in this Deal Room: " + contextBuilder.toString().trim();
            answer = excerptAnswer;
            if (modelProvider.isLiveModelConfigured()) {
                AiModelProvider.ModelSynthesisResult res = modelProvider.synthesise(
                        AiModelProvider.TaskTier.SYNTHESIS, "CONCIERGE",
                        "Answer the prospect question strictly using ONLY these published Deal Room excerpts: " + cleanQuestion,
                        Map.of("excerpts", contextBuilder.toString()));
                // 11-Dec-2026: a fixture result (live call failed and the provider fell back) carries our prompt text
                // as its summary. Only a genuine live answer is shown; otherwise the excerpt answer above stands.
                if (res != null && !res.fixtureMode() && res.summary() != null && !res.summary().isBlank()) {
                    answer = res.summary();
                    liveAnswered = true;
                }
            }
        } else {
            grounded = false;
            knowledgeGap = true;
            // 11-Dec-2026: plain refusal with the escalate option; nothing internal, no echo of our instructions.
            answer = "I can't answer that from the content shared in this room. Would you like to ask the Intellect team? "
                    + "Use \"Ask the Intellect team\" below and they will reply here.";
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
        // 11-Dec-2026: report what actually produced the answer, not whether a key is configured.
        result.put("providerMode", liveAnswered ? "LIVE_HTTP_LLM" : "GROUNDED_LOCAL_SYNTHESIS");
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
