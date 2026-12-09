package com.intellect.dealstudio.engagement;

import java.io.IOException;
import java.io.InputStream;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.core.io.ResourceLoader;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

/** Engagement projections over the live pursuit document plus explicitly seeded demo signals. */
@Service
public class EngagementService {
    private static final String PURSUIT_DOC = "pursuit";
    private static final String ENGAGEMENT_DOC = "engagement";
    private static final String TELEMETRY_DOC = "room_telemetry";
    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() { };
    private static final List<String> STAGES = List.of("P0", "P1", "P2", "P3", "P4", "P5");
    private static final List<String> SECTION_NAMES = List.of(
            "Executive overview", "How it works", "Requirements fit", "Security & hosting", "Commercial proposal");
    private static final List<Map<String, Object>> DEMO_EVENTS = List.of(
            event("EV-AH-01", "section_visit", "Requirements fit", "2027-01-11T09:15:00Z", "Harriet Cole"),
            event("EV-AH-02", "click", "Opened the UK hosting comparison", "2027-01-11T09:13:00Z", "Harriet Cole"),
            event("EV-AH-03", "download", "Downloaded the evaluation brief", "2027-01-10T16:42:00Z", "Priyanka Shah"),
            event("EV-AH-04", "section_visit", "Security & hosting", "2027-01-10T16:38:00Z", "Priyanka Shah"),
            event("EV-AH-05", "click", "Opened the delivery plan", "2027-01-09T11:10:00Z", "Jonathan Reeve"));
    private static final List<Map<String, Object>> QUESTION_SEEDS = List.of(
            map("id", "Q-AH-01", "question", "Can the family office team see the same suitability trail as the relationship manager?",
                    "askedBy", "Harriet Cole", "askedAt", "2027-01-11T09:18:00Z", "status", "open", "roomId", "RM-AH-2027"),
            map("id", "Q-MW-01", "question", "Which Swiss hosting region will hold the mobile mandate data?",
                    "askedBy", "Lukas Weber", "askedAt", "2027-01-10T16:22:00Z", "status", "drafted", "roomId", "RM-MW-2027"));
    private static final List<Map<String, Object>> ACTION_SEEDS = List.of(
            map("id", "ACT-AH-01", "text", "Send the family onboarding walkthrough", "dueDate", "2027-01-11", "status", "overdue", "roomId", "RM-AH-2027"),
            map("id", "ACT-AH-02", "text", "Book a commercial review with the sponsor", "dueDate", "2027-01-13", "status", "open", "roomId", "RM-AH-2027"),
            map("id", "ACT-MW-01", "text", "Resolve the room copy check and re-share", "dueDate", "2027-01-12", "status", "open", "roomId", "RM-MW-2027"),
            map("id", "ACT-CB-01", "text", "Confirm discovery attendees and success measures", "dueDate", "2027-01-14", "status", "open", "accountContains", "Caledonian"));

    private final WorkflowStore store;
    private final WorkflowGate gate;
    private final ObjectMapper json;
    private final ResourceLoader resources;
    private final Clock clock;

    public EngagementService(WorkflowStore store, WorkflowGate gate, ObjectMapper json, ResourceLoader resources, Clock clock) {
        this.store = store;
        this.gate = gate;
        this.json = json;
        this.resources = resources;
        this.clock = clock;
    }

    public Map<String, Object> workspace(Caller caller) {
        gate.require(caller, "DS-SEL-02");
        return buildWorkspace(caller);
    }

    public Map<String, Object> prospect(Caller caller, String opportunityRef) {
        gate.require(caller, "DS-SEL-09");
        Map<String, Object> opportunity = opportunities().stream()
                .filter(row -> opportunityRef.equals(text(row.get("ref"))))
                .filter(row -> readable(caller, row))
                .findFirst().orElseThrow(() -> notFound("We could not find that pursuit."));
        Map<String, Object> room = readableRoomFor(caller, opportunity);
        return buildIntelligence(opportunity, room);
    }

