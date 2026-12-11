package com.intellect.dealstudio.room;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.iam.AccessService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.ScopedRecord;
import com.intellect.dealstudio.jobs.OutboxService;

/**
 * The seller's side of a room, in the studio: buying-team access (DS-SEL-01: invite by role, extend, expire, reissue,
 * remove), answering the guests' questions (DR-ROOM-09), our side of the plan (DR-ROOM-10) and publishing a new version
 * (DS-STU-03).
 *
 * <p>Checks, in order: a usable sign-in (the staff interceptor, 401), the room (404), the screen for the roles the person
 * holds on the room's deal team (403 ACCESS-SCREEN), the version (412), the input (422), the state (409).
 *
 * <p>A personal link is shown to the seller once, in the answer to an invite or reissue. Only its hash is kept.
 */
@Service
public class RoomSellerService {

    static final String ACCESS = "DS-SEL-01";
    static final String PUBLISH = "DS-STU-03";
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

    private final RoomDao dao;
    private final RoomService rooms;
    private final RoomPublisher publisher;
    private final RoomClock clock;
    private final GuestTokens tokens;
    private final AccessService access;
    private final AuditService audit;
    private final OutboxService outbox;
    private final String linkBase;
    private final int linkDays;
    private final int warnDays;

    public RoomSellerService(RoomDao dao, RoomService rooms, RoomPublisher publisher, RoomClock clock, GuestTokens tokens,
                             AccessService access, AuditService audit, OutboxService outbox,
                             @Value("${dealstudio.room.link-base:http://localhost:4241/invite}") String linkBase,
                             @Value("${dealstudio.room.link-days:14}") int linkDays,
                             @Value("${dealstudio.room.warn-days:3}") int warnDays) {
        this.dao = dao;
        this.rooms = rooms;
        this.publisher = publisher;
        this.clock = clock;
        this.tokens = tokens;
        this.access = access;
        this.audit = audit;
        this.outbox = outbox;
        this.linkBase = linkBase;
        this.linkDays = linkDays;
        this.warnDays = warnDays;
    }

    // ------------------------------------------------------------------ access

    private Set<String> rolesOn(Caller c, RoomDao.RoomRow r) {
        return access.rolesOn(c, new ScopedRecord(r.buCode(), r.productLine(), r.regionCode(), r.oppType(), r.roomId()),
                () -> r.bidId() != null
                        ? dao.onBidTeam(r.bidId(), c.userId())
                        : (r.ownerId() == c.userId() || c.roles().contains("SEL") || c.roles().contains("FAP")));
    }

    private record Opened(RoomDao.RoomRow room, Set<String> modes) {
        boolean works() {
            return modes.contains("work");
        }
    }

    private Opened open(Caller c, String roomRef, String screen, boolean write) {
        RoomDao.RoomRow room = dao.room(roomRef).orElseThrow(() -> new RoomRefusal("NOT-FOUND", "There is no such room."));
        Set<String> modes = dao.modes(screen, rolesOn(c, room));
        if (modes.isEmpty()) {
            throw new RoomRefusal("ACCESS-SCREEN", "None of your roles opens this page.");
        }
        if (write && !modes.contains("work")) {
            throw new RoomRefusal("ACCESS-SCREEN", "Your roles read this page only.");
        }
        return new Opened(room, modes);
    }

    // ------------------------------------------------------------------ rooms

    @Transactional(readOnly = true)
    public Map<String, Object> listRooms(Caller c) {
        if (dao.modes(ACCESS, c.roles()).isEmpty()) {
            throw new RoomRefusal("ACCESS-SCREEN", "None of your roles opens this page.");
        }
        List<Map<String, Object>> items = new ArrayList<>();
        for (RoomDao.RoomRow r : dao.rooms()) {
            if (dao.modes(ACCESS, rolesOn(c, r)).isEmpty()) {
                continue;
            }
            Map<String, Object> m = new LinkedHashMap<>(RoomViews.roomRef(r));
            RoomPublisher.Published live = publisher.live(r);
            if (live != null) {
                m.put("snapshot", live.ref());
            }
            m.put("guests", dao.seats(r.roomId()).stream().filter(s -> !"REMOVED".equals(s.state())).count());
            m.put("waiting", dao.questions(r.roomId()).stream().filter(q -> q.answer() == null).count());
            items.add(m);
        }
        return Map.of("items", items);
    }

