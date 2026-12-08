package com.intellect.dealstudio.meeting;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.BooleanSupplier;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.bid.BidDao;
import com.intellect.dealstudio.bid.BidDao.BidRow;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.BusinessDate;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldAccess;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.config.FieldPolicyService.Refusal;
import com.intellect.dealstudio.config.FieldRule;
import com.intellect.dealstudio.config.RecordRelation;
import com.intellect.dealstudio.iam.AccessService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.IamDao;
import com.intellect.dealstudio.iam.ScopedRecord;
import com.intellect.dealstudio.jobs.OutboxService;
import com.intellect.dealstudio.meeting.MeetingDao.ActionRow;
import com.intellect.dealstudio.meeting.MeetingDao.DecisionRow;
import com.intellect.dealstudio.meeting.MeetingDao.MeetingRow;
import com.intellect.dealstudio.meeting.MeetingDao.MinutesRow;
import com.intellect.dealstudio.meeting.MeetingDao.Person;
import com.intellect.dealstudio.meeting.MinutesReader.DraftAction;
import com.intellect.dealstudio.meeting.MinutesReader.DraftAttendee;
import com.intellect.dealstudio.meeting.MinutesReader.DraftDecision;

/**
 * Internal meetings on a deal: record a meeting, upload or type minutes, check the draft, confirm it, and work the
 * actions it creates (scope SC-K01..K04, product decisions D5 to D7).
 *
 * <p>Rules:
 * <ul>
 *   <li>A draft never creates a decision or an action. Confirming does, in one transaction with the audit entry and
 *       the outbox events (EV-MTG-03..05). Confirm is refused while any action lacks an owner or a due date.</li>
 *   <li>Visibility is enforced on every read. Commercial-in-confidence meetings are seen only by attendees, commercial
 *       and the BU head; named-attendee meetings only by attendees. A role that reads minutes only "of meetings they
 *       attended" (screen mode Read without whole-scope reading) sees only those. A meeting a person may not see is
 *       answered as not found, so its existence is not disclosed, and the refusal is audited.</li>
 *   <li>Minutes are internal: this module has no deal-room or guest route, and no other module reads its tables.</li>
 *   <li>Field policy (DS-MTG-01..03) is applied both ways: hidden fields are left out, writes to read-only or hidden
 *       fields are refused and audited. On DS-MTG-01 "owner" is the person who recorded the meeting; on DS-MTG-03 it
 *       is the action's owner.</li>
 * </ul>
 */
@Service
public class MeetingService {

    static final String SCREEN_MEETING = "DS-MTG-01";
    static final String SCREEN_MINUTES = "DS-MTG-02";
    static final String SCREEN_ACTIONS = "DS-MTG-03";
    static final String SCREEN_DECISIONS = "DS-MTG-04";

    static final String VIS_TEAM = "DEAL_TEAM";
    static final String VIS_ATTENDEES = "NAMED_ATTENDEES_ONLY";
    static final String VIS_CIC = "COMMERCIAL_IN_CONFIDENCE";
    /** Roles that see commercial-in-confidence meetings they did not attend (decision D7). */
    static final Set<String> CIC_READERS = Set.of("COM", "BUH");
    static final Set<String> CLOSED = Set.of("DONE", "DROPPED");

    static final Set<String> MEETING_STRUCTURAL = Set.of("id", "title", "status", "version", "confirmedVersion",
            "recordedBy", "access");
    static final Set<String> DRAFT_STRUCTURAL = Set.of("minutesId", "meetingId", "version", "status", "source", "reader",
            "createdAt", "canConfirm", "confirmBlockers", "access");
    static final Set<String> ACTION_STRUCTURAL = Set.of("id", "bidRef", "dealName", "version", "closed", "closedBy", "closedAt",
            "overdue", "access");

    private static final int MAX_TEXT = 4000;
    private static final int MAX_TYPED = 1_000_000;

    private final MeetingDao dao;
    private final BidDao bids;
    private final IamDao iam;
    private final AccessService access;
    private final FieldPolicyService policy;
    private final AuditService audit;
    private final OutboxService outbox;
    private final TextExtractor extractor;
    private final MinutesReader reader;
    private final ObjectMapper json;
    private final BusinessDate businessDate;

    public MeetingService(MeetingDao dao, BidDao bids, IamDao iam, AccessService access, FieldPolicyService policy,
                          AuditService audit, OutboxService outbox, TextExtractor extractor, MinutesReader reader,
                          ObjectMapper json, BusinessDate businessDate) {
        this.dao = dao;
        this.bids = bids;
        this.iam = iam;
        this.access = access;
        this.policy = policy;
        this.audit = audit;
        this.outbox = outbox;
        this.extractor = extractor;
        this.reader = reader;
        this.json = json;
        this.businessDate = businessDate;
    }

    // ================================================================== who may see what

    /** A record opened for one person: the roles they act in on its bid. */
    record Opened(long bidId, String bidRef, String bu, String productLine, Set<String> roles) {
    }

    private Opened openBid(Caller c, BidRow b, String permission) {
        ScopedRecord rec = new ScopedRecord(b.buCode(), b.productLine(), b.regionCode(), b.oppType(), null);
        BooleanSupplier team = team(b.bidId(), c);
        access.require(c, permission, rec, team);
        return new Opened(b.bidId(), b.bidRef(), b.buCode(), b.productLine(), access.rolesOn(c, rec, team));
    }

    private Opened openMeetingBid(Caller c, MeetingRow m, String permission) {
        ScopedRecord rec = new ScopedRecord(m.buCode(), m.productLine(), m.regionCode(), m.oppType(), null);
        BooleanSupplier team = team(m.bidId(), c);
        access.require(c, permission, rec, team);
        return new Opened(m.bidId(), m.bidRef(), m.buCode(), m.productLine(), access.rolesOn(c, rec, team));
    }

    private BooleanSupplier team(long bidId, Caller c) {
        Boolean[] memo = new Boolean[1];
        return () -> memo[0] != null ? memo[0] : (memo[0] = iam.onBidTeam(bidId, c.userId()));
    }

    private BidRow bid(String bidRef) {
        return bids.bid(bidRef).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no bid " + bidRef + "."));
    }

    /**
     * Whether this person may read this meeting. {@code attended} covers the recorder too. Deal-team meetings are
     * read by roles that work the meetings screen or read their whole scope; a Read-only role sees what it attended.
     */
    boolean canSee(MeetingRow m, Caller c, Set<String> roles, boolean attended) {
        if (attended || m.recordedBy().userId() == c.userId()) {
            return true;
        }
        return switch (m.visibility()) {
            case VIS_ATTENDEES -> false;
            case VIS_CIC -> roles.stream().anyMatch(CIC_READERS::contains);
            default -> readsAllTeamMeetings(roles);
        };
    }