    public Map<String, Object> pipeline(Caller caller) {
        gate.require(caller, "DS-LDR-01");
        Map<String, Object> workspace = buildWorkspace(caller);
        List<Map<String, Object>> open = maps(workspace.get("items")).stream()
                .filter(row -> "open".equals(row.get("outcome"))).toList();
        List<Map<String, Object>> stages = STAGES.stream().map(stage -> {
            List<Map<String, Object>> inStage = open.stream().filter(row -> stage.equals(row.get("stage"))).toList();
            return map("stage", stage, "count", inStage.size(), "value",
                    inStage.stream().mapToDouble(row -> number(row.get("estRevenue"))).sum());
        }).toList();
        List<Map<String, Object>> distribution = List.of("active", "warming", "quiet").stream()
                .map(label -> map("label", label, "count", open.stream()
                        .filter(row -> label.equals(level((int) number(row.get("engagementScore"))))).count()))
                .map(row -> map("label", row.get("label"), "count", ((Number) row.get("count")).intValue())).toList();
        List<Map<String, Object>> visibleRooms = rooms().stream().filter(room -> readable(caller, room)).toList();
        int activeRooms = (int) visibleRooms.stream().filter(room -> "published".equals(room.get("status")))
                .filter(room -> {
                    if (blank(room.get("expiresAt"))) return true;
                    Instant expiresAt = parseInstant(room.get("expiresAt"));
                    return expiresAt != null && expiresAt.isAfter(clock.instant());
                }).count();
        return map("stages", stages, "engagement", distribution, "alerts", buildAlerts(workspace),
                "totalOpenValue", open.stream().mapToDouble(row -> number(row.get("estRevenue"))).sum(),
                "activeRooms", activeRooms);
    }

    public Map<String, Object> learning(Caller caller) {
        gate.require(caller, "DS-LDR-02");
        List<Map<String, Object>> lessons = new ArrayList<>(lessons().stream()
                .filter(lesson -> lessonReadable(caller, lesson)).toList());
        Set<String> known = lessons.stream().map(row -> text(row.get("accountName"))).collect(java.util.stream.Collectors.toSet());
        for (Map<String, Object> opportunity : opportunities()) {
            if (!isClosed(opportunity) || !readable(caller, opportunity) || known.contains(text(opportunity.get("accountName")))) continue;
            lessons.add(lessonFromOpportunity(opportunity));
            known.add(text(opportunity.get("accountName")));
        }
        int won = (int) lessons.stream().filter(row -> "won".equals(row.get("outcome"))).count();
        int lost = (int) lessons.stream().filter(row -> "lost".equals(row.get("outcome"))).count();
        return map("summary", map("won", won, "lost", lost,
                "winRate", won + lost == 0 ? 0 : (int) Math.round((double) won / (won + lost) * 100)), "lessons", lessons);
    }

    @Transactional
    public Map<String, Object> recordLearningAction(Caller caller, String lessonId, String ifMatch, Map<String, Object> body) {
        gate.require(caller, "DS-LDR-02");
        gate.role(caller, "SOP");
        String destination = text(body.get("destination"));
        String note = text(body.get("note")).trim();
        if (!Set.of("template", "answer-library", "playbook").contains(destination) || note.length() < 4) {
            throw new ApiException(ErrorCode.VAL_REQ, "Choose a destination and add a short action note.");
        }

        Map<String, Object> state = learningState();
        List<Map<String, Object>> current = maps(state.get("lessons"));
        Map<String, Object> lesson = current.stream().filter(row -> lessonId.equals(row.get("id")))
                .filter(row -> lessonReadable(caller, row)).findFirst().orElse(null);
        if (lesson == null) {
            lesson = opportunities().stream().filter(EngagementService::isClosed)
                    .filter(row -> ("LESSON-" + row.get("ref")).equals(lessonId))
                    .filter(row -> readable(caller, row)).findFirst().map(EngagementService::lessonFromOpportunity).orElse(null);
        }
        if (lesson == null) throw notFound("We could not find that lesson.");
        checkLessonVersion(ifMatch, lesson);
        Map<String, Object> updated = new LinkedHashMap<>(lesson);
        updated.put("version", integer(lesson.get("version"), 1) + 1);
        updated.put("applied", true);
        updated.put("destination", destination);
        updated.put("note", note);
        List<Map<String, Object>> next = new ArrayList<>(current);
        boolean savedLesson = next.stream().anyMatch(row -> lessonId.equals(row.get("id")));
        if (savedLesson) next.replaceAll(row -> lessonId.equals(row.get("id")) ? updated : row);
        else next.add(updated);
        store.save(ENGAGEMENT_DOC, map("lessons", next));
        store.changed(caller, "engagement.learning.action.recorded", "ENGAGEMENT_LESSON", lessonId,
                map("destination", destination));
        return updated;
    }

