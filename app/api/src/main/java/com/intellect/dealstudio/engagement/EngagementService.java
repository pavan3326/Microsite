package com.intellect.dealstudio.engagement;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.commercial.CommercialService;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.pursuit.PursuitDao;
import com.intellect.dealstudio.room.RoomDao;
import com.intellect.dealstudio.room.RoomTelemetry;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

/**
 * Engagement projections over the live pursuit records plus explicitly seeded demo signals.
 *
 * <p>9 Dec 2026: the pursuit records and the room visit log are now read from their tables through {@link PursuitDao},
 * and lessons and pilot measures moved from the "engagement" and "pilot-measures" JSON documents to their own tables
 * through {@link EngagementDao}. Recording a lesson or a measure locks only that row and checks its version. The
 * questions, actions and seeded visits below stay as fixed demo signals in code, as before.
 */
@Service
public class EngagementService {
    private static final List<String> STAGES = List.of("P0", "P1", "P2", "P3", "P4", "P5");
    private static final List<String> SECTION_NAMES = List.of(
            "Executive overview", "How it works", "Requirements fit", "Security & hosting", "Documents", "Commercial proposal");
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

    private static final Map<String, String> DEAL_ROOM_ROLE_TITLES = Map.of(
            "PBE", "Business evaluator",
            "PSP", "Sponsor",
            "PIT", "IT and security",
            "PPR", "Procurement");
    private static final int EXPIRING_SOON_DAYS = 7;

    private final PursuitDao pursuit;
    private final EngagementDao dao;
    private final WorkflowStore store;
    private final WorkflowGate gate;
    private final Clock clock;
    private final CommercialService commercial;
    private final RoomDao roomDao;
    private final RoomTelemetry roomTelemetry;

    @Autowired
    public EngagementService(PursuitDao pursuit, EngagementDao dao, WorkflowStore store, WorkflowGate gate, Clock clock,
                             CommercialService commercial, RoomDao roomDao, RoomTelemetry roomTelemetry) {
        this.pursuit = pursuit;
        this.dao = dao;
        this.store = store;
        this.gate = gate;
        this.clock = clock;
        this.commercial = commercial;
        this.roomDao = roomDao;
        this.roomTelemetry = roomTelemetry;
    }

    public EngagementService(PursuitDao pursuit, EngagementDao dao, WorkflowStore store, WorkflowGate gate, Clock clock,
                             CommercialService commercial) {
        this(pursuit, dao, store, gate, clock, commercial, null, null);
    }

