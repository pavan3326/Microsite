package com.intellect.dealstudio.library;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.BusinessDate;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.jobs.OutboxService;

/** What every library service shares: input reading, the business date, settings, idempotency, audit and events. */
@Component
public class LibrarySupport {

    /** How far ahead a review or use-until date may be set. */
    static final int MAX_MONTHS_AHEAD = 36;

    private final LibraryDao dao;
    private final BusinessDate businessDate;
    private final AuditService audit;
    private final OutboxService outbox;
    private final ObjectMapper json;

    public LibrarySupport(LibraryDao dao, BusinessDate businessDate, AuditService audit, OutboxService outbox, ObjectMapper json) {
        this.dao = dao;
        this.businessDate = businessDate;
        this.audit = audit;
        this.outbox = outbox;
        this.json = json;
    }

    public LocalDate today() {
        return businessDate.today();
    }

    /** When a decision (approval, review, legal check, promotion) is recorded: the start of the business date, UTC. */
    java.time.Instant stamp() {
        return today().atStartOfDay(java.time.ZoneOffset.UTC).toInstant();
    }

    /** The day a decision was recorded, as the screens show it. */
    static String day(java.time.Instant at) {
        return at == null ? null : at.atOffset(java.time.ZoneOffset.UTC).toLocalDate().toString();
    }

    // ------------------------------------------------------------------ settings

    /** Months an answer stays current after approval or review, per kind (setting library.reviewMonths). */
    int reviewMonths(String bu, String kind) {
        JsonNode n = settingJson("reviewMonths", bu);
        int fallback = "SECURITY".equals(kind) ? 6 : 12;
        return n != null && n.has(kind) && n.get(kind).canConvertToInt() ? n.get(kind).asInt() : fallback;
    }

    /** True unless the business unit turned off "a stale answer cannot be used" (setting library.staleBlocksUse). */
    boolean staleBlocksUse(String bu) {
        JsonNode n = settingJson("staleBlocksUse", bu);
        return n == null || !n.has("enabled") || n.get("enabled").asBoolean(true);
    }

    private JsonNode settingJson(String key, String bu) {
        String raw = dao.setting(key, bu);
        if (raw == null) {
            return null;
        }
        try {
            return json.readTree(raw);
        } catch (JsonProcessingException e) {
            return null;
        }
    }

    // ------------------------------------------------------------------ input