    private Map<String, Object> buildWorkspace(Caller caller) {
        List<Map<String, Object>> rooms = rooms();
        List<Map<String, Object>> visibleOpportunities = opportunities().stream().filter(row -> readable(caller, row)).toList();
        List<Map<String, Object>> open = visibleOpportunities.stream().filter(row -> "open".equals(row.get("outcome"))).toList();
        List<Map<String, Object>> questions = QUESTION_SEEDS.stream().flatMap(seed -> {
            Map<String, Object> opportunity = open.stream().filter(row -> text(seed.get("roomId")).equals(text(row.get("roomId")))).findFirst().orElse(null);
            if (opportunity == null || !roomReadable(caller, rooms, text(seed.get("roomId")))) return java.util.stream.Stream.empty();
            Map<String, Object> question = map("id", seed.get("id"), "opportunityRef", opportunity.get("ref"),
                    "accountName", opportunity.get("accountName"), "question", seed.get("question"),
                    "askedBy", seed.get("askedBy"), "askedAt", seed.get("askedAt"), "status", seed.get("status"));
            return java.util.stream.Stream.of(question);
        }).toList();
        List<Map<String, Object>> actions = ACTION_SEEDS.stream().flatMap(seed -> {
            Map<String, Object> opportunity = open.stream().filter(row -> seed.containsKey("roomId")
                    ? text(seed.get("roomId")).equals(text(row.get("roomId")))
                    : text(row.get("accountName")).contains(text(seed.get("accountContains")))).findFirst().orElse(null);
            if (opportunity == null || (seed.containsKey("roomId")
                    && !roomReadable(caller, rooms, text(seed.get("roomId"))))) return java.util.stream.Stream.empty();
            return java.util.stream.Stream.of(map("id", seed.get("id"), "opportunityRef", opportunity.get("ref"),
                    "accountName", opportunity.get("accountName"), "text", seed.get("text"),
                    "dueDate", seed.get("dueDate"), "status", seed.get("status")));
        }).toList();
        List<Map<String, Object>> items = open.stream().map(opportunity -> {
            Map<String, Object> room = readableRoomFor(caller, opportunity);
            int score = scoreFor(room);
            String roomId = room == null ? null : text(room.get("id"));
            Instant expires = room == null ? null : parseInstant(room.get("expiresAt"));
            long daysToExpiry = expires == null ? Long.MAX_VALUE
                    : (long) Math.ceil((expires.toEpochMilli() - clock.millis()) / 86_400_000d);
            int questionCount = (int) questions.stream().filter(q -> opportunity.get("ref").equals(q.get("opportunityRef"))
                    && "open".equals(q.get("status"))).count();
            String attention = questionCount > 0 ? "A prospect question needs a reply"
                    : room != null && "in_review".equals(room.get("status")) ? "Room approval is holding the next step"
                    : expires != null && daysToExpiry <= 14 ? "Room access expires soon"
                    : score < 35 && !"P0".equals(opportunity.get("stage")) ? "Engagement has gone quiet" : null;
            Map<String, Object> nextAction = actions.stream().filter(a -> opportunity.get("ref").equals(a.get("opportunityRef"))
                    && !"done".equals(a.get("status"))).findFirst().orElse(null);
            Map<String, Object> result = map("opportunityRef", opportunity.get("ref"), "accountName", opportunity.get("accountName"),
                    "topic", opportunity.get("topic"), "stage", opportunity.get("stage"), "outcome", opportunity.get("outcome"),
                    "ownerName", opportunity.get("ownerName"), "businessUnit", opportunity.get("businessUnit"),
                    "estRevenue", opportunity.get("estRevenue"), "currency", opportunity.get("currency"),
                    "updatedAt", opportunity.get("updatedAt"), "engagementScore", score, "roomId", roomId,
                    "roomStatus", room == null ? "none" : room.get("status"), "roomExpiresAt", room == null ? null : room.get("expiresAt"),
                    "guests", room == null ? 0 : maps(room.get("guests")).size(),
                    "lastEngagedAt", lastEngaged(room), "openQuestionCount", questionCount,
                    "nextAction", nextAction == null ? "Confirm the next client milestone" : nextAction.get("text"));
            if (attention != null) result.put("attention", attention);
            return result;
        }).toList();
        List<Map<String, Object>> openQuestions = questions.stream().filter(q -> "open".equals(q.get("status"))).toList();
        int attentionCount = (int) items.stream().filter(item -> item.containsKey("attention")).count();
        return map("items", items, "openQuestions", openQuestions, "nextActions", actions, "attentionCount", attentionCount);
    }

