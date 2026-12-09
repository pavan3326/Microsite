package com.intellect.dealstudio.room;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.beans.factory.annotation.Value;

import com.intellect.dealstudio.workflow.WorkflowStore;

/** Exchanges the invitation secret for an opaque, revocable guest session. Only token digests are persisted. */
@Service
public class RoomSessionService {
    private static final String ROOM_DOC = "room";
    private static final String PURSUIT_DOC = "pursuit";
    private static final String SESSION_DOC = "guest-sessions";
    private static final String BUSINESS_DATE = "2027-01-11";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final WorkflowStore store;
    private final Clock clock;
    private final String authMode;

    public RoomSessionService(WorkflowStore store, Clock clock, @Value("${dealstudio.auth.mode:demo}") String authMode) {
        this.store = store;
        this.clock = clock;
        this.authMode = authMode;
    }

    /** Demo invitations are the explicit, fictional invite values in workflow-pursuit.json; they are not email verification. */
    @Transactional
    public Map<String, Object> exchange(String roomId, String inviteToken) {
        requireDemoMode();
        if (roomId == null || roomId.isBlank() || inviteToken == null || inviteToken.isBlank()) {
            throw new RoomFault("AUTH-REQUIRED", "Use the invitation link for this room.");
        }
        Map<String, Object> roomConfig = roomConfig();
        String defaultPublicRoomId = string(roomConfig.get("roomId"));
        String defaultPursuitId = string(roomConfig.get("pursuitRoomId"));
        String targetPursuitId = defaultPublicRoomId.equals(roomId) ? defaultPursuitId : roomId;
        Map<String, Object> pursuit = pursuit();
        Map<String, Object> persistedRoom = records(pursuit.get("rooms")).stream()
                .filter(r -> targetPursuitId.equals(r.get("id"))).findFirst().orElseThrow(RoomSessionService::notFound);
        String publicRoomId = defaultPublicRoomId.equals(roomId) ? defaultPublicRoomId : targetPursuitId;
        Map<String, Object> guest = invitation(persistedRoom, inviteToken);
        Instant now = clock.instant();
        Instant roomExpiry = expiry(persistedRoom.get("expiresAt"));
        Instant guestExpiry = expiry(guest.get("expiresAt"));
        if (!"published".equals(persistedRoom.get("status")) || !roomExpiry.isAfter(now)
                || !inviteActive(guest) || !guestExpiry.isAfter(now)) {
            throw authRequired();
        }

        byte[] raw = new byte[32];
        RANDOM.nextBytes(raw);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        String expiresAt = (guestExpiry.isBefore(roomExpiry) ? guestExpiry : roomExpiry).toString();
        String officeName = defaultPursuitId.equals(targetPursuitId)
                ? "Ashcombe & Hale, wealth platform replacement"
                : string(persistedRoom.get("accountName")) + ", " + string(persistedRoom.get("productLine"));
        Map<String, Object> session = new LinkedHashMap<>();
        session.put("tokenHash", sha256(token));
        session.put("inviteTokenHash", sha256(inviteToken));
        session.put("roomId", publicRoomId);
        session.put("pursuitRoomId", targetPursuitId);
        session.put("officeName", officeName);
        session.put("guestId", string(guest.get("id")));
        session.put("name", string(guest.get("name")));
        session.put("email", string(guest.get("email")));
        session.put("persona", string(guest.get("role")));
        session.put("roleTitle", string(guest.get("roleTitle")));
        session.put("issuedAt", now.toString());
        session.put("expiresAt", expiresAt);

        Map<String, Object> sessions = store.read(SESSION_DOC, () -> map("sessions", new ArrayList<>()));
        List<Map<String, Object>> all = records(sessions.get("sessions"));
        all.add(session);
        sessions.put("sessions", all);
        store.save(SESSION_DOC, sessions);

        return map("accessToken", token, "tokenType", "Bearer", "expiresAt", expiresAt,
                "guest", guestView(session), "session", appSession(session));
    }

    /** Validates bearer token and re-reads pursuit-room and guest state on every protected room request. */
    @Transactional
    public Map<String, Object> require(String authorization, String requestedRoomId) {
        Map<String, Object> session = findSession(authorization);
        String roomId = string(session.get("roomId"));
        if (requestedRoomId != null && !requestedRoomId.equals(roomId)) throw notFound();
        return session;
    }

    @Transactional
    public Map<String, Object> session(String authorization) {
        return appSession(findSession(authorization));
    }