    private boolean readsAllTeamMeetings(Set<String> roles) {
        if (roles.contains("BUH")) {
            return true;
        }
        Set<String> modes = dao.screenModes(SCREEN_MEETING, roles);
        return modes.contains("WORK") || modes.contains("REVIEW");
    }

    /** Opens a meeting, or answers not found (audited) when the person may not see it. */
    private MeetingRow visibleMeeting(Caller c, long meetingId, Opened[] openedOut, String permission) {
        MeetingRow m = dao.meeting(meetingId).orElseThrow(() -> notFound(meetingId));
        Opened o = openMeetingBid(c, m, permission);
        boolean attended = !dao.attended(List.of(m.meetingId()), c.userId()).isEmpty();
        if (!canSee(m, c, o.roles(), attended)) {
            throw notFound(meetingId).audited(new AuditService.Entry(c.login(), "meeting.read.refused", "MEETING",
                    String.valueOf(meetingId), m.buCode(), "PRODUCT_LINE", m.productLine(),
                    Map.of("visibility", m.visibility().toLowerCase())));
        }
        openedOut[0] = o;
        return m;
    }

    private static ApiException notFound(long meetingId) {
        return new ApiException(ErrorCode.NOT_FOUND, "There is no meeting " + meetingId + " you can open.");
    }

    // ================================================================== meetings

    public List<Map<String, Object>> listMeetings(Caller c, String bidRef) {
        BidRow b = bid(bidRef);
        Opened o = openBid(c, b, "MEETING_READ");
        policy.requireScreen(SCREEN_MEETING, o.roles());
        List<MeetingRow> all = dao.meetings(b.bidId());
        Set<Long> attended = dao.attended(all.stream().map(MeetingRow::meetingId).toList(), c.userId());
        List<Map<String, Object>> out = new ArrayList<>();
        for (MeetingRow m : all) {
            if (canSee(m, c, o.roles(), attended.contains(m.meetingId()))) {
                out.add(meetingView(c, o, m, false));
            }
        }
        return out;
    }

    public Map<String, Object> getMeeting(Caller c, long meetingId) {
        Opened[] o = new Opened[1];
        MeetingRow m = visibleMeeting(c, meetingId, o, "MEETING_READ");
        policy.requireScreen(SCREEN_MEETING, o[0].roles());
        return meetingView(c, o[0], m, true);
    }