    private Map<String, Object> buildIntelligence(Map<String, Object> opportunity, Map<String, Object> room) {
        List<Map<String, Object>> events = eventsFor(room);
        int score = scoreFor(room);
        List<Map<String, Object>> committee = maps(room == null ? null : room.get("guests")).stream().map(guest ->
                map("name", guest.get("name"), "role", guest.get("roleTitle"), "status", guest.get("status"),
                        "lastVisitAt", guest.get("lastVisitAt"))).toList();
        List<Map<String, Object>> sections = java.util.stream.IntStream.range(0, SECTION_NAMES.size()).mapToObj(index -> {
            String name = SECTION_NAMES.get(index);
            List<Map<String, Object>> relevant = events.stream().filter(event ->
                    "section_visit".equals(event.get("kind")) && name.equals(event.get("label"))).toList();
            String latest = !relevant.isEmpty() ? text(relevant.getFirst().get("occurredAt"))
                    : !events.isEmpty() ? text(events.get(index % events.size()).get("occurredAt")) : "2027-01-08T10:00:00Z";
            int visits = relevant.isEmpty() ? 0 : relevant.size() + (index == 2 ? 2 : 0);
            return map("name", name, "visits", visits, "lastVisitedAt", latest);
        }).toList();
        Map<String, Object> result = map("opportunityRef", opportunity.get("ref"), "accountName", opportunity.get("accountName"),
                "topic", opportunity.get("topic"), "stage", opportunity.get("stage"), "ownerName", opportunity.get("ownerName"),
                "businessUnit", opportunity.get("businessUnit"), "estRevenue", opportunity.get("estRevenue"),
                "currency", opportunity.get("currency"), "score", score, "scoreLabel", level(score),
                "lastActivityAt", !events.isEmpty() ? events.getFirst().get("occurredAt")
                        : room != null ? room.get("updatedAt") : opportunity.get("updatedAt"),
                "roomId", room == null ? null : room.get("id"), "roomExpiresAt", room == null ? null : room.get("expiresAt"),
                "triggers", text(opportunity.get("accountName")).contains("Meridian")
                        ? List.of("Swiss digital access expectations are rising", "Mobile mandate servicing is in the annual plan")
                        : List.of("UK suitability review changes take effect this quarter", "Legacy reporting renewal is due before Q3"),
                "incumbent", blank(opportunity.get("competitor")) ? "Not recorded" : opportunity.get("competitor"),
                "buyingCommittee", committee, "sections", sections, "events", events);
        return result;
    }

    private List<Map<String, Object>> eventsFor(Map<String, Object> room) {
        if (room == null) return List.of();
        String roomId = text(room.get("id"));
        List<Map<String, Object>> live = liveTelemetry(roomId);
        List<Map<String, Object>> seeded = "RM-AH-2027".equals(roomId) ? DEMO_EVENTS : List.of();
        if (live.isEmpty()) return seeded;
        List<Map<String, Object>> merged = new ArrayList<>(live);
        merged.addAll(seeded);
        return merged;
    }