    public EngagementService(PursuitDao pursuit, EngagementDao dao, WorkflowStore store, WorkflowGate gate, Clock clock) {
        this(pursuit, dao, store, gate, clock, null, null, null);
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
                .findFirst().orElse(null);
        if (opportunity != null) {
            Map<String, Object> room = readableRoomFor(caller, opportunity);
            return buildIntelligence(opportunity, room);
        }
        Map<String, Object> room = rooms().stream()
                .filter(row -> opportunityRef.equals(text(row.get("id"))))
                .filter(row -> readable(caller, row))
                .findFirst().orElseThrow(() -> notFound("We could not find that pursuit."));
        Map<String, Object> linkedOpportunity = opportunities().stream()
                .filter(row -> opportunityRef.equals(text(row.get("roomId"))))
                .filter(row -> readable(caller, row))
                .findFirst().orElseGet(() -> map(
                        "ref", room.get("id"),
                        "accountName", room.get("accountName"),
                        "topic", blank(room.get("templateName")) ? "Deal Room Microsite" : room.get("templateName"),
                        "stage", "P3",
                        "ownerName", blank(room.get("ownerName")) ? caller.displayName() : room.get("ownerName"),
                        "businessUnit", blank(room.get("productLine")) ? "Intellect Wealth" : room.get("productLine"),
                        "currency", "GBP",
                        "updatedAt", room.get("updatedAt"),
                        "roomId", room.get("id")));
        return buildIntelligence(linkedOpportunity, room);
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
        int roomsInReview = (int) visibleRooms.stream().filter(room -> "in_review".equals(room.get("status"))).count();
        int draftRooms = (int) visibleRooms.stream()
                .filter(room -> "draft".equals(room.get("status")) || "returned".equals(room.get("status"))).count();

        Map<String, Map<String, Object>> latestProposalByRoom = latestProposalsByRoom(visibleRooms);
        int proposalCount = (int) liveProposalsFor(visibleRooms).size();
        int proposalsAwaitingDiscount = (int) liveProposalsFor(visibleRooms).stream()
                .filter(EngagementService::hasPendingDiscount).count();
        double commercialPipelineValue = open.stream()
                .map(row -> text(row.get("roomId")))
                .filter(id -> !id.isEmpty() && latestProposalByRoom.containsKey(id))
                .mapToDouble(id -> number(latestProposalByRoom.get(id).get("yearOneTotal"))).sum();

        List<Map<String, Object>> reconciliation = open.stream().map(row -> {
            String roomId = text(row.get("roomId"));
            Map<String, Object> proposal = roomId.isEmpty() ? null : latestProposalByRoom.get(roomId);
            Map<String, Object> rec = map(
                    "opportunityRef", row.get("opportunityRef"),
                    "accountName", row.get("accountName"),
                    "stage", row.get("stage"),
                    "ownerName", row.get("ownerName"),
                    "estRevenue", row.get("estRevenue"),
                    "currency", row.get("currency"),
                    "roomId", roomId.isEmpty() ? null : roomId,
                    "roomStatus", row.get("roomStatus"),
                    "guests", row.get("guests"),
                    "engagementScore", row.get("engagementScore"));
            if (proposal != null) {
                rec.put("proposalId", proposal.get("id"));
                rec.put("proposalStatus", proposal.get("status"));
                rec.put("proposalValue", proposal.get("yearOneTotal"));
                rec.put("pendingDiscount", hasPendingDiscount(proposal));
            }
            return rec;
        }).toList();

        return map("stages", stages, "engagement", distribution, "alerts", buildAlerts(workspace),
                "totalOpenValue", open.stream().mapToDouble(row -> number(row.get("estRevenue"))).sum(),
                "activeRooms", activeRooms,
                "roomsInReview", roomsInReview,
                "draftRooms", draftRooms,
                "proposalCount", proposalCount,
                "proposalsAwaitingDiscount", proposalsAwaitingDiscount,
                "commercialPipelineValue", commercialPipelineValue,
                "reconciliation", reconciliation);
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

        Map<String, Object> kept = dao.lockLesson(lessonId).orElse(null);
        Map<String, Object> lesson = kept != null && lessonReadable(caller, kept) ? kept : null;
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
        if (kept != null) {
            if (!dao.updateLesson(updated, integer(kept.get("version"), 1), caller.login())) staleLesson();
        } else {
            try {
                dao.insertLesson(updated, EngagementDao.FROM_OPPORTUNITY, caller.login());
            } catch (DuplicateKeyException raced) {
                // Someone recorded an action on this drafted lesson a moment ago: their version is now the current one.
                staleLesson();
            }
        }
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
        List<Map<String, Object>> visibleRooms = rooms.stream().filter(room -> readable(caller, room)).toList();
        Map<String, Map<String, Object>> latestProposalByRoom = latestProposalsByRoom(visibleRooms);
        List<Map<String, Object>> items = open.stream().map(opportunity -> {
            Map<String, Object> room = readableRoomFor(caller, opportunity);
            List<Map<String, Object>> roomEvents = eventsFor(room);
            List<Map<String, Object>> roomGuests = mergedGuestsFor(room);
            int score = scoreFor(room, roomEvents, roomGuests);
            String roomId = room == null ? null : text(room.get("id"));
            Map<String, Object> proposal = roomId == null ? null : latestProposalByRoom.get(roomId);
            Instant expires = room == null ? null : parseInstant(room.get("expiresAt"));
            long daysToExpiry = expires == null ? Long.MAX_VALUE
                    : (long) Math.ceil((expires.toEpochMilli() - clock.millis()) / 86_400_000d);
            int questionCount = (int) questions.stream().filter(q -> opportunity.get("ref").equals(q.get("opportunityRef"))
                    && "open".equals(q.get("status"))).count();
            String attention = questionCount > 0 ? "A prospect question needs a reply"
                    : room != null && "in_review".equals(room.get("status")) ? "Room approval is holding the next step"
                    : proposal != null && hasPendingDiscount(proposal) ? "Commercial discount approval is pending"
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
                    "guests", roomGuests.size(),
                    "lastEngagedAt", lastEngaged(roomEvents, roomGuests), "openQuestionCount", questionCount,
                    "nextAction", nextAction == null ? "Confirm the next client milestone" : nextAction.get("text"));
            if (proposal != null) {
                result.put("proposalId", proposal.get("id"));
                result.put("proposalStatus", proposal.get("status"));
                result.put("proposalValue", proposal.get("yearOneTotal"));
            }
            if (attention != null) result.put("attention", attention);
            return result;
        }).toList();
        List<Map<String, Object>> openQuestions = questions.stream().filter(q -> "open".equals(q.get("status"))).toList();
        int attentionCount = (int) items.stream().filter(item -> item.containsKey("attention")).count();
        return map("items", items, "openQuestions", openQuestions, "nextActions", actions, "attentionCount", attentionCount);
    }

    private Map<String, Object> buildIntelligence(Map<String, Object> opportunity, Map<String, Object> room) {
        List<Map<String, Object>> events = eventsFor(room);
        List<Map<String, Object>> guests = mergedGuestsFor(room);
        int score = scoreFor(room, events, guests);
        List<Map<String, Object>> committee = guests.stream().map(guest ->
                map("name", guest.get("name"), "role", guest.get("roleTitle"), "status", guest.get("status"),
                        "lastVisitAt", guest.get("lastVisitAt"))).toList();
        List<Map<String, Object>> sections = SECTION_NAMES.stream().map(name -> {
            List<Map<String, Object>> relevant = events.stream().filter(event ->
                    "section_visit".equals(event.get("kind")) && name.equals(event.get("label"))).toList();
            String latest = !relevant.isEmpty() ? text(relevant.getFirst().get("occurredAt")) : "";
            return map("name", name, "visits", relevant.size(), "lastVisitedAt", latest);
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

    private List<Map<String, Object>> mergedGuestsFor(Map<String, Object> room) {
        if (room == null) return List.of();
        Map<String, Map<String, Object>> byKey = new LinkedHashMap<>();
        for (Map<String, Object> guest : maps(room.get("guests"))) {
            String key = guestDedupKey(guest.get("email"), guest.get("name"));
            byKey.putIfAbsent(key, new LinkedHashMap<>(guest));
        }
        if (roomDao != null) {
            String roomId = text(room.get("id"));
            String dealRoomRef = roomTelemetry != null ? roomTelemetry.databaseRoomFor(roomId) : roomId;
            for (RoomDao.Seat seat : roomDao.seatsByRoomRef(dealRoomRef)) {
                if ("REMOVED".equalsIgnoreCase(seat.state())) continue;
                String key = guestDedupKey(seat.email(), seat.name());
                String status = seatStatus(seat);
                String seatLastVisit = seat.lastSeenAt() != null ? seat.lastSeenAt().toString() : null;
                Map<String, Object> existing = byKey.get(key);
                if (existing != null) {
                    if (seatLastVisit != null) {
                        Instant existingAt = parseInstant(existing.get("lastVisitAt"));
                        if (existingAt == null || seat.lastSeenAt().isAfter(existingAt)) {
                            existing.put("lastVisitAt", seatLastVisit);
                        }
                    }
                    if ("invited".equals(existing.get("status")) && ("active".equals(status) || "expiring_soon".equals(status))) {
                        existing.put("status", status);
                    }
                    if (blank(existing.get("roleTitle"))) {
                        existing.put("roleTitle", roleTitleFor(seat.role()));
                    }
                } else {
                    byKey.put(key, map(
                            "name", seat.name(),
                            "email", seat.email(),
                            "role", seat.role(),
                            "roleTitle", roleTitleFor(seat.role()),
                            "status", status,
                            "lastVisitAt", seatLastVisit));
                }
            }
        }
        return new ArrayList<>(byKey.values());
    }

    private static String guestDedupKey(Object email, Object name) {
        String normalizedEmail = text(email).trim().toLowerCase(Locale.ROOT);
        if (!normalizedEmail.isEmpty()) return normalizedEmail;
        return "name:" + text(name).trim().toLowerCase(Locale.ROOT);
    }

    private static String roleTitleFor(String role) {
        String code = text(role).trim();
        return DEAL_ROOM_ROLE_TITLES.getOrDefault(code, code);
    }

    private String seatStatus(RoomDao.Seat seat) {
        String state = text(seat.state()).toUpperCase(Locale.ROOT);
        LocalDate today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);
        if ("EXPIRED".equals(state) || (seat.linkExpiresOn() != null && seat.linkExpiresOn().isBefore(today))) {
            return "expired";
        }
        if ("INVITED".equals(state)) {
            return "invited";
        }
        if (seat.linkExpiresOn() != null && ChronoUnit.DAYS.between(today, seat.linkExpiresOn()) <= EXPIRING_SOON_DAYS) {
            return "expiring_soon";
        }
        return "active";
    }

    private List<Map<String, Object>> eventsFor(Map<String, Object> room) {
        if (room == null) return List.of();
        return liveTelemetry(text(room.get("id")));
    }

    private List<Map<String, Object>> liveTelemetry(String roomId) {
        if (roomId == null || roomId.isBlank()) return List.of();
        return pursuit.roomEvents(roomId);
    }

    private int scoreFor(Map<String, Object> room, List<Map<String, Object>> events, List<Map<String, Object>> guests) {
        if (room == null) return 0;
        int eventPoints = 0;
        for (Map<String, Object> ev : events) {
            String kind = text(ev.get("kind"));
            if ("download".equals(kind)) eventPoints += 15;
            else if ("section_visit".equals(kind)) eventPoints += 8;
            else eventPoints += 5;
        }
        long activeGuests = guests.stream().filter(guest -> !blank(guest.get("lastVisitAt"))).count();
        return Math.min(100, eventPoints + (int) activeGuests * 10);
    }

    private static String level(int score) {
        return score >= 70 ? "active" : score >= 35 ? "warming" : "quiet";
    }

    private String lastEngaged(List<Map<String, Object>> events, List<Map<String, Object>> guests) {
        if (!events.isEmpty()) return text(events.getFirst().get("occurredAt"));
        return guests.stream()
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
        return dao.lessons().stream().map(lesson -> {
            Map<String, Object> normalized = new LinkedHashMap<>(lesson);
            normalized.putIfAbsent("version", 1);
            return normalized;
        }).toList();
    }

    private List<Map<String, Object>> opportunities() {
        return pursuit.opportunities();
    }

    private List<Map<String, Object>> rooms() {
        return pursuit.rooms();
    }

    private List<Map<String, Object>> liveProposalsFor(List<Map<String, Object>> visibleRooms) {
        if (commercial == null) return List.of();
        Set<String> roomIds = visibleRooms.stream().map(r -> text(r.get("id"))).filter(s -> !s.isEmpty())
                .collect(java.util.stream.Collectors.toSet());
        if (roomIds.isEmpty()) return List.of();
        return commercial.liveProposalsForRooms(roomIds);
    }

    private Map<String, Map<String, Object>> latestProposalsByRoom(List<Map<String, Object>> visibleRooms) {
        Map<String, Map<String, Object>> byRoom = new LinkedHashMap<>();
        for (Map<String, Object> proposal : liveProposalsFor(visibleRooms)) {
            String roomId = text(proposal.get("roomId"));
            if (!roomId.isEmpty()) byRoom.putIfAbsent(roomId, proposal);
        }
        return byRoom;
    }

    private static boolean hasPendingDiscount(Map<String, Object> proposal) {
        return maps(proposal.get("discounts")).stream().anyMatch(d -> "pending".equals(d.get("status")));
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
        Map<String, Object> target = dao.lockMeasure(measureId).orElseThrow(() -> notFound("Pilot measure not found."));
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
        if (!dao.updateMeasure(updated, nextVersion - 1, caller.login())) {
            throw new ApiException(ErrorCode.VERSION_STALE, "Refresh this record before saving.", "version");
        }
        store.changed(caller, "engagement.pilot_measure.updated", "PILOT_MEASURE", measureId, map("version", nextVersion));
        updated.put("access", map("edit", true));
        return updated;
    }

    private List<Map<String, Object>> loadPilotMeasures() {
        return dao.measures();
    }

    private static ApiException notFound(String detail) {
        return new ApiException(ErrorCode.NOT_FOUND, detail);
    }
}
