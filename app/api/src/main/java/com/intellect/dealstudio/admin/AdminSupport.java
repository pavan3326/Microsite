package com.intellect.dealstudio.admin;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Collection;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Supplier;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldAccess;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.config.FieldPolicyService.Refusal;
import com.intellect.dealstudio.config.RecordRelation;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.Grant;
import com.intellect.dealstudio.iam.IamDao;
import com.intellect.dealstudio.iam.ScopedRecord;

/**
 * What every admin request shares: the screens, the field policy for a resource, versions from If-Match, the
 * Idempotency-Key replay for creates, readable names for scopes and roles, and plain input checks.
 */
@Component
public class AdminSupport {

    static final String SCREEN_PEOPLE = "DS-ADM-01";
    static final String SCREEN_GROUPS = "DS-ADM-02";
    static final String SCREEN_LISTS = "DS-ADM-03";
    static final String SCREEN_LINES = "DS-ADM-11";

    /** Scope types as the web app names them, as the session does. */
    static final Map<String, String> KIND = Map.of("GLOBAL", "global", "BU", "businessUnit", "PRODUCT_LINE", "productLine",
            "REGION", "region", "DEAL", "deal", "OPP_TYPE", "opportunityType", "ROOM", "dealRoom", "TEMPLATE", "template");
    static final Map<String, String> TYPE = Map.of("global", "GLOBAL", "businessUnit", "BU", "productLine", "PRODUCT_LINE",
            "region", "REGION", "deal", "DEAL");

    private final FieldPolicyService policy;
    private final IamDao iam;
    private final AdminDao dao;
    private final ObjectMapper json;

    public AdminSupport(FieldPolicyService policy, IamDao iam, AdminDao dao, ObjectMapper json) {
        this.policy = policy;
        this.iam = iam;
        this.dao = dao;
        this.json = json;
    }

    // ------------------------------------------------------------------ screens and fields

    /** The person's roles that the screen lists; refuses ACCESS-SCREEN when there are none. */
    Set<String> screenRoles(Caller c, String screen) {
        policy.requireScreen(screen, c.roles());
        return c.roles();
    }

    Map<String, FieldAccess> fields(String screen, String resource, Set<String> roles, RecordRelation rel) {
        return FieldPolicyService.resolve(policy.rules(screen, resource), roles, rel);
    }

    /** Refuses the first key the person may not change, naming it in plain words. */
    void requireEdit(Caller c, String screen, Map<String, FieldAccess> access, Collection<String> keys, String entityType,
                     String entityId) {
        Refusal r = FieldPolicyService.firstRefusal(new TreeSet<>(keys), access);
        if (r != null) {
            String detail = r.code() == ErrorCode.FIELD_READ_ONLY
                    ? "You can see " + label(r.field()) + " but not change it."
                    : "You cannot change " + label(r.field()) + ".";
            throw new ApiException(r.code(), detail, r.field())
                    .audited(new AuditService.Entry(c.login(), "field.write.refused", entityType, entityId, null, "GLOBAL",
                            null, Map.of("field", r.field(), "code", r.code().code(), "screen", screen, "roles", c.roles())));
        }
    }

    static String label(String key) {
        return switch (key) {
            case "nameAndJobTitle" -> "the name and job title";
            case "email" -> "the email address";
            case "status" -> "whether the person is active";
            case "roleAndScope" -> "roles";
            case "reason" -> "the reason";
            case "approval" -> "approvals";
            case "keepOrRemove" -> "review decisions";
            case "confirmation" -> "the review's confirmation";
            case "label" -> "the label";
            case "scope" -> "where the value applies";
            case "order" -> "the order";
            case "retireOrRestore" -> "whether the value is in use";
            case "name" -> "the line's name";
            case "businessUnit" -> "the business unit";
            case "regions" -> "the regions";
            case "opportunityTypes" -> "the opportunity types";
            case "summary" -> "the summary";
            case "currentRelease" -> "the current release";
            case "knowledgeSource" -> "the knowledge source";
            case "groupName" -> "the group's name";
            case "membersByRole" -> "the group's members";
            case "note" -> "a note";
            default -> key;
        };
    }

    // ------------------------------------------------------------------ permissions

    static boolean holds(Caller c, String permission) {
        return c.grants().stream().anyMatch(g -> g.permissions().contains(permission));
    }

    static boolean holdsOn(Caller c, String permission, ScopedRecord r) {
        return c.grants().stream().anyMatch(g -> g.permissions().contains(permission) && g.contains(r));
    }

    /** The product lines a person administers (their product line admin grants). */
    static Set<String> linesAdministered(Caller c) {
        Set<String> out = new TreeSet<>();
        for (Grant g : c.grants()) {
            if ("PLA".equals(g.roleCode()) && g.productLine() != null) {
                out.add(g.productLine());
            }
        }
        return out;
    }

    // ------------------------------------------------------------------ versions

    static Long version(String ifMatch) {
        if (ifMatch == null || ifMatch.isBlank()) {
            return null;
        }
        String v = ifMatch.strip();
        if (v.startsWith("W/")) {
            v = v.substring(2);
        }
        v = v.replace("\"", "");
        try {
            return Long.parseLong(v);
        } catch (NumberFormatException e) {
            throw new ApiException(ErrorCode.VAL_FMT, "If-Match must be the record's version, for example \"3\".", "version");
        }
    }

    /** A write names the version it read; a missing If-Match writes on the current one, as the shared contract says. */
    static long expect(Long ifMatch, long current) {
        if (ifMatch != null && ifMatch != current) {
            throw new ApiException(ErrorCode.VERSION_STALE, "Someone changed this since you opened it. Reload and try again.");
        }
        return current;
    }