    private List<Map<String, Object>> liveTelemetry(String roomId) {
        if (roomId == null || roomId.isBlank()) return List.of();
        Map<String, Object> doc = store.read(TELEMETRY_DOC, () -> map("byRoom", new LinkedHashMap<>()));
        return maps(object(doc.get("byRoom")).get(roomId));
    }

    private int scoreFor(Map<String, Object> room) {
        if (room == null) return 14;
        String roomId = text(room.get("id"));
        int liveBoost = Math.min(16, liveTelemetry(roomId).size() * 4);
        if ("RM-AH-2027".equals(roomId)) return Math.min(98, 82 + liveBoost);
        if ("RM-MW-2027".equals(roomId)) return Math.min(98, 34 + liveBoost);
        long visits = maps(room.get("guests")).stream().filter(guest -> !blank(guest.get("lastVisitAt"))).count();
        return Math.max(12, Math.min(96, 22 + (int) visits * 8 + liveBoost));
    }

    private static String level(int score) {
        return score >= 70 ? "active" : score >= 35 ? "warming" : "quiet";
    }

    private String lastEngaged(Map<String, Object> room) {
        List<Map<String, Object>> events = eventsFor(room);
        if (!events.isEmpty()) return text(events.getFirst().get("occurredAt"));
        return maps(room == null ? null : room.get("guests")).stream()
                .map(guest -> guest.get("lastVisitAt")).filter(value -> !blank(value)).findFirst().map(String::valueOf).orElse(null);
    }

    private List<Map<String, Object>> buildAlerts(Map<String, Object> workspace) {
        return maps(workspace.get("items")).stream().filter(item -> item.containsKey("attention"))
                .map(item -> map("id", "AL-" + item.get("opportunityRef"), "opportunityRef", item.get("opportunityRef"),
                        "accountName", item.get("accountName"),
                        "severity", number(item.get("openQuestionCount")) > 0 || "in_review".equals(item.get("roomStatus")) ? "urgent" : "watch",
                        "message", item.get("attention"), "stage", item.get("stage"))).toList();
    }

    private List<Map<String, Object>> lessons() {
        return maps(learningState().get("lessons")).stream().map(lesson -> {
            Map<String, Object> normalized = new LinkedHashMap<>(lesson);
            normalized.putIfAbsent("version", 1);
            return normalized;
        }).toList();
    }

    private Map<String, Object> learningState() {
        return store.read(ENGAGEMENT_DOC, this::initialEngagement);
    }

    private Map<String, Object> initialEngagement() {
        try (InputStream in = resources.getResource("classpath:workflow-engagement.json").getInputStream()) {
            return json.readValue(in, MAP_TYPE);
        } catch (IOException e) {
            throw new IllegalStateException("Cannot load engagement seed document.", e);
        }
    }

    private Map<String, Object> initialPursuit() {
        try (InputStream in = resources.getResource("classpath:workflow-pursuit.json").getInputStream()) {
            return json.readValue(in, MAP_TYPE);
        } catch (IOException e) {
            throw new IllegalStateException("Cannot load pursuit seed document.", e);
        }
    }

    private Map<String, Object> pursuit() {
        return store.read(PURSUIT_DOC, this::initialPursuit);
    }

    private List<Map<String, Object>> opportunities() {
        return maps(pursuit().get("opportunities"));
    }

    private List<Map<String, Object>> rooms() {
        return maps(pursuit().get("rooms"));
    }

    private Map<String, Object> readableRoomFor(Caller caller, Map<String, Object> opportunity) {
        String id = text(opportunity.get("roomId"));
        if (id.isEmpty()) return null;
        return rooms().stream().filter(room -> id.equals(text(room.get("id"))))
                .filter(room -> readable(caller, room)).findFirst().orElse(null);
    }

