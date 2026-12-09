package com.intellect.dealstudio.sandbox;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

/**
 * Internal-only sandbox request and lifecycle state. It deliberately does not provision infrastructure.
 *
 * <p>9 Dec 2026: we no longer open the "pursuit" document before a room check. The pursuit rooms and their access rows
 * (DS_WF_RESOURCE) now come from the pursuit tables and their demo migration, so there is nothing to make sure of.
 */
@Service
public class SandboxService {
    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() { };
    private static final List<Map<String, Object>> CHECKS = List.of(
            Map.of("key", "scope", "label", "Requested scope and feature flags confirmed"),
            Map.of("key", "identity", "label", "Named access and identity route reviewed"),
            Map.of("key", "data", "label", "Synthetic data pack and residency reviewed"),
            Map.of("key", "security", "label", "Security controls and expiry reviewed"),
            Map.of("key", "day0", "label", "Day-0 owner, handover and support path agreed"));

    private final WorkflowStore store;
    private final WorkflowGate gate;
    private final ObjectMapper json;
    private final Clock clock;

    public SandboxService(WorkflowStore store, WorkflowGate gate, ObjectMapper json, Clock clock) {
        this.store = store; this.gate = gate; this.json = json; this.clock = clock;
    }

    public Map<String, Object> list(Caller caller) {
        Set<String> roles = requireAny(caller, "DS-SEL-07", "DS-SBX-02", "DS-SBX-03");
        // 9 Dec 2026: the sandbox owner reads the queue for their line (screen policy DS-SBX-02, SBO Read); the
        // resource check below keeps them to their own product line. Before, they were refused outright.
        if (roles.stream().noneMatch(Set.of("SEL", "OPS", "SBO")::contains)) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Your role cannot access this sandbox queue.");
        }
        return Map.of("items", requests().stream().filter(r -> visible(caller, r)).map(r -> withAccess(r, caller)).toList(),
                "day0Checklist", CHECKS, "monthlyCostPerDay", 17.4);
    }

    @Transactional
    public Map<String, Object> create(Caller caller, String key, Map<String, Object> body) {
        gate.require(caller, "DS-SEL-07"); gate.role(caller, "SEL");
        if (key == null || key.isBlank()) throw new ApiException(ErrorCode.VAL_REQ, "An Idempotency-Key is required.", "Idempotency-Key");
        String selectedRoom = text(body.get("roomId"));
        if (!blank(selectedRoom)) gate.resource(caller, Map.of("roomId", selectedRoom));
        return store.idempotent(caller, key, "sandbox.request.create", body, () -> {
            String roomId = text(body.get("roomId")), roomName = text(body.get("roomName")), region = text(body.get("region"));
            List<String> features = strings(body.get("selectedFeatures"));
            int days = integer(body.get("requestedDays"));
            List<String> entities = strings(body.get("entities"));
            if (blank(roomId) || blank(roomName) || blank(region) || features.isEmpty()) {
                fail(ErrorCode.VAL_REQ, "A room, selected feature scope and region are required.");
            }
            if (!(body.get("requestedDays") instanceof Number n) || n.doubleValue() != days || days < 1 || days > 90) {
                fail(ErrorCode.VAL_RANGE, "Request between 1 and 90 days.", "requestedDays");
            }
            if (entities.isEmpty() || entities.stream().anyMatch(String::isBlank)) {
                fail(ErrorCode.VAL_REQ, "Add at least one legal entity for the shared workspace.", "entities");
            }
            Instant now = clock.instant();
            String timestamp = Long.toString(now.toEpochMilli());
            Map<String, Object> created = new LinkedHashMap<>();
            created.put("id", "SBX-" + timestamp.substring(Math.max(0, timestamp.length() - 6)));
            created.put("version", 1); created.put("roomId", roomId); created.put("roomName", roomName);
            created.put("selectedFeatures", features); created.put("region", region); created.put("requestedDays", days);
            created.put("entities", entities.stream().map(String::trim).toList()); created.put("sharedMultiEntity", entities.size() > 1);
            if (body.get("day0Target") instanceof String target && !target.isBlank()) created.put("day0Target", target);
            if (body.get("notes") instanceof String notes && !notes.isBlank()) created.put("notes", notes.trim());
            created.put("status", "requested"); created.put("requestedBy", caller.displayName());
            created.put("requestedAt", now.toString()); created.put("expiresAt", now.plusSeconds(days * 86400L).toString());
            created.put("readiness", List.of()); created.put("internalOnly", true); created.put("access", access(caller));
            ArrayList<Map<String, Object>> next = new ArrayList<>(requests()); next.add(0, created); save(next);
            store.changed(caller, "sandbox.request.created", "SANDBOX_REQUEST", text(created.get("id")),
                    Map.of("roomId", roomId, "requestedDays", days));
            return created;
        });
    }

    @Transactional
    public Map<String, Object> lifecycle(Caller caller, String id, String action, String ifMatch, Map<String, Object> body) {
        String screen = Set.of("extend", "expire", "reclaim").contains(action) ? "DS-SBX-03" : "DS-SBX-02";
        gate.require(caller, screen);
        if (Set.of("claim", "mark-failed", "retry", "extend", "expire", "reclaim", "day0-check").contains(action)) {
            gate.role(caller, "OPS");
        }
        Map<String, Object> row = find(id); gate.resource(caller, row); gate.version(ifMatch, row);
        String status = text(row.get("status"));
        String expiresAt = text(row.get("expiresAt"));
        int days = integer(row.get("requestedDays"));
        List<Map<String, Object>> readiness = new ArrayList<>(maps(row.get("readiness")));
        String note = text(body.get("note")).trim();
        switch (action) {
            case "claim" -> {
                if (!Set.of("requested", "queued").contains(status)) lifecycleState("Only a new request can be claimed.");
                status = "in-progress";
            }
            case "mark-failed" -> {
                if (!"in-progress".equals(status)) lifecycleState("Only active internal work can be marked failed.");
                status = "failed";
            }
            case "retry" -> {
                if (!"failed".equals(status)) lifecycleState("Retry is available only after an internal failure is recorded.");
                status = "in-progress";
            }
            case "extend" -> {
                if (!Set.of("ready", "awaiting-readiness").contains(status)) lifecycleState("Only active workspaces can be extended.");
                if (days >= 90) fail(ErrorCode.VAL_RANGE, "Lifetime is already at the 90-day cap.");
                int requested = body.get("days") instanceof Number n ? (int) Math.floor(n.doubleValue() + 0.5) : 30;
                int extension = Math.min(30, Math.max(1, requested));
                extension = Math.min(extension, 90 - days);
                if (extension < 1) fail(ErrorCode.VAL_RANGE, "Lifetime is already at the 90-day cap.");
                try { expiresAt = java.time.Instant.parse(expiresAt).plusSeconds(extension * 86400L).toString(); }
                catch (RuntimeException e) { fail(ErrorCode.VAL_FMT, "The sandbox expiry timestamp is invalid."); }
                days += extension;
            }
            case "expire" -> {
                if ("reclaimed".equals(status)) lifecycleState("A reclaimed workspace cannot be expired.");
                status = "expired";
            }
            case "reclaim" -> {
                if (!Set.of("expired", "failed").contains(status)) lifecycleState("Reclaim follows expiry or failed internal setup.");
                status = "reclaimed";
            }
            case "day0-check" -> {
                Map<String, Object> check = CHECKS.stream().filter(c -> c.get("key").equals(body.get("readinessKey"))).findFirst().orElse(null);
                if (check == null || !(body.get("passed") instanceof Boolean)) fail(ErrorCode.VAL_REQ, "Choose a checklist item and record pass or gap.");
                readiness.removeIf(c -> check.get("key").equals(c.get("key")));
                Map<String, Object> recorded = new LinkedHashMap<>(check);
                recorded.put("passed", body.get("passed")); recorded.put("checkedAt", clock.instant().toString());
                recorded.put("checkedBy", caller.displayName());
                if (!note.isBlank()) recorded.put("note", note);
                readiness.add(recorded);
                status = complete(readiness) ? "ready" : "awaiting-readiness";
            }
            default -> fail(ErrorCode.VAL_RANGE, "That lifecycle action is not supported.");
        }
        Map<String, Object> updated = new LinkedHashMap<>(row);
        updated.put("version", integer(row.get("version")) + 1); updated.put("status", status);
        updated.put("expiresAt", expiresAt); updated.put("requestedDays", days); updated.put("readiness", readiness);
        if (!note.isBlank()) updated.put("lifecycleNote", note);
        replace(updated);
        store.changed(caller, "sandbox.lifecycle." + action, "SANDBOX_REQUEST", id,
                Map.of("status", status, "version", updated.get("version")));
        return withAccess(updated, caller);
    }

    private List<Map<String, Object>> requests() { return maps(store.read("sandbox", () -> loadSeed()).get("items")); }
    private boolean visible(Caller caller, Map<String, Object> request) {
        try { gate.resource(caller, request); return true; }
        catch (ApiException e) {
            if (Set.of(ErrorCode.NO_PERMISSION, ErrorCode.OUT_OF_SCOPE, ErrorCode.NOT_ON_DEAL_TEAM, ErrorCode.NOT_FOUND)
                    .contains(e.code())) return false;
            throw e;
        }
    }
    private void save(List<Map<String, Object>> values) { store.save("sandbox", Map.of("items", values)); }
    private Map<String, Object> find(String id) {
        return requests().stream().filter(r -> id.equals(r.get("id"))).findFirst()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Sandbox request not found."));
    }
    private void replace(Map<String, Object> row) {
        List<Map<String, Object>> next = new ArrayList<>(requests());
        next.replaceAll(r -> row.get("id").equals(r.get("id")) ? row : r); save(next);
    }
    private Map<String, Object> loadSeed() {
        try { return json.readValue(new ClassPathResource("workflow-sandbox.json").getInputStream(), MAP_TYPE); }
        catch (Exception e) { throw new IllegalStateException("Could not load workflow seed workflow-sandbox.json", e); }
    }
    private Set<String> requireAny(Caller caller, String... screens) {
        ApiException refusal = null;
        for (String screen : screens) {
            try { return gate.require(caller, screen); }
            catch (ApiException e) {
                if (e.code() != ErrorCode.SCREEN_NOT_ALLOWED) throw e;
                refusal = e;
            }
        }
        throw refusal == null ? new ApiException(ErrorCode.SCREEN_NOT_ALLOWED, "Your role cannot access this sandbox workspace.") : refusal;
    }
    private static Map<String, Object> access(Caller c) {
        boolean ops = c.roles().contains("OPS");
        return Map.of("operate", ops, "extend", ops, "viewCost", ops);
    }
    private Map<String, Object> withAccess(Map<String, Object> row, Caller c) {
        Map<String, Object> result = new LinkedHashMap<>(row); result.put("access", access(c)); return result;
    }
    static boolean complete(List<Map<String, Object>> readiness) {
        return CHECKS.stream().allMatch(check -> readiness.stream().anyMatch(r ->
                check.get("key").equals(r.get("key")) && Boolean.TRUE.equals(r.get("passed"))));
    }
    private static void lifecycleState(String message) { fail(ErrorCode.LIFECYCLE_STATE, message); }
    private static void fail(ErrorCode code, String message) { throw new ApiException(code, message); }
    private static void fail(ErrorCode code, String message, String field) { throw new ApiException(code, message, field); }
    private static String text(Object o) { return o instanceof String s ? s : ""; }
    private static boolean blank(String s) { return s == null || s.isBlank(); }
    private static int integer(Object o) { return o instanceof Number n ? n.intValue() : 0; }
    private static List<String> strings(Object o) {
        if (!(o instanceof List<?> list)) return List.of();
        return list.stream().filter(String.class::isInstance).map(String.class::cast).toList();
    }
    private static List<Map<String, Object>> maps(Object o) {
        if (!(o instanceof List<?> list)) return List.of();
        return list.stream().filter(Map.class::isInstance).map(SandboxService::cast).toList();
    }
    @SuppressWarnings("unchecked") private static Map<String, Object> cast(Object o) { return (Map<String, Object>) o; }
}