    @Transactional
    public Map<String, Object> createMeeting(Caller c, String bidRef, Map<String, Object> body) {
        BidRow b = bid(bidRef);
        Opened o = openBid(c, b, "MEETING_RECORD");
        policy.requireScreen(SCREEN_MEETING, o.roles());
        Map<String, Object> in = new LinkedHashMap<>(body == null ? Map.of() : body);
        Set<String> allowed = Set.of("title", "meetingType", "meetingAt", "attendees", "visibility", "summary", "pricePoints");
        for (String k : in.keySet()) {
            if (!allowed.contains(k)) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "A meeting has no field called " + k + ".", k);
            }
        }
        // The person creating the meeting records it, so the "E owner" rules apply to them.
        Set<String> fieldKeys = new TreeSet<>(in.keySet());
        fieldKeys.remove("title");
        fieldKeys.add("bidRef");
        refuseUnlessEditable(c, o, SCREEN_MEETING, List.of("meeting", "minutes"), new RecordRelation(true, false),
                fieldKeys, "MEETING", "new");

        String title = text(in.get("title"), "title", 300, true);
        String type = code(in.get("meetingType"), "meetingType", "MEETING_TYPE", true);
        Instant at = instant(in.get("meetingAt"), "meetingAt");
        String visibility = in.get("visibility") == null ? defaultVisibility(type)
                : code(in.get("visibility"), "visibility", "MEETING_VISIBILITY", true);
        String summary = text(in.get("summary"), "summary", MAX_TYPED, false);
        String price = text(in.get("pricePoints"), "pricePoints", MAX_TEXT, false);
        List<Person> team = dao.bidTeam(b.bidId());
        Map<String, Person> byLogin = team.stream().collect(Collectors.toMap(Person::login, p -> p));
        Set<Long> attendees = new TreeSet<>();
        attendees.add(c.userId());
        for (String login : strings(in.get("attendees"), "attendees")) {
            Person p = byLogin.get(login);
            if (p == null) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, login + " is not on this deal's team.", "attendees");
            }
            attendees.add(p.userId());
        }
        long id = dao.insertMeeting(b.bidId(), type, title, Timestamp.from(at), visibility, summary, price, c.userId(),
                b.buCode(), b.productLine(), c.login());
        for (Long u : attendees) {
            dao.addAttendee(id, u, c.login());
        }
        Map<String, Object> detail = payload("bid", b.bidRef(), "type", type, "visibility", visibility,
                "attendees", attendees.size());
        record(c, "meeting.recorded", "MEETING", String.valueOf(id), b.buCode(), b.productLine(), detail);
        outbox.publish("meeting.recorded", "MEETING", String.valueOf(id), detail);
        return meetingView(c, o, dao.meeting(id).orElseThrow(), true);
    }

    /** D7: pricing reviews default to commercial in confidence; everything else to the deal team. */
    static String defaultVisibility(String meetingType) {
        return "PRICING_REVIEW".equals(meetingType) ? VIS_CIC : VIS_TEAM;
    }

    private Map<String, Object> meetingView(Caller c, Opened o, MeetingRow m, boolean withRows) {
        List<FieldRule> rules = new ArrayList<>(policy.rules(SCREEN_MEETING, "meeting"));
        rules.addAll(policy.rules(SCREEN_MEETING, "minutes"));
        boolean recorder = m.recordedBy().userId() == c.userId();
        Map<String, FieldAccess> fa = FieldPolicyService.resolve(rules, o.roles(), new RecordRelation(recorder, false));
        Map<String, Object> full = new LinkedHashMap<>();
        full.put("id", m.meetingId());
        full.put("title", m.title());
        full.put("status", m.status().toLowerCase());
        full.put("version", m.version());
        full.put("confirmedVersion", m.confirmedVersion());
        full.put("recordedBy", person(m.recordedBy()));
        full.put("bidRef", m.bidRef());
        full.put("meetingType", m.meetingType());
        full.put("meetingAt", m.meetingAt());
        full.put("visibility", m.visibility());
        full.put("attendees", dao.attendees(m.meetingId()).stream().map(MeetingService::person).toList());
        full.put("summary", m.summary());
        if (withRows) {
            full.put("decisions", dao.decisionsOfMeeting(m.meetingId()).stream().map(MeetingService::decisionMap).toList());
            full.put("actions", dao.actionsOfMeeting(m.meetingId()).stream().map(MeetingService::actionBrief).toList());
        }
        full.put("pricePoints", m.pricePoints());
        full.put("access", accessMap(fa));
        return FieldPolicyService.visible(full, fa, MEETING_STRUCTURAL);
    }

    // ================================================================== minutes and drafts

    /** Uploads minutes (Word, PDF, text or a call transcript) and drafts them. Nothing is created yet. */
    @Transactional
    public Map<String, Object> uploadMinutes(Caller c, long meetingId, String fileName, String mimeType, byte[] bytes) {
        // Access first, so a person without the screen learns nothing about the file checks.
        Opened o = openForMinutes(c, meetingId, Set.of("document"));
        TextExtractor.Kind kind = extractor.kindOf(fileName, bytes);
        MinutesText text = extractor.extract(kind, bytes);
        String source = kind == TextExtractor.Kind.VTT ? "MEETING_TRANSCRIPT" : "UPLOADED_DOCUMENT";
        return draftFrom(c, o, meetingId, text, source, safeName(fileName), mimeType, bytes);
    }

    /** Typed minutes go through the same reader, so typed Action and Decision lines are picked up too. */
    @Transactional
    public Map<String, Object> typeMinutes(Caller c, long meetingId, Object textRaw) {
        Opened o = openForMinutes(c, meetingId, Set.of("summary"));
        String t = text(textRaw, "text", MAX_TYPED, true);
        return draftFrom(c, o, meetingId, extractor.typed(t), "TYPED", null, null, null);
    }

    private Opened openForMinutes(Caller c, long meetingId, Set<String> writes) {
        Opened[] or = new Opened[1];
        MeetingRow m = visibleMeeting(c, meetingId, or, "MEETING_RECORD");
        if ("CONFIRMED".equals(m.status())) {
            // Confirming created the decisions and actions. New minutes would create them a second time, so the
            // confirmed record stands; corrections are made on the actions themselves (an amend flow comes later).
            throw new ApiException(ErrorCode.MINUTES_STATE,
                    "These minutes are confirmed. Change the actions directly, or record a follow-up meeting.");
        }
        policy.requireScreen(SCREEN_MINUTES, or[0].roles());
        refuseUnlessEditable(c, or[0], SCREEN_MINUTES, List.of("upload", "draft"), RecordRelation.NONE, writes, "MEETING",
                String.valueOf(meetingId));
        return or[0];
    }

    private Map<String, Object> draftFrom(Caller c, Opened o, long meetingId, MinutesText text, String source,
                                          String fileName, String mimeType, byte[] bytes) {
        MeetingRow m = dao.meeting(meetingId).orElseThrow(() -> notFound(meetingId));
        List<Person> team = dao.bidTeam(m.bidId());
        MinutesReader.Draft draft = reader.read(text, new MinutesReader.Context(
                team.stream().map(p -> new MinutesReader.Member(p.userId(), p.login(), p.name())).toList(),
                LocalDate.ofInstant(m.meetingAt(), ZoneOffset.UTC)));
        String extracted = text.lines().stream().map(l -> l.number() + ": " + l.text()).collect(Collectors.joining("\n"));
        String sha = bytes == null ? null : sha256(bytes);
        dao.supersedeDrafts(meetingId, c.login());
        long minutesId = dao.insertMinutes(meetingId, source, fileName, mimeType, bytes == null ? null : (long) bytes.length,
                sha, bytes, extracted, toJson(draftJson(draft, text)), reader.code(), c.login());
        if (!"DRAFTED".equals(m.status()) && dao.markMeeting(meetingId, m.version(), "DRAFTED", c.login()) == 0) {
            throw stale();
        }
        Map<String, Object> detail = payload("minutesId", minutesId, "source", source, "reader", reader.code(),
                "decisions", draft.decisions().size(), "actions", draft.actions().size(),
                "attendees", draft.attendees().size());
        if (bytes != null) {
            detail.put("file", fileName);
            detail.put("sha256", sha);
        }
        record(c, "minutes.drafted", "MEETING", String.valueOf(meetingId), m.buCode(), m.productLine(), detail);
        outbox.publish("minutes.drafted", "MEETING", String.valueOf(meetingId), detail);
        return draftView(c, o, m, dao.openDraft(meetingId).orElseThrow(), team);
    }

    public Map<String, Object> getDraft(Caller c, long meetingId) {
        Opened[] o = new Opened[1];
        MeetingRow m = visibleMeeting(c, meetingId, o, "MEETING_READ");
        policy.requireScreen(SCREEN_MINUTES, o[0].roles());
        MinutesRow d = dao.openDraft(meetingId).orElseThrow(() ->
                new ApiException(ErrorCode.NOT_FOUND, "Meeting " + meetingId + " has no draft minutes. Upload or type them first."));
        return draftView(c, o[0], m, d, dao.bidTeam(m.bidId()));
    }

    /**
     * Edits the draft before confirm: the summary, and the decision, action and attendee rows (each list replaces the
     * old one). A row that keeps its id keeps its source line and the reader's raw text; a new row has no source line.
     */
    @Transactional
    public Map<String, Object> editDraft(Caller c, long meetingId, Long ifMatch, Map<String, Object> body) {
        Opened[] or = new Opened[1];
        MeetingRow m = visibleMeeting(c, meetingId, or, "MEETING_RECORD");
        Opened o = or[0];
        policy.requireScreen(SCREEN_MINUTES, o.roles());
        long version = requireVersion(ifMatch);
        Map<String, Object> in = body == null ? Map.of() : body;
        for (String k : in.keySet()) {
            if (!Set.of("summary", "decisions", "actions", "attendees").contains(k)) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "Draft minutes have no field called " + k + " that can be changed.", k);
            }
        }
        if (in.isEmpty()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Nothing to change was sent.");
        }
        refuseUnlessEditable(c, o, SCREEN_MINUTES, List.of("draft"), RecordRelation.NONE, in.keySet(), "MEETING",
                String.valueOf(meetingId));
        MinutesRow d = dao.openDraft(meetingId).orElseThrow(() ->
                new ApiException(ErrorCode.MINUTES_STATE, "Meeting " + meetingId + " has no draft minutes to edit."));
        if (d.version() != version) {
            throw stale();
        }
        Map<String, Object> draft = parse(d.draftJson());
        List<Person> team = dao.bidTeam(m.bidId());
        Set<Long> teamIds = team.stream().map(Person::userId).collect(Collectors.toSet());
        if (in.containsKey("summary")) {
            draft.put("summary", text(in.get("summary"), "summary", MAX_TYPED, false));
        }
        if (in.containsKey("decisions")) {
            draft.put("decisions", editRows(rows(draft.get("decisions")), in.get("decisions"), "decisions", teamIds, false));
        }
        if (in.containsKey("actions")) {
            draft.put("actions", editRows(rows(draft.get("actions")), in.get("actions"), "actions", teamIds, true));
        }
        if (in.containsKey("attendees")) {
            draft.put("attendees", editAttendees(rows(draft.get("attendees")), in.get("attendees"), team));
        }
        if (dao.updateDraft(d.minutesId(), version, toJson(draft), c.login()) == 0) {
            throw stale();
        }
        record(c, "minutes.draft.edited", "MEETING", String.valueOf(meetingId), m.buCode(), m.productLine(),
                payload("minutesId", d.minutesId(), "fields", new TreeSet<>(in.keySet())));
        return draftView(c, o, m, dao.openDraft(meetingId).orElseThrow(), team);
    }

    /**
     * Confirms the draft: creates the decisions and actions and publishes the minutes to the deal team (never the deal
     * room), all in one transaction with the audit entry and the events. Only the person who recorded the meeting
     * confirms, and only when there is a summary and every action has an owner on the team and a due date.
     */
    @Transactional
    public Map<String, Object> confirm(Caller c, long meetingId, Long ifMatch) {
        Opened[] or = new Opened[1];
        MeetingRow m = visibleMeeting(c, meetingId, or, "MEETING_RECORD");
        Opened o = or[0];
        policy.requireScreen(SCREEN_MINUTES, o.roles());
        long version = requireVersion(ifMatch);
        if (m.recordedBy().userId() != c.userId()) {
            throw new ApiException(ErrorCode.MEETING_OWNER,
                    m.recordedBy().name() + " recorded this meeting and confirms its minutes.");
        }
        MinutesRow d = dao.openDraft(meetingId).orElseThrow(() ->
                new ApiException(ErrorCode.MINUTES_STATE, "Meeting " + meetingId + " has no draft minutes to confirm."));
        if (d.version() != version) {
            throw stale();
        }
        Map<String, Object> draft = parse(d.draftJson());
        Set<Long> teamIds = dao.bidTeam(m.bidId()).stream().map(Person::userId).collect(Collectors.toSet());
        List<String> blockers = blockers(draft, teamIds);
        if (!blockers.isEmpty()) {
            throw new ApiException(ErrorCode.MINUTES_INCOMPLETE,
                    "Fill in before confirming: " + String.join("; ", blockers) + ".", "actions");
        }
        String summary = (String) draft.get("summary");
        long confirmedVersion = m.confirmedVersion() + 1;
        if (dao.confirmMinutes(d.minutesId(), version, confirmedVersion, c.userId(), c.login()) == 0
                || dao.confirmMeeting(meetingId, m.version(), summary, confirmedVersion, c.login()) == 0) {
            throw stale();
        }
        String agg = String.valueOf(meetingId);
        int nd = 0;
        for (Map<String, Object> r : rows(draft.get("decisions"))) {
            long id = dao.insertDecision(meetingId, d.minutesId(), m.bidId(), (String) r.get("text"),
                    asLong(r.get("decidedById")), (String) r.get("reason"), asInt(r.get("sourceLine")), m.buCode(), c.login());
            outbox.publish("decision.recorded", "DECISION", String.valueOf(id), payload("meeting", meetingId,
                    "bid", m.bidRef(), "decision", id, "sourceLine", r.get("sourceLine")));
            nd++;
        }
        int na = 0;
        for (Map<String, Object> r : rows(draft.get("actions"))) {
            long owner = asLong(r.get("ownerId"));
            LocalDate due = LocalDate.parse((String) r.get("dueDate"));
            long id = dao.insertAction(meetingId, d.minutesId(), m.bidId(), (String) r.get("text"), owner, due,
                    asInt(r.get("sourceLine")), m.buCode(), c.login());
            outbox.publish("action.assigned", "ACTION", String.valueOf(id), payload("meeting", meetingId, "bid", m.bidRef(),
                    "action", id, "owner", owner, "dueDate", due.toString(), "sourceLine", r.get("sourceLine")));
            na++;
        }
        // The drafted attendees the recorder kept, matched to the team, join the meeting's attendee list. A name that
        // matches nobody on the team stays in the minutes only.
        Set<Long> already = dao.attendees(meetingId).stream().map(Person::userId).collect(Collectors.toSet());
        int added = 0;
        for (Map<String, Object> r : rows(draft.get("attendees"))) {
            Long u = asLong(r.get("userId"));
            if (u != null && teamIds.contains(u) && already.add(u)) {
                dao.addAttendee(meetingId, u, c.login());
                added++;
            }
        }
        Map<String, Object> detail = payload("minutesId", d.minutesId(), "confirmedVersion", confirmedVersion,
                "decisions", nd, "actions", na, "attendeesAdded", added);
        record(c, "minutes.confirmed", "MEETING", agg, m.buCode(), m.productLine(), detail);
        outbox.publish("minutes.confirmed", "MEETING", agg, detail);
        return meetingView(c, o, dao.meeting(meetingId).orElseThrow(), true);
    }

    private Map<String, Object> draftView(Caller c, Opened o, MeetingRow m, MinutesRow d, List<Person> team) {
        List<FieldRule> rules = new ArrayList<>(policy.rules(SCREEN_MINUTES, "draft"));
        rules.addAll(policy.rules(SCREEN_MINUTES, "upload"));
        Map<String, FieldAccess> fa = FieldPolicyService.resolve(rules, o.roles(), RecordRelation.NONE);
        Map<String, Object> draft = parse(d.draftJson());
        Map<Long, Person> byId = team.stream().collect(Collectors.toMap(Person::userId, p -> p));
        Set<Long> teamIds = byId.keySet();
        Map<String, Object> full = new LinkedHashMap<>();
        full.put("minutesId", d.minutesId());
        full.put("meetingId", m.meetingId());
        full.put("version", d.version());
        full.put("status", d.status().toLowerCase());
        full.put("source", d.source());
        full.put("reader", d.reader());
        full.put("createdAt", d.createdAt());
        if (d.fileName() != null) {
            full.put("document", payload("fileName", d.fileName(), "mimeType", d.mimeType(), "size", d.fileSize(),
                    "sha256", d.sha256()));
        }
        full.put("summary", draft.get("summary"));
        List<Map<String, Object>> decisions = new ArrayList<>();
        for (Map<String, Object> r : rows(draft.get("decisions"))) {
            Map<String, Object> x = new LinkedHashMap<>(r);
            Long by = asLong(r.get("decidedById"));
            x.put("decidedBy", by == null || !byId.containsKey(by) ? null : person(byId.get(by)));
            decisions.add(x);
        }
        List<Map<String, Object>> actions = new ArrayList<>();
        for (Map<String, Object> r : rows(draft.get("actions"))) {
            Map<String, Object> x = new LinkedHashMap<>(r);
            Long owner = asLong(r.get("ownerId"));
            x.put("owner", owner == null || !byId.containsKey(owner) ? null : person(byId.get(owner)));
            actions.add(x);
        }
        List<Map<String, Object>> attendees = new ArrayList<>();
        for (Map<String, Object> r : rows(draft.get("attendees"))) {
            Map<String, Object> x = new LinkedHashMap<>(r);
            Long u = asLong(r.get("userId"));
            boolean matched = u != null && byId.containsKey(u);
            x.put("person", matched ? person(byId.get(u)) : null);
            x.put("matched", matched);
            attendees.add(x);
        }
        full.put("decisions", decisions);
        full.put("actions", actions);
        full.put("attendees", attendees);
        full.put("sourceLines", sourceLines(draft, d));
        full.put("unmatched", unmatched(draft, teamIds));
        List<String> blockers = blockers(draft, teamIds);
        full.put("canConfirm", blockers.isEmpty() && m.recordedBy().userId() == c.userId());
        full.put("confirmBlockers", blockers);
        full.put("access", accessMap(fa));
        return FieldPolicyService.visible(full, fa, DRAFT_STRUCTURAL);
    }

    /**
     * Owners and dates not placed yet, and attendee names that match nobody on the team: one entry per blank, with
     * the reader's raw text and its source line. Unmatched attendees are flagged only; they do not block confirm.
     */
    private static List<Map<String, Object>> unmatched(Map<String, Object> draft, Set<Long> teamIds) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows(draft.get("actions"))) {
            Long owner = asLong(r.get("ownerId"));
            if (owner == null || !teamIds.contains(owner)) {
                out.add(payload("item", r.get("id"), "field", "owner", "value", r.get("ownerRaw"), "sourceLine", r.get("sourceLine")));
            }
            if (r.get("dueDate") == null) {
                out.add(payload("item", r.get("id"), "field", "dueDate", "value", r.get("dueRaw"), "sourceLine", r.get("sourceLine")));
            }
        }
        for (Map<String, Object> r : rows(draft.get("attendees"))) {
            Long u = asLong(r.get("userId"));
            if (u == null || !teamIds.contains(u)) {
                out.add(payload("item", r.get("id"), "field", "attendee", "value", r.get("name"), "sourceLine", r.get("sourceLine")));
            }
        }
        return out;
    }

    /**
     * The numbered lines the reader read, so the check screen shows each row's source without reading the file again.
     * Kept in the draft since this version; an older draft has them only as the extracted text ("12: the line").
     */
    private List<Map<String, Object>> sourceLines(Map<String, Object> draft, MinutesRow d) {
        if (draft.get("sourceLines") instanceof List<?>) {
            return rows(draft.get("sourceLines"));
        }
        List<Map<String, Object>> out = new ArrayList<>();
        // Written as number + ": " + text, numbers rising; a continuation that happens to start "10:30" is not a line.
        java.util.regex.Pattern numbered = java.util.regex.Pattern.compile("^(\\d{1,9}): (.*)$");
        int last = 0;
        for (String line : dao.extractedText(d.minutesId()).orElse("").split("\n", -1)) {
            java.util.regex.Matcher m = numbered.matcher(line);
            if (m.matches() && Integer.parseInt(m.group(1)) > last) {
                last = Integer.parseInt(m.group(1));
                out.add(payload("number", last, "text", m.group(2)));
            } else if (!out.isEmpty()) {
                // A line that held a line break (a Word paragraph with a break, a table cell): it continues the last one.
                Map<String, Object> prev = out.get(out.size() - 1);
                prev.put("text", prev.get("text") + "\n" + line);
            }
        }
        return out;
    }

    private static List<String> blockers(Map<String, Object> draft, Set<Long> teamIds) {
        List<String> out = new ArrayList<>();
        Object s = draft.get("summary");
        if (s == null || s.toString().isBlank()) {
            out.add("the summary");
        }
        for (Map<String, Object> r : rows(draft.get("actions"))) {
            Long owner = asLong(r.get("ownerId"));
            String where = "action " + r.get("id") + (r.get("sourceLine") == null ? "" : " (line " + r.get("sourceLine") + ")");
            if (owner == null || !teamIds.contains(owner)) {
                out.add("an owner for " + where);
            }
            if (r.get("dueDate") == null) {
                out.add("a due date for " + where);
            }
        }
        return out;
    }

    private static Map<String, Object> draftJson(MinutesReader.Draft d, MinutesText text) {
        List<Map<String, Object>> decisions = new ArrayList<>();
        int i = 0;
        for (DraftDecision x : d.decisions()) {
            decisions.add(payload("id", "d" + (++i), "text", cut(x.text()), "decidedById", x.decidedById(),
                    "decidedByRaw", cut(x.decidedByRaw()), "reason", cut(x.reason()), "sourceLine", x.sourceLine()));
        }
        List<Map<String, Object>> actions = new ArrayList<>();
        i = 0;
        for (DraftAction x : d.actions()) {
            actions.add(payload("id", "a" + (++i), "text", cut(x.text()), "ownerId", x.ownerId(), "ownerRaw", cut(x.ownerRaw()),
                    "dueDate", x.dueDate() == null ? null : x.dueDate().toString(), "dueRaw", cut(x.dueRaw()),
                    "sourceLine", x.sourceLine()));
        }
        List<Map<String, Object>> attendees = new ArrayList<>();
        i = 0;
        for (DraftAttendee x : d.attendees()) {
            attendees.add(payload("id", "p" + (++i), "name", cut(x.name()), "userId", x.userId(), "sourceLine", x.sourceLine()));
        }
        List<Map<String, Object>> lines = new ArrayList<>();
        for (MinutesText.Line l : text.lines()) {
            lines.add(payload("number", l.number(), "text", cut(l.text() == null ? "" : l.text())));
        }
        return payload("summary", d.summary(), "decisions", decisions, "actions", actions, "attendees", attendees,
                "sourceLines", lines);
    }

    /**
     * Replaces the attendee rows. A kept id keeps the name as the minutes wrote it and its source line; a new row
     * names a team member by {@code userId}. {@code userId} may be cleared (null) to leave a name unmatched.
     */
    private static List<Map<String, Object>> editAttendees(List<Map<String, Object>> old, Object raw, List<Person> team) {
        if (!(raw instanceof List<?> list)) {
            throw new ApiException(ErrorCode.VAL_FMT, "attendees must be a list of rows.", "attendees");
        }
        if (list.size() > 100) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Keep attendees to 100 people.", "attendees");
        }
        Map<Long, Person> byId = team.stream().collect(Collectors.toMap(Person::userId, p -> p));
        Map<String, Map<String, Object>> before = new HashMap<>();
        old.forEach(r -> before.put(String.valueOf(r.get("id")), r));
        int next = old.stream().map(r -> String.valueOf(r.get("id")).substring(1)).filter(x -> x.matches("\\d{1,6}"))
                .mapToInt(Integer::parseInt).max().orElse(0);
        List<Map<String, Object>> out = new ArrayList<>();
        Set<String> seen = new TreeSet<>();
        Set<Long> people = new TreeSet<>();
        for (Object o : list) {
            if (!(o instanceof Map<?, ?> row)) {
                throw new ApiException(ErrorCode.VAL_FMT, "Each row in attendees must be an object.", "attendees");
            }
            Object idRaw = row.get("id");
            Map<String, Object> was = idRaw == null ? null : before.get(String.valueOf(idRaw));
            String id = was != null ? String.valueOf(idRaw) : "p" + (++next);
            if (!seen.add(id)) {
                throw new ApiException(ErrorCode.VAL_FMT, "Row " + id + " appears twice in attendees.", "attendees");
            }
            Long u = asLongField(row.get("userId"), "attendees.userId");
            if (u != null && !byId.containsKey(u)) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "Attendee " + id + " is not on this deal's team.", "attendees.userId");
            }
            if (u != null && !people.add(u)) {
                throw new ApiException(ErrorCode.VAL_FMT, byId.get(u).name() + " is listed twice in attendees.", "attendees");
            }
            String name = was != null ? (String) was.get("name") : u != null ? byId.get(u).name() : null;
            if (name == null) {
                throw new ApiException(ErrorCode.VAL_REQ, "A new attendee needs a person from the deal team.", "attendees.userId");
            }
            out.add(payload("id", id, "name", name, "userId", u, "sourceLine", was == null ? null : was.get("sourceLine")));
        }
        return out;
    }

    /** Keeps reader output within the column size: confirm writes these texts to 4000-byte columns. */
    private static String cut(String s) {
        if (s == null) {
            return null;
        }
        String v = s.length() > MAX_TEXT ? s.substring(0, MAX_TEXT) : s;
        while (v.getBytes(StandardCharsets.UTF_8).length > MAX_TEXT) {
            v = v.substring(0, v.length() - 1);
        }
        return v;
    }

    /** Replaces a row list with the edited one, validating each row. Kept ids keep their source line and raw text. */
    private List<Map<String, Object>> editRows(List<Map<String, Object>> old, Object raw, String field, Set<Long> teamIds,
                                               boolean actions) {
        if (!(raw instanceof List<?> list)) {
            throw new ApiException(ErrorCode.VAL_FMT, field + " must be a list of rows.", field);
        }
        if (list.size() > 200) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Keep " + field + " to 200 rows.", field);
        }
        Map<String, Map<String, Object>> byId = new HashMap<>();
        old.forEach(r -> byId.put(String.valueOf(r.get("id")), r));
        int next = old.stream().map(r -> String.valueOf(r.get("id")).substring(1)).filter(s -> s.matches("\\d{1,6}"))
                .mapToInt(Integer::parseInt).max().orElse(0);
        List<Map<String, Object>> out = new ArrayList<>();
        Set<String> seen = new TreeSet<>();
        for (Object o : list) {
            if (!(o instanceof Map<?, ?> row)) {
                throw new ApiException(ErrorCode.VAL_FMT, "Each row in " + field + " must be an object.", field);
            }
            Object idRaw = row.get("id");
            Map<String, Object> before = idRaw == null ? null : byId.get(String.valueOf(idRaw));
            String id = before != null ? String.valueOf(idRaw) : (actions ? "a" : "d") + (++next);
            if (!seen.add(id)) {
                throw new ApiException(ErrorCode.VAL_FMT, "Row " + id + " appears twice in " + field + ".", field);
            }
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("id", id);
            r.put("text", text(row.get("text"), field + ".text", MAX_TEXT, true));
            if (actions) {
                Long owner = asLongField(row.get("ownerId"), field + ".ownerId");
                if (owner != null && !teamIds.contains(owner)) {
                    throw new ApiException(ErrorCode.VAL_UNKNOWN, "The owner of " + id + " is not on this deal's team.",
                            field + ".ownerId");
                }
                r.put("ownerId", owner);
                r.put("ownerRaw", before == null ? null : before.get("ownerRaw"));
                r.put("dueDate", date(row.get("dueDate"), field + ".dueDate"));
                r.put("dueRaw", before == null ? null : before.get("dueRaw"));
            } else {
                Long by = asLongField(row.get("decidedById"), field + ".decidedById");
                if (by != null && !teamIds.contains(by)) {
                    throw new ApiException(ErrorCode.VAL_UNKNOWN, "The person who decided " + id + " is not on this deal's team.",
                            field + ".decidedById");
                }
                r.put("decidedById", by);
                r.put("decidedByRaw", before == null ? null : before.get("decidedByRaw"));
                r.put("reason", text(row.get("reason"), field + ".reason", MAX_TEXT, false));
            }
            r.put("sourceLine", before == null ? null : before.get("sourceLine"));
            out.add(r);
        }
        return out;
    }

    // ================================================================== actions and decisions

    /** My actions across every deal: the actions I own, wherever they came from. */
    public List<Map<String, Object>> myActions(Caller c) {
        policy.requireScreen(SCREEN_ACTIONS, c.roles());
        Map<Long, Set<String>> rolesByBid = new HashMap<>();
        List<Map<String, Object>> out = new ArrayList<>();
        for (ActionRow a : dao.actionsOfOwner(c.userId())) {
            Set<String> roles = rolesByBid.computeIfAbsent(a.bidId(), id -> rolesOnBid(c, a.bidRef()));
            out.add(actionView(c, roles, a));
        }
        return out;
    }

    private Set<String> rolesOnBid(Caller c, String bidRef) {
        BidRow b = bid(bidRef);
        ScopedRecord rec = new ScopedRecord(b.buCode(), b.productLine(), b.regionCode(), b.oppType(), null);
        return access.rolesOn(c, rec, team(b.bidId(), c));
    }

    /** A deal's actions that come from meetings this person may see, plus any they own. */
    public List<Map<String, Object>> bidActions(Caller c, String bidRef) {
        BidRow b = bid(bidRef);
        Opened o = openBid(c, b, "MEETING_READ");
        policy.requireScreen(SCREEN_ACTIONS, o.roles());
        Map<Long, Boolean> visible = visibleMeetings(c, o, b.bidId());
        List<Map<String, Object>> out = new ArrayList<>();
        for (ActionRow a : dao.actionsOfBid(b.bidId())) {
            if (a.owner().userId() == c.userId() || visible.getOrDefault(a.meetingId(), false)) {
                out.add(actionView(c, o.roles(), a));
            }
        }
        return out;
    }

    /** The deal's decision log (DS-MTG-04), from meetings this person may see. */
    public List<Map<String, Object>> decisions(Caller c, String bidRef) {
        BidRow b = bid(bidRef);
        Opened o = openBid(c, b, "MEETING_READ");
        policy.requireScreen(SCREEN_DECISIONS, o.roles());
        Map<Long, Boolean> visible = visibleMeetings(c, o, b.bidId());
        return dao.decisionsOfBid(b.bidId()).stream().filter(d -> visible.getOrDefault(d.meetingId(), false))
                .map(MeetingService::decisionMap).toList();
    }

    private Map<Long, Boolean> visibleMeetings(Caller c, Opened o, long bidId) {
        List<MeetingRow> all = dao.meetings(bidId);
        Set<Long> attended = dao.attended(all.stream().map(MeetingRow::meetingId).toList(), c.userId());
        Map<Long, Boolean> out = new HashMap<>();
        for (MeetingRow m : all) {
            out.put(m.meetingId(), canSee(m, c, o.roles(), attended.contains(m.meetingId())));
        }
        return out;
    }

    /**
     * Updates an action: text, owner and due date (bid manager and account lead), status and closing note (its owner,
     * the bid manager and the account lead). Closing (Done or Dropped) needs a closing note.
     */
    @Transactional
    public Map<String, Object> updateAction(Caller c, long actionId, Long ifMatch, Map<String, Object> body) {
        ActionRow a = dao.action(actionId).orElseThrow(() -> actionNotFound(actionId));
        BidRow b = bid(a.bidRef());
        Opened o = openBid(c, b, "ACTION_WORK");
        policy.requireScreen(SCREEN_ACTIONS, o.roles());
        boolean owner = a.owner().userId() == c.userId();
        if (!owner && !visibleMeetings(c, o, b.bidId()).getOrDefault(a.meetingId(), false)) {
            throw actionNotFound(actionId);
        }
        long version = requireVersion(ifMatch);
        Map<String, Object> in = body == null ? Map.of() : body;
        Set<String> writable = Set.of("text", "owner", "dueDate", "status", "closingNote");
        for (String k : in.keySet()) {
            if (!writable.contains(k)) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "An action has no field called " + k + " that can be changed.", k);
            }
        }
        if (in.isEmpty()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Nothing to change was sent.");
        }
        refuseUnlessEditable(c, o, SCREEN_ACTIONS, List.of("action"), new RecordRelation(owner, false), in.keySet(),
                "ACTION", String.valueOf(actionId));
        if (a.version() != version) {
            throw stale();
        }
        String text = in.containsKey("text") ? text(in.get("text"), "text", MAX_TEXT, true) : a.text();
        long ownerId = a.owner().userId();
        if (in.containsKey("owner")) {
            String login = text(in.get("owner"), "owner", 60, true);
            ownerId = dao.bidTeam(b.bidId()).stream().filter(p -> p.login().equals(login)).map(Person::userId).findFirst()
                    .orElseThrow(() -> new ApiException(ErrorCode.VAL_UNKNOWN, login + " is not on this deal's team.", "owner"));
        }
        LocalDate due = a.dueDate();
        if (in.containsKey("dueDate")) {
            String d = date(in.get("dueDate"), "dueDate");
            if (d == null) {
                throw new ApiException(ErrorCode.VAL_REQ, "An action needs a due date.", "dueDate");
            }
            due = LocalDate.parse(d);
        }
        String status = in.containsKey("status") ? code(in.get("status"), "status", "ACTION_STATUS", true) : a.status();
        String note = in.containsKey("closingNote") ? text(in.get("closingNote"), "closingNote", MAX_TEXT, false) : a.closingNote();
        boolean closing = CLOSED.contains(status);
        if (closing && (note == null || note.isBlank())) {
            throw new ApiException(ErrorCode.VAL_REQ, "Say what was done, or why it was dropped, before closing the action.",
                    "closingNote");
        }
        boolean wasClosed = CLOSED.contains(a.status());
        Long closedBy = closing ? (wasClosed && a.closedBy() != null ? a.closedBy().userId() : c.userId()) : null;
        boolean dueChanged = !Objects.equals(due, a.dueDate());
        boolean closingNow = closing && !wasClosed;
        boolean reopened = wasClosed && !closing;
        if (dao.updateAction(actionId, version, text, ownerId, due, status, note, closedBy, closingNow,
                dueChanged || reopened, c.login()) == 0) {
            throw stale();
        }
        Map<String, Object> detail = payload("fields", new TreeSet<>(in.keySet()), "status", status);
        String agg = String.valueOf(actionId);
        if (ownerId != a.owner().userId() || dueChanged) {
            outbox.publish("action.assigned", "ACTION", agg, payload("bid", b.bidRef(), "action", actionId, "owner", ownerId,
                    "dueDate", due.toString()));
        }
        if (closing && !wasClosed) {
            outbox.publish("action.closed", "ACTION", agg, payload("bid", b.bidRef(), "action", actionId, "status", status,
                    "meeting", a.meetingId()));
            record(c, "action.closed", "ACTION", agg, b.buCode(), b.productLine(), detail);
        } else {
            record(c, "action.updated", "ACTION", agg, b.buCode(), b.productLine(), detail);
        }
        return actionView(c, o.roles(), dao.action(actionId).orElseThrow());
    }

    private static ApiException actionNotFound(long id) {
        return new ApiException(ErrorCode.NOT_FOUND, "There is no action " + id + " you can open.");
    }

    private Map<String, Object> actionView(Caller c, Set<String> roles, ActionRow a) {
        boolean owner = a.owner().userId() == c.userId();
        Map<String, FieldAccess> fa = FieldPolicyService.resolve(policy.rules(SCREEN_ACTIONS, "action"), roles,
                new RecordRelation(owner, false));
        Map<String, Object> full = new LinkedHashMap<>();
        full.put("id", a.actionId());
        full.put("bidRef", a.bidRef());
        full.put("dealName", a.dealName());
        full.put("version", a.version());
        full.put("text", a.text());
        full.put("owner", person(a.owner()));
        full.put("dueDate", a.dueDate() == null ? null : a.dueDate().toString());
        full.put("status", a.status());
        full.put("closingNote", a.closingNote());
        full.put("closed", CLOSED.contains(a.status()));
        full.put("closedBy", a.closedBy() == null ? null : person(a.closedBy()));
        full.put("closedAt", a.closedAt());
        full.put("overdue", !CLOSED.contains(a.status()) && a.dueDate() != null && a.dueDate().isBefore(businessDate.today()));
        full.put("sourceMeeting", payload("id", a.meetingId(), "title", a.meetingTitle()));
        full.put("sourceLine", a.sourceLine());
        full.put("access", accessMap(fa));
        return FieldPolicyService.visible(full, fa, ACTION_STRUCTURAL);
    }

    private static Map<String, Object> actionBrief(ActionRow a) {
        return payload("id", a.actionId(), "text", a.text(), "owner", person(a.owner()), "dueDate",
                a.dueDate() == null ? null : a.dueDate().toString(), "status", a.status(), "sourceLine", a.sourceLine());
    }

    private static Map<String, Object> decisionMap(DecisionRow d) {
        return payload("id", d.decisionId(), "bidRef", d.bidRef(), "dealName", d.dealName(), "text", d.text(), "decidedBy", d.decidedBy() == null ? null : person(d.decidedBy()),
                "reason", d.reason(), "sourceMeeting", payload("id", d.meetingId(), "title", d.meetingTitle(),
                        "meetingAt", d.meetingAt()), "sourceLine", d.sourceLine(), "recordedAt", d.createdAt());
    }

    // ================================================================== plumbing

    /** Refuses, and audits the refusal on its own, when any written field is not editable for this person. */
    private void refuseUnlessEditable(Caller c, Opened o, String screen, List<String> resources, RecordRelation rel,
                                      Set<String> keys, String entityType, String entityId) {
        List<FieldRule> rules = new ArrayList<>();
        resources.forEach(r -> rules.addAll(policy.rules(screen, r)));
        Map<String, FieldAccess> fa = FieldPolicyService.resolve(rules, o.roles(), rel);
        Refusal r = FieldPolicyService.firstRefusal(new TreeSet<>(keys), fa);
        if (r != null) {
            throw new ApiException(r.code(), r.code() == ErrorCode.FIELD_READ_ONLY
                    ? "You can read " + r.field() + " here but not change it." : "You cannot change " + r.field() + " here.",
                    r.field()).audited(new AuditService.Entry(c.login(), "field.write.refused", entityType, entityId, o.bu(),
                    "PRODUCT_LINE", o.productLine(), Map.of("screen", screen, "field", r.field(), "code", r.code().code())));
        }
    }

    private void record(Caller c, String action, String type, String id, String bu, String pl, Map<String, ?> detail) {
        audit.record(new AuditService.Entry(c.login(), action, type, id, bu, "PRODUCT_LINE", pl, detail));
    }

    private String code(Object raw, String field, String list, boolean required) {
        String v = text(raw, field, 60, required);
        if (v == null) {
            return null;
        }
        if (!dao.listValues(list).contains(v)) {
            throw new ApiException(ErrorCode.VAL_UNKNOWN, v + " is not a value of " + field + ".", field);
        }
        return v;
    }

    private static String text(Object raw, String field, int max, boolean required) {
        if (raw == null || (raw instanceof String s && s.isBlank())) {
            if (required) {
                throw new ApiException(ErrorCode.VAL_REQ, field + " is required.", field);
            }
            return null;
        }
        if (!(raw instanceof String s)) {
            throw new ApiException(ErrorCode.VAL_FMT, field + " must be text.", field);
        }
        String v = s.strip();
        if (v.getBytes(StandardCharsets.UTF_8).length > max) {
            throw new ApiException(ErrorCode.VAL_RANGE, field + " is too long.", field);
        }
        return v;
    }

    private static List<String> strings(Object raw, String field) {
        if (raw == null) {
            return List.of();
        }
        if (!(raw instanceof List<?> l) || l.stream().anyMatch(x -> !(x instanceof String))) {
            throw new ApiException(ErrorCode.VAL_FMT, field + " must be a list of logins.", field);
        }
        if (l.size() > 100) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Keep attendees to 100 people.", field);
        }
        return l.stream().map(x -> ((String) x).strip()).distinct().toList();
    }

    private static Instant instant(Object raw, String field) {
        String v = text(raw, field, 40, true);
        try {
            return OffsetDateTime.parse(v).toInstant();
        } catch (DateTimeParseException e) {
            try {
                return LocalDateTime.parse(v).toInstant(ZoneOffset.UTC);
            } catch (DateTimeParseException e2) {
                throw new ApiException(ErrorCode.VAL_FMT, field + " must be a date and time, for example 2026-12-09T10:00:00Z.", field);
            }
        }
    }

    private static String date(Object raw, String field) {
        if (raw == null || (raw instanceof String s && s.isBlank())) {
            return null;
        }
        if (!(raw instanceof String s)) {
            throw new ApiException(ErrorCode.VAL_FMT, field + " must be a date, for example 2026-12-18.", field);
        }
        LocalDate d;
        try {
            d = LocalDate.parse(s.strip());
        } catch (DateTimeParseException e) {
            throw new ApiException(ErrorCode.VAL_FMT, field + " must be a date, for example 2026-12-18.", field);
        }
        if (d.getYear() < 2000 || d.getYear() > 2100) {
            throw new ApiException(ErrorCode.VAL_RANGE, field + " is out of range.", field);
        }
        return d.toString();
    }

    private static long requireVersion(Long ifMatch) {
        if (ifMatch == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Send If-Match with the version you read, so you act on what you saw.",
                    "version");
        }
        return ifMatch;
    }

    private static ApiException stale() {
        return new ApiException(ErrorCode.VERSION_STALE, "Someone changed this since you opened it. Open it again.");
    }

    private Map<String, Object> parse(String s) {
        try {
            return json.readValue(s, new TypeReference<LinkedHashMap<String, Object>>() { });
        } catch (Exception e) {
            throw new IllegalStateException("Draft minutes could not be read", e);
        }
    }

    private String toJson(Object o) {
        try {
            return json.writeValueAsString(o);
        } catch (Exception e) {
            throw new IllegalStateException("Draft minutes could not be written", e);
        }
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> rows(Object o) {
        return o instanceof List<?> l ? (List<Map<String, Object>>) l : List.of();
    }

    private static Long asLong(Object o) {
        return o instanceof Number n ? n.longValue() : null;
    }

    private static Long asLongField(Object o, String field) {
        if (o == null) {
            return null;
        }
        if (o instanceof Number n && n.doubleValue() == n.longValue()) {
            return n.longValue();
        }
        throw new ApiException(ErrorCode.VAL_FMT, field + " must be a person's id.", field);
    }

    private static Integer asInt(Object o) {
        return o instanceof Number n ? n.intValue() : null;
    }

    static Map<String, Object> payload(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }

    private static Map<String, Object> person(Person p) {
        return payload("userId", p.userId(), "login", p.login(), "name", p.name());
    }

    private static Map<String, String> accessMap(Map<String, FieldAccess> fa) {
        Map<String, String> out = new LinkedHashMap<>();
        fa.forEach((k, a) -> out.put(k, a.name().toLowerCase()));
        return out;
    }

    private static String safeName(String name) {
        if (name == null) {
            return null;
        }
        String base = name.replace('\\', '/');
        base = base.substring(base.lastIndexOf('/') + 1).strip();
        return base.length() > 200 ? base.substring(base.length() - 200) : base;
    }

    static String sha256(byte[] b) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