    private boolean roomReadable(Caller caller, List<Map<String, Object>> rooms, String id) {
        return rooms.stream().filter(room -> id.equals(text(room.get("id")))).anyMatch(room -> readable(caller, room));
    }

    private boolean readable(Caller caller, Map<String, Object> resource) {
        try {
            gate.resource(caller, resourceRecord(resource));
            return true;
        } catch (ApiException error) {
            if (Set.of(ErrorCode.NO_PERMISSION, ErrorCode.OUT_OF_SCOPE, ErrorCode.NOT_ON_DEAL_TEAM, ErrorCode.NOT_FOUND)
                    .contains(error.code())) return false;
            throw error;
        }
    }

    private boolean lessonReadable(Caller caller, Map<String, Object> lesson) {
        String id = text(lesson.get("id"));
        if (!id.startsWith("LESSON-OPP-")) return true;
        String ref = id.substring("LESSON-".length());
        return opportunities().stream().filter(row -> ref.equals(text(row.get("ref"))))
                .anyMatch(row -> readable(caller, row));
    }

    private static Map<String, Object> resourceRecord(Map<String, Object> record) {
        if (!record.containsKey("ref")) return record;
        Map<String, Object> scoped = new LinkedHashMap<>(record);
        scoped.remove("roomId");
        return scoped;
    }

    private static Map<String, Object> lessonFromOpportunity(Map<String, Object> opportunity) {
        Map<String, Object> closure = object(opportunity.get("closure"));
        String outcome = text(opportunity.get("outcome"));
        Map<String, Object> lesson = map("id", "LESSON-" + opportunity.get("ref"), "outcome", outcome,
                "version", 1,
                "accountName", opportunity.get("accountName"),
                "reason", closure.getOrDefault("lostReason", "won".equals(outcome) ? "Client outcome" : "Not recorded"),
                "lesson", closure.getOrDefault("summary", "Capture the decision drivers while the evaluation is still fresh."),
                "stage", opportunity.get("stage"),
                "recordedAt", closure.getOrDefault("closedAt", opportunity.get("updatedAt")), "applied", false);
        Object competitor = closure.getOrDefault("competitor", opportunity.get("competitor"));
        if (competitor != null) lesson.put("competitor", competitor);
        return lesson;
    }

    private static void checkLessonVersion(String ifMatch, Map<String, Object> lesson) {
        String raw = ifMatch == null ? "" : ifMatch.trim().replaceFirst("^W/", "").replace("\"", "");
        try {
            if (raw.isEmpty() || Integer.parseInt(raw) != integer(lesson.get("version"), 1)) staleLesson();
        } catch (NumberFormatException e) {
            staleLesson();
        }
    }

    private static void staleLesson() {
        throw new ApiException(ErrorCode.VERSION_STALE,
                "This lesson changed while you were editing. Refresh and try again.");
    }

    private static boolean isClosed(Map<String, Object> opportunity) {
        return "won".equals(opportunity.get("outcome")) || "lost".equals(opportunity.get("outcome"));
    }

    private static boolean blank(Object value) {
        return value == null || String.valueOf(value).isBlank();
    }

