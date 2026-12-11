package com.intellect.dealstudio.room;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.iam.AuthProvider;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.jobs.OutboxService;

/**
 * The buying team's side of the room (DR-ROOM-01, 02, 04, 05, 09, 10) and the guest sign-in.
 *
 * <p>Checks, in order: a usable sign-in (401; a seat whose link ended or was removed is signed out), the guest's own
 * room (404, existence not disclosed), the screen policy for the guest's role (403 ACCESS-SCREEN; 403 ROOM-READ-ONLY on
 * a write to a page the role only reads), the version (412), then the input (422) and the state (409).
 *
 * <p>A guest reads the room's live published version only. The requirement list is filtered here, on the server: the
 * IT and security evaluator gets the technical sections and nothing else.
 */
@Service
public class RoomService {

    static final String HOME = "DR-ROOM-01";
    static final String JOURNEYS = "DR-ROOM-02";
    static final String REQUIREMENTS = "DR-ROOM-04";
    static final String FEATURES = "DR-ROOM-05";
    static final String QUESTIONS = "DR-ROOM-09";
    static final String PLAN = "DR-ROOM-10";

    private final RoomDao dao;
    private final RoomPublisher publisher;
    private final RoomClock clock;
    private final GuestTokens tokens;
    private final AuditService audit;
    private final OutboxService outbox;
    private final AuthProvider auth;
    private final ObjectMapper json;
    private final Duration sessionLength;
    private final RoomTelemetry telemetry;
    private final com.intellect.dealstudio.pursuit.PursuitDao pursuitDao;

    public RoomService(RoomDao dao, RoomPublisher publisher, RoomClock clock, GuestTokens tokens, AuditService audit,
                       OutboxService outbox, AuthProvider auth, ObjectMapper json,
                       @Value("${dealstudio.room.session-hours:12}") long sessionHours, RoomTelemetry telemetry,
                       com.intellect.dealstudio.pursuit.PursuitDao pursuitDao) {
        this.dao = dao;
        this.publisher = publisher;
        this.clock = clock;
        this.tokens = tokens;
        this.audit = audit;
        this.outbox = outbox;
        this.auth = auth;
        this.json = json;
        this.sessionLength = Duration.ofHours(sessionHours);
        this.telemetry = telemetry;
        this.pursuitDao = pursuitDao;
    }

    /** The guest behind a request, in their room, with their mode on the page. */
    record Open(RoomGuest guest, RoomDao.Seat seat, RoomDao.RoomRow room, RoomPublisher.Published live, String mode) {
        boolean works() {
            return "work".equals(mode);
        }
    }

    // ------------------------------------------------------------------ who is calling

    /** The seat behind a bearer token the room issued. */
    RoomDao.Seat seat(String authorization) {
        String token = GuestTokens.bearer(authorization);
        if (token == null || token.isEmpty()) {
            throw new RoomRefusal("AUTH-REQUIRED", "Please sign in again.");
        }
        RoomDao.Session s = dao.session(GuestTokens.hash(token)).orElse(null);
        if (s == null || s.revoked() || s.expiresAt().isBefore(clock.realNow())) {
            throw new RoomRefusal("AUTH-INVALID", RoomViews.ENDED);
        }
        RoomDao.Seat seat = dao.seat(s.guestId()).orElseThrow(() -> new RoomRefusal("AUTH-INVALID", RoomViews.ENDED));
        if (!RoomViews.usable(seat, clock.today())) {
            throw new RoomRefusal("AUTH-INVALID", RoomViews.ENDED);
        }
        return seat;
    }

