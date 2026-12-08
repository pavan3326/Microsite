package com.intellect.dealstudio.config;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;

/**
 * Field-level policy: for a screen, a resource and the roles a person acts in on a record, each field resolves to
 * EDIT, READ or HIDDEN. The server applies it both ways:
 * <ul>
 *   <li>reads: hidden fields are left out of the response (not sent as null);</li>
 *   <li>writes: a write to a field that is read-only or hidden is refused with FIELD-READ-ONLY or FIELD-HIDDEN.</li>
 * </ul>
 * The most generous rule a person holds wins. No rule means HIDDEN. An EDIT rule with a condition (line owner,
 * sign-off holder) reads when the condition does not hold.
 */
@Service
public class FieldPolicyService {

    private final FieldPolicyDao dao;

    public FieldPolicyService(FieldPolicyDao dao) {
        this.dao = dao;
    }

    public List<FieldRule> rules(String screenId, String resource) {
        return dao.rules(screenId, resource);
    }

    /** Refuses a request for a screen none of the person's roles is listed for. */
    public void requireScreen(String screenId, Set<String> roles) {
        requireAnyScreen(List.of(screenId), roles);
    }

    /** Refuses unless one of the roles is listed for one of the screens (a resource several screens show). */
    public void requireAnyScreen(Collection<String> screenIds, Set<String> roles) {
        if (!dao.screenAllowed(screenIds, roles)) {
            throw new ApiException(ErrorCode.SCREEN_NOT_ALLOWED,
                    "This screen is not part of your role. Ask an administrator if you need it.");
        }
    }

    public static Map<String, FieldAccess> resolve(Collection<FieldRule> rules, Set<String> roles, RecordRelation rel) {
        Map<String, FieldAccess> out = new LinkedHashMap<>();
        for (FieldRule r : rules) {
            if (!roles.contains(r.roleCode())) {
                continue;
            }
            FieldAccess a = r.access();
            if (a == FieldAccess.EDIT && !rel.satisfies(r.condition())) {
                a = FieldAccess.READ;
            }
            out.merge(r.fieldKey(), a, FieldAccess::max);
        }
        out.values().removeIf(a -> a == FieldAccess.HIDDEN);
        return out;
    }

    /**
     * Keeps the structural keys (identity, state, version, allowed actions) and every field the person may see;
     * drops the rest. Order of the full map is kept.
     */
    public static Map<String, Object> visible(Map<String, Object> full, Map<String, FieldAccess> access, Set<String> structural) {
        Map<String, Object> out = new LinkedHashMap<>();
        full.forEach((k, v) -> {
            if (structural.contains(k) || access.containsKey(k)) {
                out.put(k, v);
            }
        });
        return out;
    }

    /** One refused field, for the error and the audit trail. */
    public record Refusal(String field, ErrorCode code) {
    }

    /** The first field in the write the person may not change, or null when every field is editable. */
    public static Refusal firstRefusal(Collection<String> keys, Map<String, FieldAccess> access) {
        for (String k : keys) {
            FieldAccess a = access.getOrDefault(k, FieldAccess.HIDDEN);
            if (a == FieldAccess.READ) {
                return new Refusal(k, ErrorCode.FIELD_READ_ONLY);
            }
            if (a == FieldAccess.HIDDEN) {
                return new Refusal(k, ErrorCode.FIELD_HIDDEN);
            }
        }
        return null;
    }

    public static String message(Refusal r) {
        return r.code() == ErrorCode.FIELD_READ_ONLY
                ? "You can read " + r.field() + " on this line but not change it."
                : "You cannot change " + r.field() + " on this line.";
    }
}