    private static String text(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    private static double number(Object value) {
        return value instanceof Number n && Double.isFinite(n.doubleValue()) ? n.doubleValue() : 0;
    }

    private static int integer(Object value, int fallback) {
        return value instanceof Number number ? number.intValue() : fallback;
    }

    private static Instant parseInstant(Object value) {
        if (blank(value)) return null;
        try {
            return Instant.parse(String.valueOf(value));
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> maps(Object value) {
        return value instanceof List<?> list ? (List<Map<String, Object>>) list : new ArrayList<>();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> object(Object value) {
        return value instanceof Map<?, ?> map ? (Map<String, Object>) map : Map.of();
    }

    private static Map<String, Object> map(Object... pairs) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) {
            if (pairs[i + 1] != null) result.put((String) pairs[i], pairs[i + 1]);
        }
        return result;
    }

    private static Map<String, Object> event(String id, String kind, String label, String at, String person) {
        return map("id", id, "kind", kind, "label", label, "occurredAt", at, "person", person);
    }

    // --------------------------------------------------------------------- DS-LDR-03 Pilot Measures & Baselines
    public Map<String, Object> pilotMeasures(Caller caller) {
        Set<String> roles = gate.require(caller, "DS-LDR-03");
        List<Map<String, Object>> items = loadPilotMeasures().stream().map(m -> {
            Map<String, Object> out = new LinkedHashMap<>(m);
            out.put("access", map("edit", roles.contains("SOP")));
            return out;
        }).toList();
        return map("items", items, "access", map("edit", roles.contains("SOP")));
    }

    @Transactional
    public Map<String, Object> updatePilotMeasure(Caller caller, String measureId, String ifMatch, Map<String, Object> body) {
        gate.require(caller, "DS-LDR-03");
        gate.role(caller, "SOP");
        List<Map<String, Object>> items = new ArrayList<>(loadPilotMeasures());
        Map<String, Object> target = items.stream().filter(m -> measureId.equals(m.get("id"))).findFirst()
                .orElseThrow(() -> notFound("Pilot measure not found."));
        gate.version(ifMatch, target);
        Map<String, Object> updated = new LinkedHashMap<>(target);
        if (body.get("baseline") instanceof Number b) updated.put("baseline", b.doubleValue());
        if (body.get("target") instanceof Number t) updated.put("target", t.doubleValue());
        if (body.get("actual") instanceof Number a) updated.put("actual", a.doubleValue());
        if (body.containsKey("notes")) updated.put("notes", String.valueOf(body.get("notes")).trim());
        int nextVersion = (target.get("version") instanceof Number n ? n.intValue() : 1) + 1;
        updated.put("version", nextVersion);
        updated.put("updatedBy", caller.displayName());
        updated.put("updatedAt", clock.instant().toString());
        items.replaceAll(m -> measureId.equals(m.get("id")) ? updated : m);
        store.save("pilot-measures", map("items", items));
        store.changed(caller, "engagement.pilot_measure.updated", "PILOT_MEASURE", measureId, map("version", nextVersion));
        updated.put("access", map("edit", true));
        return updated;
    }

    private List<Map<String, Object>> loadPilotMeasures() {
        return maps(store.read("pilot-measures", () -> map("items", List.of(
                map("id", "PM-1", "version", 1, "name", "Deal Room Setup Time", "unit", "hours",
                        "baseline", 16.0, "target", 2.0, "actual", 1.8, "direction", "lower_is_better",
                        "notes", "Intake wizard + automated brand extraction cut setup from 2 days to under 2 hours.",
                        "updatedBy", "Sales Ops", "updatedAt", "2027-01-10T09:00:00Z"),
                map("id", "PM-2", "version", 1, "name", "RFP First-Draft Turnaround", "unit", "days",
                        "baseline", 12.0, "target", 4.0, "actual", 4.5, "direction", "lower_is_better",
                        "notes", "Library auto-matching covers 74% of functional lines on first import.",
                        "updatedBy", "Sales Ops", "updatedAt", "2027-01-10T09:00:00Z"),
                map("id", "PM-3", "version", 1, "name", "Buyer Engagement to Proposal Conversion", "unit", "%",
                        "baseline", 34.0, "target", 55.0, "actual", 58.0, "direction", "higher_is_better",
                        "notes", "Rooms with >=3 active buying-team personas convert above pilot target.",
                        "updatedBy", "Sales Ops", "updatedAt", "2027-01-10T09:00:00Z"),
                map("id", "PM-4", "version", 1, "name", "Discount Approval Cycle Time", "unit", "hours",
                        "baseline", 72.0, "target", 24.0, "actual", 19.0, "direction", "lower_is_better",
                        "notes", "Automated margin-floor checks eliminate back-and-forth with BU heads.",
                        "updatedBy", "Sales Ops", "updatedAt", "2027-01-10T09:00:00Z")
        ))).get("items"));
    }

    private static ApiException notFound(String detail) {
        return new ApiException(ErrorCode.NOT_FOUND, detail);
    }
}