    private Open open(String authorization, String roomRef, String screen, boolean write) {
        RoomDao.Seat seat = seat(authorization);
        RoomDao.RoomRow room = dao.room(seat.roomId()).orElseThrow(() -> notYours());
        if (!room.ref().equals(roomRef)) {
            throw notYours();
        }
        RoomPublisher.Published live = publisher.live(room);
        if (live == null) {
            throw notYours();
        }
        String mode = mode(seat.role(), screen);
        if (mode == null) {
            throw new RoomRefusal("ACCESS-SCREEN", "This page is not part of your invitation.");
        }
        if (write && !"work".equals(mode)) {
            throw new RoomRefusal("ROOM-READ-ONLY", "You can read this page, but changes are made by a colleague.");
        }
        RoomGuest g = new RoomGuest(seat.guestId(), room.roomId(), room.ref(), seat.name(), seat.email(), seat.role(), null);
        return new Open(g, seat, room, live, mode);
    }

    /**
     * The guest behind a request, for the room pages kept as a workflow document (RoomWorkspaceService). Same token,
     * same room check and same screen policy as every page here, so a guest signs in once for the whole room.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> guestFor(String authorization, String roomRef, String screen, boolean write) {
        Open o = open(authorization, roomRef, screen, write);
        Map<String, Object> guest = new LinkedHashMap<>();
        guest.put("guestId", o.guest().guestId());
        guest.put("roomId", o.room().ref());
        guest.put("name", o.seat().name()); guest.put("email", o.seat().email());
        guest.put("persona", o.seat().role());
        return guest;
    }

    private static RoomRefusal notYours() {
        return new RoomRefusal("NOT-FOUND", "This room is not available to you.");
    }

    private String mode(String role, String screen) {
        Set<String> modes = dao.modes(screen, Set.of(role));
        return modes.contains("work") ? "work" : modes.contains("review") ? "review" : modes.contains("read") ? "read" : null;
    }

    // ------------------------------------------------------------------ DR-ROOM-01 home

    @Transactional(readOnly = true)
    public Map<String, Object> room(String authorization, String roomRef) {
        Open o = open(authorization, roomRef, HOME, false);
        seen(o, "section_visit", "Executive overview");
        JsonNode home = o.live().content().path("home");
        Map<String, Object> m = new LinkedHashMap<>(RoomViews.roomRef(o.room()));
        m.put("snapshot", o.live().ref());
        m.put("lead", home.path("lead"));
        m.put("understanding", home.path("understanding"));
        // The next step comes from the plan, so only for a role that may open the plan.
        boolean seesPlan = mode(o.guest().role(), PLAN) != null;
        dao.steps(o.room().roomId()).stream().filter(s -> seesPlan && !s.done()).findFirst().ifPresent(s -> {
            Map<String, Object> n = new LinkedHashMap<>();
            n.put("id", s.ref());
            n.put("title", s.title());
            n.put("due", s.due().toString());
            n.put("side", RoomViews.side(s));
            n.put("owner", s.owner());
            m.put("nextStep", n);
        });
        m.put("team", home.path("team"));
        m.put("brand", resolveBrand(o.room(), home));
        if (home.has("sections") && home.path("sections").isArray()) {
            String guestRole = o.guest().role();
            List<JsonNode> visibleSections = new ArrayList<>();
            for (JsonNode sec : home.path("sections")) {
                if (sectionVisibleToRole(sec.path("audience").asText("ALL"), guestRole)) {
                    visibleSections.add(sec);
                }
            }
            m.put("sections", visibleSections);
        }
        return m;
    }

    private static boolean sectionVisibleToRole(String audience, String guestRole) {
        if (audience == null || audience.isBlank()) return true;
        String upper = audience.trim().toUpperCase(Locale.ROOT);
        if ("ALL".equals(upper)) return true;
        if (guestRole == null || guestRole.isBlank()) return false;
        String role = guestRole.trim().toUpperCase(Locale.ROOT);
        for (String token : upper.split(",")) {
            if (role.equals(token.trim())) return true;
        }
        return false;
    }

    private Map<String, Object> resolveBrand(RoomDao.RoomRow room, JsonNode home) {
        JsonNode b = home == null ? null : home.path("brand");
        if (b != null && b.isObject() && b.hasNonNull("primaryColor")) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("primaryColor", b.path("primaryColor").asText("#1D4A33"));
            out.put("accentColor", b.path("accentColor").asText("#BF9659"));
            out.put("monogram", b.path("monogram").asText(deriveMonogram(room.bank())));
            return out;
        }
        String pursuitId = telemetry.pursuitRoomFor(room.ref());
        return pursuitDao.roomBrand(pursuitId).map(rb -> {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("primaryColor", rb.primaryColor() != null ? rb.primaryColor() : "#1D4A33");
            out.put("accentColor", rb.accentColor() != null ? rb.accentColor() : "#BF9659");
            out.put("monogram", rb.monogram() != null && !rb.monogram().isBlank() ? rb.monogram() : deriveMonogram(room.bank()));
            return out;
        }).orElseGet(() -> {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("primaryColor", "#1D4A33");
            out.put("accentColor", "#BF9659");
            out.put("monogram", deriveMonogram(room.bank()));
            return out;
        });
    }

    private static String deriveMonogram(String bank) {
        String clean = bank == null ? "" : bank.trim();
        if (clean.isEmpty()) return "DR";
        String[] words = clean.split("\\s+");
        if (words.length >= 2) {
            return ("" + words[0].charAt(0) + words[1].charAt(0)).toUpperCase(Locale.ROOT);
        }
        return clean.substring(0, Math.min(2, clean.length())).toUpperCase(Locale.ROOT);
    }

    // ------------------------------------------------------------------ DR-ROOM-04 requirements

    @Transactional(readOnly = true)
    public Map<String, Object> requirements(String authorization, String roomRef, String area, String code, String q) {
        Open o = open(authorization, roomRef, REQUIREMENTS, false);
        seen(o, "section_visit", "Requirements fit");
        JsonNode content = o.live().content();
        boolean technicalOnly = "PIT".equals(o.guest().role());
        List<JsonNode> mine = new ArrayList<>();
        content.path("requirements").forEach(r -> {
            if (!technicalOnly || "technical".equals(r.path("area").asText())) {
                mine.add(r);
            }
        });
        List<JsonNode> scale = new ArrayList<>();
        content.path("scale").forEach(scale::add);
        if (area != null && !area.isEmpty() && !"business".equals(area) && !"technical".equals(area)) {
            throw new RoomRefusal("VAL-RANGE", "Choose business or technical.", "area");
        }
        if (code != null && !code.isEmpty() && scale.stream().noneMatch(c -> code.equals(c.path("code").asText()))) {
            throw new RoomRefusal("VAL-RANGE", "That code is not on your scale.", "code");
        }
        String needle = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);
        List<JsonNode> items = mine.stream()
                .filter(r -> area == null || area.isEmpty() || area.equals(r.path("area").asText()))
                .filter(r -> code == null || code.isEmpty() || code.equals(r.path("code").asText()))
                .filter(r -> needle.isEmpty() || (r.path("ref").asText() + " " + r.path("section").path("name").asText() + " "
                        + r.path("requirement").asText() + " " + r.path("answer").asText()).toLowerCase(Locale.ROOT).contains(needle))
                .toList();
        List<Map<String, Object>> byCode = new ArrayList<>();
        for (JsonNode c : scale) {
            Map<String, Object> b = json.convertValue(c, LinkedHashMap.class);
            b.put("count", mine.stream().filter(r -> c.path("code").asText().equals(r.path("code").asText())).count());
            byCode.add(b);
        }
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("total", mine.size());
        summary.put("byCode", byCode);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("snapshot", o.live().ref());
        m.put("scale", scale);
        m.put("summary", summary);
        m.put("areas", technicalOnly ? List.of("technical") : List.of("business", "technical"));
        m.put("items", items);
        m.put("total", items.size());
        return m;
    }

    // ------------------------------------------------------------------ DR-ROOM-02 journeys

    @Transactional(readOnly = true)
    public Map<String, Object> journeys(String authorization, String roomRef) {
        Open o = open(authorization, roomRef, JOURNEYS, false);
        seen(o, "section_visit", "How it works");
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("snapshot", o.live().ref());
        m.put("opportunity", o.live().content().path("opportunity").asText());
        m.put("items", o.live().content().path("journeys"));
        return m;
    }

    // ------------------------------------------------------------------ DR-ROOM-05 features and the live selection

    @Transactional(readOnly = true)
    public Map<String, Object> features(String authorization, String roomRef) {
        Open o = open(authorization, roomRef, FEATURES, false);
        seen(o, "section_visit", "Choose features");
        return board(o, dao.room(o.room().roomId()).orElseThrow());
    }

    @Transactional
    public Map<String, Object> select(String authorization, String roomRef, String ifMatch, Map<String, Object> body) {
        Open o = open(authorization, roomRef, FEATURES, true);
        dao.lock(o.room().roomId());
        RoomDao.RoomRow room = dao.room(o.room().roomId()).orElseThrow();
        Long expected = RoomViews.ifMatch(ifMatch);
        if (expected == null && body != null && body.get("version") instanceof Number n) {
            expected = n.longValue();
        }
        RoomViews.checkVersion(expected, room.selectionVersion());
        Object raw = body == null ? null : body.get("featureIds");
        if (!(raw instanceof List<?> list)) {
            throw new RoomRefusal("VAL-REQ", "Send the features you picked.", "featureIds");
        }
        Set<Object> ids = new LinkedHashSet<>(list);
        if (ids.size() > 100) {
            throw new RoomRefusal("VAL-LEN", "That is more features than the catalogue holds.", "featureIds");
        }
        List<String> optional = optionalPicks(o.live(), ids);
        Instant at = clock.now();
        if (dao.updateSelection(room.roomId(), room.selectionVersion(), write(optional), o.guest().name(), at) != 1) {
            throw new RoomRefusal("VERSION-STALE", RoomRefusal.STALE);
        }
        audit.record(new AuditService.Entry(o.guest().actor(), "room.selection.update", "ROOM", room.ref(), room.buCode(),
                "ROOM", room.ref(), Map.of("featureIds", optional, "version", room.selectionVersion() + 1)));
        seen(o, "click", "Updated scope to " + optional.size() + " optional features");
        return board(o, dao.room(room.roomId()).orElseThrow());
    }

    /** The optional features in a pick, after checking every id is in the catalogue and each one's needs are picked too. */
    private static List<String> optionalPicks(RoomPublisher.Published live, Set<Object> ids) {
        Map<String, JsonNode> catalogue = new LinkedHashMap<>();
        live.content().path("features").forEach(f -> catalogue.put(f.path("id").asText(), f));
        for (Object id : ids) {
            if (!(id instanceof String s) || !catalogue.containsKey(s)) {
                throw new RoomRefusal("VAL-UNKNOWN", "One of the features is not in this room.", "featureIds");
            }
        }
        List<String> optional = ids.stream().map(String.class::cast)
                .filter(id -> "optional".equals(catalogue.get(id).path("kind").asText())).toList();
        Map<String, String> missing = missingRequirement(optional, catalogue);
        if (missing != null) {
            throw new RoomRefusal("ROOM-REQUIRES", missing.get("feature") + " needs " + missing.get("needs") + ". Add both.",
                    "featureIds", missing);
        }
        return optional;
    }