    static void stale(int updated) {
        if (updated != 1) {
            throw new ApiException(ErrorCode.VERSION_STALE, "Someone changed this since you opened it. Reload and try again.");
        }
    }

    static ResponseEntity<Map<String, Object>> withEtag(Map<String, Object> body) {
        return withEtag(HttpStatus.OK, body);
    }

    static ResponseEntity<Map<String, Object>> withEtag(HttpStatus status, Map<String, Object> body) {
        ResponseEntity.BodyBuilder b = ResponseEntity.status(status).cacheControl(CacheControl.noStore()).varyBy("Authorization");
        Object v = body.get("version");
        if (v != null) {
            b.eTag(String.valueOf(v));
        }
        return b.body(body);
    }

    // ------------------------------------------------------------------ Idempotency-Key

    /**
     * Runs a create once per key: the first successful answer is kept per person and operation, and a repeat with the
     * same request gets it again with Idempotent-Replayed. The same key with another request is 422 VAL-IDEMPOTENCY. An
     * error is not kept (the transaction rolls back), so a corrected request may reuse the key.
     */
    @Transactional // the record and its kept key commit together: a failed keep leaves no record behind
    public ResponseEntity<Map<String, Object>> once(Caller c, String operation, String key, Object request,
                                             Supplier<Map<String, Object>> create) {
        if (key == null || key.isBlank()) {
            throw new ApiException(ErrorCode.IDEMPOTENCY_KEY_MISSING, "Send an Idempotency-Key with this request.", "Idempotency-Key");
        }
        String k = key.strip();
        if (k.length() < 8 || k.length() > 64) {
            throw new ApiException(ErrorCode.VAL_FMT, "The Idempotency-Key must be 8 to 64 characters.", "Idempotency-Key");
        }
        String fingerprint = sha256(write(request));
        var seen = dao.kept(c.login(), operation, k);
        if (seen.isPresent()) {
            if (!seen.get().fingerprint().equals(fingerprint)) {
                throw new ApiException(ErrorCode.IDEMPOTENCY_REUSED, "This request key was already used for a different request.",
                        "Idempotency-Key");
            }
            Map<String, Object> body = read(seen.get().body());
            return ResponseEntity.status(seen.get().status()).cacheControl(CacheControl.noStore()).varyBy("Authorization")
                    .header("Idempotent-Replayed", "true").eTag(String.valueOf(body.get("version"))).body(body);
        }
        Map<String, Object> body = create.get();
        dao.keep(c.login(), operation, k, fingerprint, 201, null, write(body));
        return withEtag(HttpStatus.CREATED, body);
    }

    private String write(Object o) {
        try {
            return json.writeValueAsString(o);
        } catch (Exception e) {
            throw new IllegalStateException("Could not write JSON", e);
        }
    }

    private Map<String, Object> read(String s) {
        try {
            return json.readValue(s, new TypeReference<LinkedHashMap<String, Object>>() { });
        } catch (Exception e) {
            throw new IllegalStateException("Could not read a kept answer", e);
        }
    }

    private static String sha256(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    // ------------------------------------------------------------------ names

    Map<String, String> scopeNames() {
        return iam.scopeNames();
    }

    /** A scope as the web app shows it: kind, code and readable name (a deal reads as its bank and title). */
    static Map<String, Object> scopeView(String type, String code, String bu, String productLine, Map<String, String> names,
                                         String dealName) {
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("kind", KIND.getOrDefault(type, type));
        if (!"GLOBAL".equals(type)) {
            s.put("code", code);
        }
        String name = switch (type) {
            case "GLOBAL" -> "Everything";
            case "DEAL" -> dealName == null ? code : dealName;
            default -> names.getOrDefault(type + ":" + code, code);
        };
        if ("REGION".equals(type) && productLine != null) {
            name = names.getOrDefault("PRODUCT_LINE:" + productLine, productLine) + ", " + name;
            s.put("productLine", productLine);
        }
        s.put("name", name);
        return s;
    }

    static Map<String, Object> who(String login, Map<String, String> names) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("login", login);
        m.put("name", names.getOrDefault(login, login));
        return m;
    }

    // ------------------------------------------------------------------ input

    static String text(Map<String, Object> in, String key, String field, int max, boolean required) {
        Object v = in.get(key);
        if (v != null && !(v instanceof String)) {
            throw new ApiException(ErrorCode.VAL_FMT, "Send " + label(field) + " as text.", field);
        }
        String s = v == null ? null : ((String) v).strip();
        if (s != null && s.isEmpty()) {
            s = null;
        }
        if (s == null && required) {
            throw new ApiException(ErrorCode.VAL_REQ, "Enter " + label(field) + ".", field);
        }
        if (s != null && s.length() > max) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Keep " + label(field) + " to " + max + " characters.", field);
        }
        return s;
    }

    /** UPPER_SNAKE code from a label: letters and digits only, at most {@code max} characters. */
    static String codeOf(String label, int max) {
        String c = label.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]+", "_").replaceAll("^_+|_+$", "");
        if (c.isEmpty()) {
            c = "VALUE";
        }
        return c.length() > max ? c.substring(0, max).replaceAll("_+$", "") : c;
    }

    @SuppressWarnings("unchecked")
    static List<String> strings(Object v, String field) {
        if (v == null) {
            return null;
        }
        if (!(v instanceof List<?> l) || l.stream().anyMatch(x -> !(x instanceof String))) {
            throw new ApiException(ErrorCode.VAL_FMT, "Send " + label(field) + " as a list of codes.", field);
        }
        return ((List<String>) v).stream().map(String::strip).distinct().toList();
    }
}