    private Map<String, Object> findSession(String authorization) {
        requireDemoMode();
        String token = bearer(authorization);
        if (token == null || token.isBlank()) throw authRequired();
        String digest = sha256(token);
        Map<String, Object> sessions = store.read(SESSION_DOC, () -> map("sessions", new ArrayList<>()));
        Map<String, Object> found = records(sessions.get("sessions")).stream()
                .filter(s -> MessageDigest.isEqual(bytes(digest), bytes(string(s.get("tokenHash")))))
                .findFirst().orElseThrow(RoomSessionService::authRequired);
        Instant now = clock.instant();
        if (!expiry(found.get("expiresAt")).isAfter(now)) throw authRequired();

        Map<String, Object> pursuit = pursuit();
        String pursuitId = string(found.get("pursuitRoomId"));
        Map<String, Object> room = records(pursuit.get("rooms")).stream()
                .filter(r -> pursuitId.equals(r.get("id"))).findFirst().orElseThrow(RoomSessionService::authRequired);
        Instant roomExpiry = expiry(room.get("expiresAt"));
        if (!"published".equals(room.get("status")) || !roomExpiry.isAfter(now)) throw authRequired();
        String guestId = string(found.get("guestId"));
        Map<String, Object> guest = records(room.get("guests")).stream()
                .filter(g -> guestId.equals(g.get("id"))).findFirst().orElseThrow(RoomSessionService::authRequired);
        Instant guestExpiry = expiry(guest.get("expiresAt"));
        if (!inviteActive(guest) || !guestExpiry.isAfter(now)) throw authRequired();
        String currentInvite = inviteTokenFrom(guest.get("inviteUrl"));
        String recordedInviteHash = string(found.get("inviteTokenHash"));
        if (currentInvite == null || !MessageDigest.isEqual(bytes(sha256(currentInvite)), bytes(recordedInviteHash))) {
            throw authRequired();
        }
        return found;
    }

    private Map<String, Object> roomConfig() {
        return store.read(ROOM_DOC, () -> store.fixture("room"));
    }

    private Map<String, Object> pursuit() {
        return store.read(PURSUIT_DOC, () -> store.fixture("pursuit"));
    }

    private static Map<String, Object> invitation(Map<String, Object> room, String token) {
        return records(room.get("guests")).stream()
                .filter(g -> MessageDigest.isEqual(bytes(sha256(token)), bytes(sha256(Objects.toString(inviteTokenFrom(g.get("inviteUrl")), "")))))
                .findFirst().orElseThrow(RoomSessionService::authRequired);
    }

    private static boolean inviteActive(Map<String, Object> guest) {
        String status = string(guest.get("status"));
        return "active".equals(status) || "expiring_soon".equals(status);
    }

    private static String inviteTokenFrom(Object urlValue) {
        String url = string(urlValue);
        int start = url.indexOf('?');
        if (start < 0) return null;
        for (String pair : url.substring(start + 1).split("&")) {
            int eq = pair.indexOf('=');
            if (eq >= 0 && "invite".equals(pair.substring(0, eq))) return pair.substring(eq + 1);
        }
        return null;
    }

    private static Map<String, Object> guestView(Map<String, Object> s) {
        return map("id", s.get("guestId"), "name", s.get("name"), "email", s.get("email"),
                "persona", s.get("persona"), "roleTitle", s.get("roleTitle"), "roomId", s.get("roomId"));
    }

    private static Map<String, Object> appSession(Map<String, Object> s) {
        String name = string(s.get("name"));
        String persona = string(s.get("persona"));
        String roleTitle = string(s.get("roleTitle"));
        String first = name.contains(" ") ? name.substring(0, name.indexOf(' ')) : name;
        String initials = java.util.Arrays.stream(name.trim().split("\\s+")).filter(p -> !p.isBlank())
                .map(p -> p.substring(0, 1)).reduce("", String::concat);
        List<String> capabilities = new ArrayList<>(List.of("persona." + persona, "scope.room", "area.home"));
        switch (persona) {
            case "PBE" -> capabilities.addAll(List.of("area.fit"));
            case "PIT" -> capabilities.addAll(List.of("area.technical"));
            case "PSP" -> capabilities.addAll(List.of("area.proposal", "area.conversation"));
            case "PPR" -> capabilities.addAll(List.of("area.proposal"));
            default -> throw authRequired();
        }
        String officeName = string(s.get("officeName"));
        if (officeName.isBlank()) officeName = "Ashcombe & Hale, wealth platform replacement";
        return map("user", map("id", s.get("guestId"), "name", name, "firstName", first, "initials", initials,
                        "jobTitle", roleTitle, "officeId", s.get("roomId"),
                        "officeName", officeName, "reportsTo", null),
                "roles", List.of(roleTitle), "activeRole", roleTitle, "capabilities", capabilities,
                "businessDate", BUSINESS_DATE, "valuationAsAt", BUSINESS_DATE, "clock", null);
    }

    private static String bearer(String header) {
        return header != null && header.regionMatches(true, 0, "Bearer ", 0, 7) ? header.substring(7).trim() : null;
    }

    private static Instant expiry(Object raw) {
        try { return OffsetDateTime.parse(string(raw)).toInstant(); }
        catch (RuntimeException e) { throw authRequired(); }
    }

    private static String sha256(String value) {
        try {
            return java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static byte[] bytes(String value) {
        try { return java.util.HexFormat.of().parseHex(value); }
        catch (RuntimeException e) { return new byte[0]; }
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> records(Object value) {
        if (!(value instanceof List<?> list)) return new ArrayList<>();
        return (List<Map<String, Object>>) list;
    }

    private static String string(Object value) { return value == null ? "" : Objects.toString(value); }

    private static Map<String, Object> map(Object... pairs) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) result.put((String) pairs[i], pairs[i + 1]);
        return result;
    }

    private static RoomFault notFound() { return new RoomFault("NOT-FOUND", "This room is not available to you."); }
    private static RoomFault authRequired() { return new RoomFault("AUTH-REQUIRED", "Please use a current invitation for this room."); }

    private void requireDemoMode() {
        if (!"demo".equals(authMode)) {
            throw new RoomFault("AUTH-REQUIRED", "Guest invitation sign-in is demo-only; connect a verified client identity provider before enabling live guest access.");
        }
    }
}