    // ------------------------------------------------------------------ staff views of a guest's selection

    /** A room's live feature selection, for the pages kept as a workflow document and for staff. */
    public record Selection(List<String> featureIds, long version, String updatedBy, String updatedAt) { }

    /**
     * The selection a database room holds, or null when the id is not a database room. Lets the hosting, proposal and
     * sandbox pages, and the studio's room scope, price exactly what the guest picked on the features page.
     */
    @Transactional(readOnly = true)
    public Selection selection(String roomRef) {
        return dao.room(roomRef).map(r -> new Selection(readIds(r.selectionIds()), r.selectionVersion(), r.selectionBy(),
                r.selectionAt() == null ? null : r.selectionAt().toString())).orElse(null);
    }

    /**
     * Assisted mode (DS-SEL-03): a seller changes a room's feature selection on the buying team's behalf, for example
     * during a live call. Same checks as the guest's own change; the selection records the seller as
     * "name (assisted)", and the audit trail records the seller's login. The caller's right to do this is checked by
     * the commercial service before this is reached. Merged 9-Dec-2026 from the Replit build, which kept the selection
     * in the workflow document; here it writes the database selection the guest sees.
     */
    @Transactional
    public Selection assistSelect(Caller c, String roomRef, List<?> featureIds) {
        RoomDao.RoomRow found = dao.room(roomRef).orElseThrow(() -> new RoomRefusal("NOT-FOUND", "There is no such room."));
        dao.lock(found.roomId());
        RoomDao.RoomRow room = dao.room(found.roomId()).orElseThrow();
        RoomPublisher.Published live = publisher.live(room);
        if (live == null) {
            throw new RoomRefusal("NOT-FOUND", "This room has nothing published yet.");
        }
        Set<Object> ids = new LinkedHashSet<>(featureIds);
        if (ids.size() > 100) {
            throw new RoomRefusal("VAL-LEN", "That is more features than the catalogue holds.", "featureIds");
        }
        List<String> optional = optionalPicks(live, ids);
        if (dao.updateSelection(room.roomId(), room.selectionVersion(), write(optional), c.displayName() + " (assisted)",
                clock.now()) != 1) {
            throw new RoomRefusal("VERSION-STALE", RoomRefusal.STALE);
        }
        audit.record(new AuditService.Entry(c.login(), "room.selection.assisted", "ROOM", room.ref(), room.buCode(),
                "ROOM", room.ref(), Map.of("featureIds", optional, "version", room.selectionVersion() + 1)));
        return selection(roomRef);
    }