    // ------------------------------------------------------------------ DS-SEL-01 buying-team access

    @Transactional(readOnly = true)
    public Map<String, Object> listGuests(Caller c, String roomRef) {
        return guestList(open(c, roomRef, ACCESS, false).room());
    }

    private Map<String, Object> guestList(RoomDao.RoomRow room) {
        LocalDate today = clock.today();
        List<Map<String, Object>> roles = new ArrayList<>();
        for (String code : RoomViews.ROLE_CODES) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("code", code);
            r.put("title", RoomViews.ROLE_TITLES.get(code));
            roles.add(r);
        }
        Map<String, Object> defaults = new LinkedHashMap<>();
        defaults.put("linkDays", linkDays);
        defaults.put("warnDays", warnDays);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("room", RoomViews.roomRef(room));
        m.put("businessDate", today.toString());
        m.put("roles", roles);
        m.put("defaults", defaults);
        m.put("items", dao.seats(room.roomId()).stream().map(s -> RoomViews.guest(s, today, warnDays)).toList());
        return m;
    }

    private record Draft(String name, String email, String role, int days, RoomDao.Seat removed) {
    }

    /** Reads and checks an invite's details; the email is compared and kept in lower case. */
    private Draft draft(RoomDao.RoomRow room, Map<String, Object> b) {
        Map<String, Object> body = b == null ? Map.of() : b;
        String name = body.get("name") instanceof String s ? s.trim() : "";
        String email = body.get("email") instanceof String s ? s.trim().toLowerCase(Locale.ROOT) : "";
        if (name.isEmpty()) {
            throw new RoomRefusal("VAL-REQ", "Write their name.", "name");
        }
        if (name.length() > 200) {
            throw new RoomRefusal("VAL-LEN", "Keep the name under 200 characters.", "name");
        }
        if (email.isEmpty()) {
            throw new RoomRefusal("VAL-REQ", "Write their work email.", "email");
        }
        if (email.length() > 200 || !EMAIL.matcher(email).matches()) {
            throw new RoomRefusal("VAL-FMT", "That does not look like an email address.", "email");
        }
        Object role = body.get("role");
        if (!(role instanceof String r) || !RoomViews.ROLE_CODES.contains(r)) {
            throw new RoomRefusal("VAL-RANGE", "Choose their role on the prospect team.", "role");
        }
        int days = RoomViews.linkDays(body.get("linkDays"), linkDays, "linkDays");
        RoomDao.Seat removed = null;
        for (RoomDao.Seat s : dao.seats(room.roomId())) {
            if (s.email().equalsIgnoreCase(email)) {
                if (!"REMOVED".equals(s.state())) {
                    throw new RoomRefusal("ROOM-GUEST-EXISTS", s.name() + " already has a seat in this room. Reissue their link instead.",
                            "email");
                }
                removed = s;
            }
        }
        return new Draft(name, email, r, days, removed);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> preview(Caller c, String roomRef, Map<String, Object> body) {
        Opened o = open(c, roomRef, ACCESS, true);
        Draft d = draft(o.room(), body);
        LocalDate until = clock.today().plusDays(d.days());
        String first = d.name().split("\\s+")[0];
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("to", d.name() + " <" + d.email() + ">");
        m.put("subject", "Your deal room: " + o.room().title());
        m.put("body", List.of(
                "Dear " + first + ",",
                c.displayName() + " has invited you to the " + o.room().bank() + " deal room, as "
                        + RoomViews.ROLE_TITLES.get(d.role()) + ".",
                "It holds what we heard from you, our answers to your requirements and the plan we agreed. You will see the pages for your role.",
                "Your personal link works until " + RoomViews.sayDate(until) + ". Please do not forward it: it opens the room as you.",
                c.displayName()));
        m.put("linkExpiresOn", until.toString());
        return m;
    }

    /** Invites one person. A retry with the same Idempotency-Key answers the same seat and the same link. */
    @Transactional
    public Map<String, Object> invite(Caller c, String roomRef, String key, Map<String, Object> body) {
        Opened o = open(c, roomRef, ACCESS, true);
        RoomDao.RoomRow room = o.room();
        LocalDate today = clock.today();
        String k = key == null || key.isBlank() ? null : key.trim();
        RoomViews.checkKey(k);
        // The room lock first: a retry or a second invite for the same email waits, then finds the first seat.
        dao.lock(room.roomId());
        if (k != null) {
            var again = dao.seatByKey(room.roomId(), k);
            if (again.isPresent()) {
                RoomDao.Seat s = again.get();
                String link = dao.liveInvite(s.guestId()).map(id -> linkBase + "?token=" + tokens.inviteToken(id)).orElse(linkBase);
                return issued(s, today, link, s.linkExpiresOn());
            }
        }
        Draft d = draft(room, body);
        Instant at = clock.now();
        LocalDate until = today.plusDays(d.days());
        long guestId;
        if (d.removed() != null) {
            guestId = d.removed().guestId();
            dao.reseat(guestId, d.name(), d.role(), until, c.displayName(), c.login(), at, k);
            dao.revokeInvites(guestId, c.login(), at);
        } else {
            guestId = dao.insertSeat(room.roomId(), d.email(), d.name(), d.role(), until, c.displayName(), c.login(), at, k,
                    room.buCode(), room.ref());
        }
        String link = newLink(guestId, room, c, at, until);
        audit.record(new AuditService.Entry(c.login(), "room.guest.invite", "ROOM_GUEST", String.valueOf(guestId), room.buCode(),
                "ROOM", room.ref(), Map.of("role", d.role(), "linkExpiresOn", until.toString())));
        outbox.publish("prospect.invited", "ROOM", room.ref(), Map.of("room", room.ref(), "guest", guestId, "role", d.role(),
                "linkExpiresOn", until.toString()));
        return issued(dao.seat(guestId).orElseThrow(), today, link, until);
    }

    private String newLink(long guestId, RoomDao.RoomRow room, Caller c, Instant at, LocalDate until) {
        long inviteId = dao.insertInvite(guestId, room.roomId(), c.login(), at, until);
        String token = tokens.inviteToken(inviteId);
        dao.setInviteHash(inviteId, GuestTokens.hash(token));
        return linkBase + "?token=" + token;
    }

    private Map<String, Object> issued(RoomDao.Seat s, LocalDate today, String link, LocalDate expiresOn) {
        Map<String, Object> invite = new LinkedHashMap<>();
        invite.put("link", link);
        invite.put("expiresOn", expiresOn.toString());
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("guest", RoomViews.guest(s, today, warnDays));
        m.put("invite", invite);
        return m;
    }

    /** One seat of this room, at the version the seller saw. */
    private RoomDao.Seat seat(RoomDao.RoomRow room, long guestId, String ifMatch) {
        RoomDao.Seat s = dao.seat(guestId).filter(x -> x.roomId() == room.roomId())
                .orElseThrow(() -> new RoomRefusal("NOT-FOUND", "That person is not on this room."));
        RoomViews.checkVersion(RoomViews.ifMatch(ifMatch), s.version());
        return s;
    }

    private static String reopened(RoomDao.Seat s) {
        if (!"EXPIRED".equals(s.state())) {
            return s.state();
        }
        return s.lastSeenAt() != null ? "ACTIVE" : "INVITED";
    }

    private void save(Caller c, RoomDao.RoomRow room, RoomDao.Seat s, String state, LocalDate until, String action) {
        if (dao.updateSeat(s.guestId(), s.version(), state, until, c.login(), clock.now()) != 1) {
            throw new RoomRefusal("VERSION-STALE", RoomRefusal.STALE);
        }
        audit.record(new AuditService.Entry(c.login(), action, "ROOM_GUEST", String.valueOf(s.guestId()), room.buCode(), "ROOM",
                room.ref(), Map.of("state", state, "linkExpiresOn", until.toString())));
    }

    @Transactional
    public Map<String, Object> extend(Caller c, String roomRef, long guestId, String ifMatch, Map<String, Object> body) {
        RoomDao.RoomRow room = open(c, roomRef, ACCESS, true).room();
        RoomDao.Seat s = seat(room, guestId, ifMatch);
        if ("REMOVED".equals(s.state())) {
            throw new RoomRefusal("ROOM-GUEST-STATE", "This person was removed. Invite them again if they need access.");
        }
        int days = RoomViews.linkDays(body == null ? null : body.get("days"), linkDays, "days");
        LocalDate today = clock.today();
        LocalDate from = "expired".equals(RoomViews.status(s, today)) ? today : s.linkExpiresOn();
        save(c, room, s, reopened(s), from.plusDays(days), "room.guest.extend");
        return RoomViews.guest(dao.seat(guestId).orElseThrow(), today, warnDays);
    }

    /** Ends the link today: it stops at once, and so does every session opened with it. */
    @Transactional
    public Map<String, Object> expire(Caller c, String roomRef, long guestId, String ifMatch) {
        RoomDao.RoomRow room = open(c, roomRef, ACCESS, true).room();
        RoomDao.Seat s = seat(room, guestId, ifMatch);
        LocalDate today = clock.today();
        String st = RoomViews.status(s, today);
        if (!RoomViews.usable(s, today)) {
            throw new RoomRefusal("ROOM-GUEST-STATE", "removed".equals(st) ? "This person was removed." : "This link has already ended.");
        }
        save(c, room, s, s.state(), today.minusDays(1), "room.guest.expire");
        dao.endSessions(guestId, clock.realNow());
        return RoomViews.guest(dao.seat(guestId).orElseThrow(), today, warnDays);
    }

    /** A new link (the earlier ones stop working) running for the days asked, from today. */
    @Transactional
    public Map<String, Object> reissue(Caller c, String roomRef, long guestId, String ifMatch, Map<String, Object> body) {
        RoomDao.RoomRow room = open(c, roomRef, ACCESS, true).room();
        RoomDao.Seat s = seat(room, guestId, ifMatch);
        if ("REMOVED".equals(s.state())) {
            throw new RoomRefusal("ROOM-GUEST-STATE", "This person was removed. Invite them again if they need access.");
        }
        int days = RoomViews.linkDays(body == null ? null : body.get("days"), linkDays, "days");
        LocalDate today = clock.today();
        LocalDate until = today.plusDays(days);
        Instant at = clock.now();
        save(c, room, s, reopened(s), until, "room.guest.reissue");
        dao.revokeInvites(guestId, c.login(), at);
        // Sessions opened with an earlier link end too: a reissue is how a forwarded link is cut off.
        dao.endSessions(guestId, clock.realNow());
        String link = newLink(guestId, room, c, at, until);
        outbox.publish("prospect.invited", "ROOM", room.ref(), Map.of("room", room.ref(), "guest", guestId, "role", s.role(),
                "linkExpiresOn", until.toString(), "reissued", true));
        return issued(dao.seat(guestId).orElseThrow(), today, link, until);
    }

    @Transactional
    public Map<String, Object> remove(Caller c, String roomRef, long guestId, String ifMatch) {
        RoomDao.RoomRow room = open(c, roomRef, ACCESS, true).room();
        RoomDao.Seat s = seat(room, guestId, ifMatch);
        if ("REMOVED".equals(s.state())) {
            throw new RoomRefusal("ROOM-GUEST-STATE", "This person was removed.");
        }
        save(c, room, s, "REMOVED", s.linkExpiresOn(), "room.guest.remove");
        dao.revokeInvites(guestId, c.login(), clock.now());
        dao.endSessions(guestId, clock.realNow());
        return RoomViews.guest(dao.seat(guestId).orElseThrow(), clock.today(), warnDays);
    }

    // ------------------------------------------------------------------ DR-ROOM-09 answering questions

    @Transactional(readOnly = true)
    public Map<String, Object> listQuestions(Caller c, String roomRef) {
        Opened o = open(c, roomRef, RoomService.QUESTIONS, false);
        // Waiting first, oldest first (first asked, first answered); then answered, newest first.
        Comparator<RoomDao.Question> waiting = Comparator.comparing(RoomDao.Question::askedAt).thenComparing(RoomDao.Question::no);
        List<RoomDao.Question> qs = new ArrayList<>(dao.questions(o.room().roomId()));
        qs.sort((a, b) -> {
            boolean aa = a.answer() != null;
            boolean bb = b.answer() != null;
            if (aa != bb) {
                return aa ? 1 : -1;
            }
            return aa ? waiting.compare(b, a) : waiting.compare(a, b);
        });
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("room", RoomViews.roomRef(o.room()));
        m.put("items", qs.stream().map(q -> sellerQuestion(q, o.works())).toList());
        m.put("waiting", qs.stream().filter(q -> q.answer() == null).count());
        m.put("total", qs.size());
        return m;
    }

    private static Map<String, Object> sellerQuestion(RoomDao.Question q, boolean works) {
        Map<String, Object> m = new LinkedHashMap<>(RoomViews.question(q));
        m.put("version", q.version());
        m.put("access", Map.of("answer", works && q.answer() == null ? "edit" : "read"));
        return m;
    }

    @Transactional
    public Map<String, Object> answer(Caller c, String roomRef, long no, String ifMatch, Map<String, Object> body) {
        Opened o = open(c, roomRef, RoomService.QUESTIONS, true);
        RoomDao.Question q = dao.question(o.room().roomId(), no)
                .orElseThrow(() -> new RoomRefusal("NOT-FOUND", "That question is not in this room."));
        RoomViews.checkVersion(RoomViews.ifMatch(ifMatch), q.version());
        String text = body != null && body.get("text") instanceof String s ? s.trim() : "";
        if (text.isEmpty()) {
            throw new RoomRefusal("VAL-REQ", "Write your answer.", "text");
        }
        if (text.length() > RoomViews.MAX_ANSWER) {
            throw new RoomRefusal("VAL-LEN", "Keep the answer under " + RoomViews.MAX_ANSWER + " characters.", "text");
        }
        if (q.answer() != null) {
            throw new RoomRefusal("ROOM-QUESTION-STATE", "This question already has an answer.");
        }
        RoomPublisher.Published live = publisher.live(o.room());
        String role = RoomViews.ourRole(live == null ? null : live.content(), c.displayName());
        if (dao.answer(q.questionId(), q.version(), text, c.login(), c.displayName(), role, clock.now()) != 1) {
            throw new RoomRefusal("VERSION-STALE", RoomRefusal.STALE);
        }
        audit.record(new AuditService.Entry(c.login(), "room.question.answer", "ROOM_QUESTION", o.room().ref() + "/" + no,
                o.room().buCode(), "ROOM", o.room().ref(), Map.of("question", no)));
        return sellerQuestion(dao.question(o.room().roomId(), no).orElseThrow(), true);
    }

    // ------------------------------------------------------------------ DR-ROOM-10 our side of the plan

    @Transactional(readOnly = true)
    public Map<String, Object> plan(Caller c, String roomRef) {
        Opened o = open(c, roomRef, RoomService.PLAN, false);
        return RoomViews.plan(o.room().planVersion(), clock.today(), dao.steps(o.room().roomId()), o.works(), "intellect");
    }

    @Transactional
    public Map<String, Object> tick(Caller c, String roomRef, String stepRef, boolean done, String ifMatch) {
        Opened o = open(c, roomRef, RoomService.PLAN, true);
        long roomId = o.room().roomId();
        dao.lock(roomId);
        RoomDao.RoomRow room = dao.room(roomId).orElseThrow();
        RoomDao.Step step = dao.steps(roomId).stream().filter(s -> s.ref().equals(stepRef)).findFirst()
                .orElseThrow(() -> new RoomRefusal("NOT-FOUND", "That step is not in this plan."));
        if (!"OURS".equals(step.side())) {
            throw new RoomRefusal("ROOM-STEP-OWNER", "The bank ticks its own steps.");
        }
        RoomViews.checkVersion(RoomViews.ifMatch(ifMatch), room.planVersion());
        if (step.done() == done) {
            throw new RoomRefusal("ROOM-STEP-STATE", done ? "This step is already done." : "This step is still open.");
        }
        rooms.applyTick(room, step, done, c.displayName(), c.login(), clock.now(), audit);
        return RoomViews.plan(room.planVersion() + 1, clock.today(), dao.steps(roomId), true, "intellect");
    }

    // ------------------------------------------------------------------ DS-STU-03 publish

    @Transactional
    public Map<String, Object> publish(Caller c, String roomRef) {
        Opened o = open(c, roomRef, PUBLISH, true);
        RoomPublisher.Published p = publisher.publish(o.room(), c.login());
        audit.record(new AuditService.Entry(c.login(), "room.publish", "ROOM", o.room().ref(), o.room().buCode(), "ROOM",
                o.room().ref(), Map.of("version", p.version(), "sharedLines", p.content().path("requirements").size())));
        outbox.publish("room.published", "ROOM", o.room().ref(), Map.of("room", o.room().ref(), "version", p.version()));
        return Map.of("snapshot", p.ref());
    }
}
