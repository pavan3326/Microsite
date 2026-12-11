package com.intellect.dealstudio.room;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.fasterxml.jackson.databind.JsonNode;

/** The shapes of deal-room.yaml, built from rows, and the small rules both sides of the room share. */
final class RoomViews {

    /** The buying-team roles as a guest reads them; the deal room's guest copy uses the same words. */
    static final Map<String, String> ROLE_TITLES = Map.of("PBE", "Business evaluator", "PSP", "Sponsor",
            "PIT", "IT and security", "PPR", "Procurement");
    static final List<String> ROLE_CODES = List.of("PBE", "PSP", "PIT", "PPR");
    static final List<String> TOPICS = List.of("product", "technical", "commercial", "plan");

    static final String ENDED = "Your access to this room has ended. Ask your contact at Intellect for a new link.";
    static final int MAX_QUESTION = 2000;
    static final int MAX_ANSWER = 4000;

    private static final DateTimeFormatter SAY = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.UK);

    private RoomViews() {
    }

    /** "22 Jan 2027", the way the room writes a date into a sentence. */
    static String sayDate(LocalDate d) {
        return d.format(SAY).replace("Sept", "Sep");
    }

    static Map<String, Object> roomRef(RoomDao.RoomRow r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.ref());
        m.put("title", r.title());
        m.put("bank", r.bank());
        return m;
    }

    /** Where a seat stands on the business date. A link ends at the close of its last day. */
    static String status(RoomDao.Seat s, LocalDate today) {
        if ("REMOVED".equals(s.state())) {
            return "removed";
        }
        if ("EXPIRED".equals(s.state()) || s.linkExpiresOn().isBefore(today)) {
            return "expired";
        }
        return "INVITED".equals(s.state()) ? "invited" : "active";
    }

    static boolean usable(RoomDao.Seat s, LocalDate today) {
        String st = status(s, today);
        return "active".equals(st) || "invited".equals(st);
    }

    static Map<String, Object> guest(RoomDao.Seat s, LocalDate today, int warnDays) {
        String status = status(s, today);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", s.guestId());
        m.put("name", s.name());
        m.put("email", s.email());
        m.put("role", s.role());
        m.put("roleTitle", ROLE_TITLES.get(s.role()));
        m.put("status", status);
        m.put("linkExpiresOn", s.linkExpiresOn().toString());
        m.put("endingSoon", ("active".equals(status) || "invited".equals(status))
                && ChronoUnit.DAYS.between(today, s.linkExpiresOn()) < warnDays);
        m.put("invitedBy", s.invitedBy());
        m.put("invitedAt", s.invitedAt() == null ? null : s.invitedAt().toString());
        if (s.lastSeenAt() != null) {
            m.put("lastSeenAt", s.lastSeenAt().toString());
        }
        m.put("version", s.version());
        return m;
    }

    static Map<String, Object> person(String name, String role) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        m.put("role", role);
        return m;
    }

    static Map<String, Object> question(RoomDao.Question q) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", q.no());
        m.put("topic", q.topic().toLowerCase(Locale.ROOT));
        m.put("text", q.text());
        m.put("askedBy", person(q.askedByName(), q.askedByRole()));
        m.put("askedAt", q.askedAt().toString());
        m.put("status", q.answer() != null ? "answered" : "waiting");
        if (q.answer() != null) {
            Map<String, Object> a = new LinkedHashMap<>();
            a.put("text", q.answer());
            a.put("by", person(q.answeredByName(), q.answeredByRole()));
            a.put("at", q.answeredAt().toString());
            m.put("answer", a);
        }
        return m;
    }

    static String side(RoomDao.Step s) {
        return "BANK".equals(s.side()) ? "bank" : "intellect";
    }

    static Map<String, Object> plan(long version, LocalDate today, List<RoomDao.Step> steps, boolean works, String tickSide) {
        List<Map<String, Object>> items = new ArrayList<>();
        for (RoomDao.Step s : steps) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", s.ref());
            m.put("title", s.title());
            m.put("side", side(s));
            m.put("owner", s.owner());
            m.put("due", s.due().toString());
            m.put("done", s.done());
            if (s.done()) {
                m.put("doneBy", s.doneBy());
                m.put("doneAt", s.doneAt().toString());
            }
            m.put("canTick", works && tickSide.equals(side(s)));
            items.add(m);
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("version", version);
        m.put("businessDate", today.toString());
        m.put("steps", items);
        return m;
    }

    /** Our person's role as the room lists our team; else "Intellect". */
    static String ourRole(JsonNode content, String name) {
        if (content != null) {
            for (JsonNode p : content.path("home").path("team")) {
                if (name.equals(p.path("name").asText())) {
                    return p.path("role").asText();
                }
            }
        }
        return "Intellect";
    }

    /** A JSON body value as an int, or null when it is not a whole number. */
    static Integer wholeNumber(Object raw) {
        if (raw instanceof Integer i) {
            return i;
        }
        if (raw instanceof Long l && l >= Integer.MIN_VALUE && l <= Integer.MAX_VALUE) {
            return l.intValue();
        }
        return null;
    }

    /** The days a link should run for: 1 to 60, the default when not sent. */
    static int linkDays(Object raw, int defaultDays, String field) {
        if (raw == null) {
            return defaultDays;
        }
        Integer d = wholeNumber(raw);
        if (d == null || d < 1 || d > 60) {
            throw new RoomRefusal("VAL-RANGE", "Choose between 1 and 60 days.", field);
        }
        return d;
    }

    /** The version from an If-Match header ("3" or W/"3"), or null when none came. */
    static Long ifMatch(String header) {
        if (header == null || header.isBlank()) {
            return null;
        }
        String v = header.trim();
        if (v.startsWith("W/")) {
            v = v.substring(2);
        }
        v = v.replace("\"", "").trim();
        try {
            return Long.parseLong(v);
        } catch (NumberFormatException e) {
            throw new RoomRefusal("VERSION-STALE", RoomRefusal.STALE);
        }
    }

    static void checkVersion(Long expected, long actual) {
        if (expected != null && expected != actual) {
            throw new RoomRefusal("VERSION-STALE", RoomRefusal.STALE);
        }
    }

    /** An Idempotency-Key is kept with what it made (100 characters); a longer one is refused rather than failing the write. */
    static void checkKey(String key) {
        if (key != null && key.length() > 100) {
            throw new RoomRefusal("VAL-LEN", "The Idempotency-Key header is longer than 100 characters.", "Idempotency-Key");
        }
    }
}