    private void seen(Open o, String kind, String label) {
        telemetry.record(o.room().ref(), o.guest().name(), o.guest().email(), kind, label);
    }

    private static Map<String, String> missingRequirement(List<String> ids, Map<String, JsonNode> catalogue) {
        Set<String> picked = new HashSet<>(ids);
        for (String id : ids) {
            JsonNode f = catalogue.get(id);
            for (JsonNode need : f.path("requires")) {
                JsonNode n = catalogue.get(need.asText());
                if (n != null && "optional".equals(n.path("kind").asText()) && !picked.contains(need.asText())) {
                    Map<String, String> m = new LinkedHashMap<>();
                    m.put("feature", f.path("name").asText());
                    m.put("needs", n.path("name").asText());
                    return m;
                }
            }
        }
        return null;
    }

    private Map<String, Object> board(Open o, RoomDao.RoomRow room) {
        JsonNode content = o.live().content();
        List<String> picked = readIds(room.selectionIds());
        Set<String> covered = new HashSet<>();
        int features = 0;
        int optional = 0;
        long weeks = content.path("baseWeeks").asLong();
        for (JsonNode f : content.path("features")) {
            boolean platform = "platform".equals(f.path("kind").asText());
            if (platform || picked.contains(f.path("id").asText())) {
                features++;
                optional += platform ? 0 : 1;
                weeks += f.path("weeks").asLong();
                f.path("covers").forEach(c -> covered.add(c.asText()));
            }
        }
        Map<String, Object> scope = new LinkedHashMap<>();
        scope.put("features", features);
        scope.put("picked", optional);
        scope.put("weeks", weeks);
        scope.put("covered", covered.size());
        scope.put("shared", content.path("requirements").size());
        Map<String, Object> selection = new LinkedHashMap<>();
        selection.put("featureIds", picked);
        selection.put("version", room.selectionVersion());
        if (room.selectionBy() != null) {
            selection.put("updatedBy", room.selectionBy());
        }
        if (room.selectionAt() != null) {
            selection.put("updatedAt", room.selectionAt().toString());
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("snapshot", o.live().ref());
        m.put("groups", content.path("groups"));
        m.put("items", content.path("features"));
        m.put("selection", selection);
        m.put("scope", scope);
        m.put("access", Map.of("selection", o.works() ? "edit" : "read"));
        return m;
    }

    // ------------------------------------------------------------------ DR-ROOM-09 questions

    @Transactional(readOnly = true)
    public Map<String, Object> questions(String authorization, String roomRef) {
        Open o = open(authorization, roomRef, QUESTIONS, false);
        seen(o, "section_visit", "Questions");
        List<Map<String, Object>> items = dao.questions(o.room().roomId()).stream()
                .sorted(Comparator.comparing(RoomDao.Question::askedAt).thenComparing(RoomDao.Question::no).reversed())
                .map(RoomViews::question).toList();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("items", items);
        m.put("total", items.size());
        return m;
    }

    /** Asks a question; the second call with the same Idempotency-Key answers the first question again. */
    @Transactional
    public Map<String, Object> ask(String authorization, String roomRef, String key, Map<String, Object> body) {
        Open o = open(authorization, roomRef, QUESTIONS, true);
        long roomId = o.room().roomId();
        RoomViews.checkKey(key);
        // The room lock first, so a retry racing the first request waits for it and then finds its question.
        dao.lock(roomId);
        if (key != null && !key.isBlank()) {
            var again = dao.questionByKey(roomId, o.guest().guestId(), key);
            if (again.isPresent()) {
                return RoomViews.question(again.get());
            }
        }
        Object rawText = body == null ? null : body.get("text");
        String text = rawText instanceof String s ? s.trim() : "";
        if (text.isEmpty()) {
            throw new RoomRefusal("VAL-REQ", "Write your question.", "text");
        }
        if (text.length() > RoomViews.MAX_QUESTION) {
            throw new RoomRefusal("VAL-LEN", "Keep your question under " + RoomViews.MAX_QUESTION + " characters.", "text");
        }
        Object topic = body.get("topic");
        if (!(topic instanceof String t) || !RoomViews.TOPICS.contains(t)) {
            throw new RoomRefusal("VAL-RANGE", "Choose what your question is about.", "topic");
        }
        long no = dao.ask(roomId, t.toUpperCase(Locale.ROOT), text, o.guest().guestId(), o.guest().name(),
                RoomViews.ROLE_TITLES.get(o.guest().role()), clock.now(), key == null || key.isBlank() ? null : key);
        audit.record(new AuditService.Entry(o.guest().actor(), "room.question.ask", "ROOM_QUESTION", o.room().ref() + "/" + no,
                o.room().buCode(), "ROOM", o.room().ref(), Map.of("topic", t)));
        outbox.publish("room.question", "ROOM", o.room().ref(), Map.of("room", o.room().ref(), "question", no, "topic", t));
        seen(o, "click", "Asked a " + t + " question");
        return RoomViews.question(dao.question(roomId, no).orElseThrow());
    }

    // ------------------------------------------------------------------ DR-ROOM-10 plan

    @Transactional(readOnly = true)
    public Map<String, Object> plan(String authorization, String roomRef) {
        Open o = open(authorization, roomRef, PLAN, false);
        seen(o, "section_visit", "Delivery plan");
        return RoomViews.plan(o.room().planVersion(), clock.today(), dao.steps(o.room().roomId()), o.works(), "bank");
    }

    /** Ticks (or reopens) one of the bank's steps. Our steps are ours to tick ("E own side"). */
    @Transactional
    public Map<String, Object> tick(String authorization, String roomRef, String stepRef, boolean done, String ifMatch) {
        Open o = open(authorization, roomRef, PLAN, true);
        long roomId = o.room().roomId();
        dao.lock(roomId);
        RoomDao.RoomRow room = dao.room(roomId).orElseThrow();
        RoomDao.Step step = dao.steps(roomId).stream().filter(s -> s.ref().equals(stepRef)).findFirst()
                .orElseThrow(() -> new RoomRefusal("NOT-FOUND", "That step is not in your plan."));
        if (!"BANK".equals(step.side())) {
            throw new RoomRefusal("ROOM-STEP-OWNER", "We tick our own steps. Ask us if one looks stuck.");
        }
        RoomViews.checkVersion(RoomViews.ifMatch(ifMatch), room.planVersion());
        if (step.done() == done) {
            throw new RoomRefusal("ROOM-STEP-STATE", done ? "This step is already done." : "This step is still open.");
        }
        applyTick(room, step, done, o.guest().name(), o.guest().actor(), clock.now(), audit);
        seen(o, "click", (done ? "Completed plan step: " : "Reopened plan step: ") + step.title());
        return RoomViews.plan(room.planVersion() + 1, clock.today(), dao.steps(roomId), true, "bank");
    }

    /** One tick by either side: the step, then the plan's version, under the room lock the caller holds. */
    void applyTick(RoomDao.RoomRow room, RoomDao.Step step, boolean done, String name, String actor, Instant at, AuditService a) {
        if (dao.bumpPlan(room.roomId(), room.planVersion()) != 1) {
            throw new RoomRefusal("VERSION-STALE", RoomRefusal.STALE);
        }
        dao.tick(step.stepId(), done, name, at);
        a.record(new AuditService.Entry(actor, done ? "room.plan.complete" : "room.plan.reopen", "ROOM_PLAN_STEP",
                room.ref() + "/" + step.ref(), room.buCode(), "ROOM", room.ref(), Map.of("side", RoomViews.side(step))));
    }

    // ------------------------------------------------------------------ guest sign-in

    /** Opens the room from a personal link. Expired and revoked links are refused in plain words. */
    @Transactional
    public Map<String, Object> acceptInvite(Map<String, Object> body) {
        Object raw = body == null ? null : body.get("token");
        if (!(raw instanceof String t) || t.isBlank()) {
            throw new RoomRefusal("VAL-REQ", "Open the room from the link in your email.", "token");
        }
        RoomDao.Invite inv = dao.inviteByHash(GuestTokens.hash(t.trim())).orElse(null);
        RoomDao.Seat seat = inv == null ? null : dao.seat(inv.guestId()).orElse(null);
        if (inv == null || seat == null) {
            throw new RoomRefusal("NOT-FOUND", "We do not recognise this link. Open the room from the latest email we sent you.");
        }
        if (inv.revoked() || "REMOVED".equals(seat.state())) {
            throw new RoomRefusal("ROOM-INVITE-REVOKED", "This link no longer opens the room. Ask " + seat.invitedBy()
                    + " for a new one.", "token");
        }
        LocalDate today = clock.today();
        if ("expired".equals(RoomViews.status(seat, today))) {
            LocalDate ended = seat.linkExpiresOn().isBefore(today) ? seat.linkExpiresOn() : today.minusDays(1);
            throw new RoomRefusal("ROOM-INVITE-EXPIRED", "This link expired on " + RoomViews.sayDate(ended) + ". Ask "
                    + seat.invitedBy() + " for a new one.", "token");
        }
        dao.acceptInvite(inv.inviteId(), clock.now());
        return start(seat, true, "link");
    }

    /** The demo seam: a demo guest signs in by name, only while the service runs in demo mode. */
    @Transactional
    public Map<String, Object> demoSignIn(Map<String, Object> body) {
        if (!"demo".equals(auth.mode())) {
            throw new RoomRefusal("AUTH-DEMO-OFF", "Demo sign-in is switched off.");
        }
        Object raw = body == null ? null : body.get("login");
        if (!(raw instanceof String login) || login.isBlank()) {
            throw new RoomRefusal("VAL-REQ", "Say which demo guest to sign in as.", "login");
        }
        RoomDao.Seat seat = dao.seatByDemoLogin(login.trim().toLowerCase(Locale.ROOT))
                .orElseThrow(() -> new RoomRefusal("AUTH-INVALID", "That demo guest cannot sign in."));
        if (!RoomViews.usable(seat, clock.today())) {
            throw new RoomRefusal("AUTH-INVALID", RoomViews.ENDED);
        }
        return start(seat, false, "demo");
    }

    private Map<String, Object> start(RoomDao.Seat seat, boolean accepted, String how) {
        String token = tokens.newSessionToken();
        Instant real = clock.realNow();
        dao.insertSession(seat.guestId(), seat.roomId(), GuestTokens.hash(token), real, real.plus(sessionLength));
        dao.seen(seat.guestId(), accepted, clock.now());
        RoomDao.RoomRow room = dao.room(seat.roomId()).orElseThrow();
        String actor = "guest:" + seat.guestId();
        audit.record(new AuditService.Entry(actor, "room.guest.sign_in", "ROOM_GUEST", String.valueOf(seat.guestId()),
                room.buCode(), "ROOM", room.ref(), Map.of("by", how)));
        outbox.publish("prospect.signed_in", "ROOM", room.ref(), Map.of("room", room.ref(), "guest", seat.guestId(),
                "role", seat.role()));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("token", token);
        m.put("session", session(dao.seat(seat.guestId()).orElseThrow(), room));
        return m;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> session(String authorization) {
        RoomDao.Seat seat = seat(authorization);
        return session(seat, dao.room(seat.roomId()).orElseThrow());
    }

    private Map<String, Object> session(RoomDao.Seat seat, RoomDao.RoomRow room) {
        Map<String, Object> user = new LinkedHashMap<>();
        user.put("id", "guest:" + seat.guestId());
        user.put("name", seat.name());
        user.put("email", seat.email());
        List<Map<String, Object>> screens = new ArrayList<>();
        for (Map.Entry<String, String> e : dao.roomScreens(seat.role())) {
            Map<String, Object> s = new HashMap<>();
            s.put("screenId", e.getKey());
            s.put("mode", e.getValue());
            screens.add(s);
        }
        Map<String, Object> roomSummary = new LinkedHashMap<>(RoomViews.roomRef(room));
        RoomPublisher.Published live = publisher.live(room);
        roomSummary.put("brand", resolveBrand(room, live == null ? null : live.content().path("home")));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("user", user);
        m.put("role", seat.role());
        m.put("roleTitle", RoomViews.ROLE_TITLES.get(seat.role()));
        m.put("room", roomSummary);
        m.put("businessDate", clock.today().toString());
        m.put("screens", screens);
        return m;
    }

    @Transactional
    public void signOut(String authorization) {
        RoomDao.Seat seat = seat(authorization);
        dao.endSession(GuestTokens.hash(GuestTokens.bearer(authorization)), clock.realNow());
        RoomDao.RoomRow room = dao.room(seat.roomId()).orElseThrow();
        audit.record(new AuditService.Entry("guest:" + seat.guestId(), "room.guest.sign_out", "ROOM_GUEST",
                String.valueOf(seat.guestId()), room.buCode(), "ROOM", room.ref(), Map.of()));
    }

    // ------------------------------------------------------------------ helpers

    List<String> readIds(String s) {
        try {
            return List.of(json.readValue(s == null ? "[]" : s, String[].class));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("The room's selection is not valid JSON", e);
        }
    }

    private String write(Object o) {
        try {
            return json.writeValueAsString(o);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