    static String text(Object o, String field, int max) {
        if (o == null) {
            return null;
        }
        if (!(o instanceof String) && !(o instanceof Number)) {
            throw new ApiException(ErrorCode.VAL_FMT, "Send " + LibraryAccess.label(field) + " as text.", field);
        }
        String t = o.toString().strip();
        if (t.length() > max) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Shorten " + LibraryAccess.label(field) + " to " + max
                    + " characters or fewer.", field);
        }
        return t.isEmpty() ? null : t;
    }

    static String required(Object o, String field, int max, String ask) {
        String t = text(o, field, max);
        if (t == null) {
            throw new ApiException(ErrorCode.VAL_REQ, ask, field);
        }
        return t;
    }

    static LocalDate date(Object o, String field) {
        String t = text(o, field, 10);
        if (t == null) {
            return null;
        }
        try {
            return LocalDate.parse(t);
        } catch (DateTimeParseException e) {
            throw new ApiException(ErrorCode.VAL_FMT, "Give " + LibraryAccess.label(field) + " as a date, for example 2027-06-30.", field);
        }
    }

    /** A date after the business date and no more than three years ahead. */
    LocalDate futureDate(Object o, String field) {
        LocalDate d = date(o, field);
        if (d == null) {
            return null;
        }
        LocalDate today = today();
        if (!d.isAfter(today)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Pick a date after today for " + LibraryAccess.label(field) + ".", field);
        }
        if (d.isAfter(today.plusMonths(MAX_MONTHS_AHEAD))) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Pick a date within three years for " + LibraryAccess.label(field) + ".", field);
        }
        return d;
    }

    static String oneOf(Object o, String field, String ask, String... allowed) {
        String t = text(o, field, 40);
        if (t == null) {
            return null;
        }
        String u = t.toUpperCase(java.util.Locale.ROOT).replace(' ', '_');
        for (String a : allowed) {
            if (a.equals(u)) {
                return a;
            }
        }
        throw new ApiException(ErrorCode.VAL_RANGE, ask, field);
    }

    static Map<String, Object> body(Map<String, Object> body) {
        return body == null ? Map.of() : body;
    }

    static void requireVersion(Long ifMatch, long current, String what) {
        if (ifMatch == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Send the " + what + "'s version as If-Match.", "If-Match");
        }
        if (ifMatch != current) {
            throw new ApiException(ErrorCode.VERSION_STALE, "Someone changed this " + what + " since you opened it. Reload to see their change.");
        }
    }

    static void stale(int rows, String what) {
        if (rows == 0) {
            throw new ApiException(ErrorCode.VERSION_STALE, "Someone changed this " + what + " since you opened it. Reload to see their change.");
        }
    }

    // ------------------------------------------------------------------ idempotency

    /** The record a repeated create already made, or empty when the key is new. Refuses a key reused differently. */
    Optional<String> replay(Caller c, String key, String operation, Map<String, Object> body) {
        if (key == null || key.isBlank()) {
            throw new ApiException(ErrorCode.IDEMPOTENCY_KEY_MISSING, "Send an Idempotency-Key header with this request.", "Idempotency-Key");
        }
        String k = key.strip();
        if (k.length() < 8 || k.length() > 64) {
            throw new ApiException(ErrorCode.VAL_FMT, "The Idempotency-Key must be 8 to 64 characters.", "Idempotency-Key");
        }
        Optional<LibraryDao.Idem> seen = dao.idempotency(k, c.login());
        if (seen.isEmpty()) {
            return Optional.empty();
        }
        if (!seen.get().operation().equals(operation) || !seen.get().requestHash().equals(hash(body))) {
            throw new ApiException(ErrorCode.IDEMPOTENCY_REUSED,
                    "This Idempotency-Key was used for a different request. Use a new key.", "Idempotency-Key");
        }
        return Optional.of(seen.get().ref());
    }

    void remember(Caller c, String key, String operation, Map<String, Object> body, String ref) {
        dao.saveIdempotency(key.strip(), c.login(), operation, hash(body), ref);
    }

    private String hash(Map<String, Object> body) {
        try {
            byte[] canonical = json.writeValueAsBytes(json.valueToTree(new java.util.TreeMap<>(body)));
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(canonical));
        } catch (JsonProcessingException | NoSuchAlgorithmException e) {
            return Integer.toHexString(String.valueOf(body).getBytes(StandardCharsets.UTF_8).length);
        }
    }

    // ------------------------------------------------------------------ audit and events

    void record(Caller c, String action, String entityType, String ref, String bu, String productLine, Map<String, ?> detail) {
        audit.record(new AuditService.Entry(c.login(), action, entityType, ref, bu, "PRODUCT_LINE", productLine, detail));
    }

    void publish(String event, String aggregateType, String ref, Map<String, ?> payload) {
        outbox.publish(event, aggregateType, ref, payload);
    }

    // ------------------------------------------------------------------ output

    static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            if (kv[i + 1] != null) {
                m.put((String) kv[i], kv[i + 1]);
            }
        }
        return m;
    }

    static Map<String, Object> person(LibraryDao.Person p) {
        return p == null ? null : map("login", p.login(), "name", p.name());
    }

    static Map<String, Object> verdict(boolean ok, String reason) {
        return ok ? map("ok", true) : map("ok", false, "reason", reason);
    }

    static <T> T orNotFound(Optional<T> o, Supplier<String> what) {
        return o.orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, what.get()));
    }
}
