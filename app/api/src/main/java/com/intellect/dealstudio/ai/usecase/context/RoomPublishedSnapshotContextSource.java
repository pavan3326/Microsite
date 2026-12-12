package com.intellect.dealstudio.ai.usecase.context;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;

/**
 * ROOM_PUBLISHED_SNAPSHOT: the PUBLISHED live snapshot of exactly one Deal Room (DS_ROOM_SNAPSHOT at the room's
 * LIVE_VERSION), split into citable blocks. Added for the Deal Room Concierge (PC-01..PC-09) on branch
 * feat/ai-usecases-delivery, 12-Dec-2026.
 *
 * Isolation rules (PC-08; spec v0.2 section 01 "Deal Room uses only the published, prospect-specific snapshot; no
 * internal battlecards, draft pricing or other customer data"; AI-48 "enforce audience and room isolation ...
 * no cross-room context"; BR-06 "revoke access on expiry"):
 *   - scope type must be ROOM and the room is the one in {@code scopeRef}; any other scope returns nothing;
 *   - only a LIVE room is read (a DRAFT or CLOSED room returns nothing, so the concierge abstains);
 *   - only the PUBLISHED version the room points at; never a queued version, never the bid or the Knowledge Book;
 *   - the snapshot already holds only signed-off, client-safe text (see RoomPublisher), and nothing else is joined.
 * Blocks: one HOME item (welcome / understanding text), one per published requirement answer, journey and feature.
 * Provenance id is "roomId/vVERSION/kind:ref" on DS_ROOM_SNAPSHOT, so every citation names the exact version.
 */
@Component
public class RoomPublishedSnapshotContextSource implements ContextSource {

    private final DeliveryContextDao dao;
    private final ObjectMapper json;

    public RoomPublishedSnapshotContextSource(DeliveryContextDao dao, ObjectMapper json) {
        this.dao = dao;
        this.json = json;
    }

    @Override
    public String code() {
        return "ROOM_PUBLISHED_SNAPSHOT";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (!"ROOM".equals(scope.scopeType()) || scope.scopeRef() == null) return List.of();
        Optional<Map<String, Object>> room = dao.room(scope.scopeRef());
        if (room.isEmpty() || !"LIVE".equals(room.get().get("status")) || room.get().get("liveVersion") == null) {
            return List.of();
        }
        long roomId = ((Number) room.get().get("roomId")).longValue();
        long version = ((Number) room.get().get("liveVersion")).longValue();
        Optional<String> raw = dao.publishedSnapshot(roomId, version);
        if (raw.isEmpty() || raw.get() == null) return List.of();
        JsonNode content;
        try {
            content = json.readTree(raw.get());
        } catch (Exception e) {
            return List.of();
        }
        String roomRef = scope.scopeRef();
        String base = roomId + "/v" + version + "/";
        List<ContextItem> out = new ArrayList<>();
        int[] n = {0};

        JsonNode home = content.path("home");
        StringBuilder homeText = new StringBuilder();
        collectText(home.path("understanding"), homeText);
        collectText(home.path("lead").path("note"), homeText);
        if (homeText.length() > 0) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("block", "HOME");
            d.put("title", "Welcome and our understanding");
            d.put("text", homeText.toString().trim());
            add(out, n, base + "home", roomRef + " v" + version + " / Home", d);
        }
        for (JsonNode r : content.path("requirements")) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("block", "REQUIREMENT");
            d.put("ref", r.path("ref").asText());
            d.put("section", r.path("section").path("name").asText(""));
            d.put("requirement", r.path("requirement").asText(""));
            d.put("answer", r.path("answer").asText(""));
            d.put("label", r.path("label").asText(""));
            if (r.has("planned")) d.put("plannedMonth", r.path("planned").path("month").asText());
            add(out, n, base + "req:" + r.path("ref").asText(), roomRef + " v" + version + " / Requirement " + r.path("ref").asText(), d);
        }
        for (JsonNode j : content.path("journeys")) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("block", "JOURNEY");
            d.put("ref", j.path("id").asText());
            d.put("title", j.path("title").asText(""));
            d.put("outcome", j.path("outcome").asText(""));
            d.put("who", j.path("who").asText(""));
            List<String> steps = new ArrayList<>();
            j.path("steps").forEach(s -> steps.add(s.asText()));
            d.put("steps", steps);
            add(out, n, base + "journey:" + j.path("id").asText(), roomRef + " v" + version + " / Journey " + j.path("title").asText(""), d);
        }
        for (JsonNode f : content.path("features")) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("block", "FEATURE");
            d.put("ref", f.path("id").asText(""));
            d.put("title", f.path("name").asText(f.path("title").asText("")));
            d.put("text", f.path("summary").asText(f.path("description").asText("")));
            add(out, n, base + "feature:" + f.path("id").asText(""), roomRef + " v" + version + " / Feature " + d.get("title"), d);
        }
        return out;
    }

    private void add(List<ContextItem> out, int[] n, String id, String locator, Map<String, Object> d) {
        n[0]++;
        out.add(new ContextItem(code() + "#" + n[0], code(), "DS_ROOM_SNAPSHOT", id, locator, d));
    }

    private static void collectText(JsonNode node, StringBuilder sb) {
        if (node == null || node.isMissingNode() || node.isNull()) return;
        if (node.isTextual()) {
            sb.append(node.asText()).append(' ');
        } else if (node.isContainerNode()) {
            node.forEach(c -> collectText(c, sb));
        }
    }
}
