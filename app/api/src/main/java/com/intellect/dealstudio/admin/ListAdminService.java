package com.intellect.dealstudio.admin;

import static com.intellect.dealstudio.admin.AdminSupport.SCREEN_LISTS;
import static com.intellect.dealstudio.admin.AdminSupport.scopeView;
import static com.intellect.dealstudio.admin.AdminSupport.text;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.admin.AdminDao.ListRow;
import com.intellect.dealstudio.admin.AdminDao.RoleRow;
import com.intellect.dealstudio.admin.AdminDao.ValueRow;
import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldAccess;
import com.intellect.dealstudio.config.RecordRelation;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.jobs.OutboxService;

/**
 * Lists (DS-ADM-03, SC-A05). The administrator adds, renames, reorders and retires values in any list; sales
 * operations does the same in the lists it owns; a product line admin reads them. A change takes effect at once and is
 * audited. A retired value stays readable on old records (GET /lists/{code}?include=retired) and is no longer offered
 * on new ones. Fixed lists can be renamed but not extended or retired, and a value the service relies on (protected)
 * can be renamed but not retired, so nothing the service defaults to can disappear.
 */
@Service
public class ListAdminService {

    private static final Map<String, String> SCOPE_LABEL = Map.of("GLOBAL", "everywhere", "BU", "a business unit",
            "PRODUCT_LINE", "a product line", "REGION", "a region");

    private final AdminDao dao;
    private final AdminSupport support;
    private final AuditService audit;
    private final OutboxService outbox;

    public ListAdminService(AdminDao dao, AdminSupport support, AuditService audit, OutboxService outbox) {
        this.dao = dao;
        this.support = support;
        this.audit = audit;
        this.outbox = outbox;
    }

    /** The person's access to one list's values: the owning role edits under "E owner". */
    private Map<String, FieldAccess> access(Caller c, Set<String> roles, ListRow l) {
        return support.fields(SCREEN_LISTS, "value", roles, new RecordRelation(roles.contains(l.ownerRole()), false));
    }

    private static boolean canEdit(Map<String, FieldAccess> a) {
        return a.get("label") == FieldAccess.EDIT;
    }

    /** A line admin sees values scoped to their own lines and shared ones; everyone else sees every value. */
    private static boolean sees(Caller c, ValueRow v) {
        if (!"PRODUCT_LINE".equals(v.scopeType()) || c.roles().contains("ADM") || c.roles().contains("SOP")) {
            return true;
        }
        return AdminSupport.linesAdministered(c).contains(v.scopeValue());
    }

    public Map<String, Object> lists(Caller c) {
        Set<String> roles = support.screenRoles(c, SCREEN_LISTS);
        Map<String, String> roleNames = roleNames();
        List<ValueRow> all = dao.allValues();
        List<Map<String, Object>> items = new ArrayList<>();
        for (ListRow l : dao.lists()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("code", l.code());
            m.put("name", l.name());
            m.put("owner", Map.of("role", l.ownerRole(), "name", roleNames.getOrDefault(l.ownerRole(), l.ownerRole())));
            m.put("usualScope", AdminSupport.KIND.getOrDefault(l.usualScope(), l.usualScope()));
            m.put("fixed", l.fixed());
            long active = all.stream().filter(v -> v.list().equals(l.code()) && v.active() && sees(c, v)).count();
            long retired = all.stream().filter(v -> v.list().equals(l.code()) && !v.active() && sees(c, v)).count();
            m.put("counts", Map.of("active", active, "retired", retired));
            m.put("canEdit", canEdit(access(c, roles, l)));
            items.add(m);
        }
        return Map.of("items", items);
    }

    public Map<String, Object> list(Caller c, String code) {
        Set<String> roles = support.screenRoles(c, SCREEN_LISTS);
        ListRow l = listOf(code);
        Map<String, FieldAccess> a = access(c, roles, l);
        Map<String, String> names = support.scopeNames();
        Map<String, Integer> usage = a.containsKey("whereUsed") ? dao.usage(l.code()) : Map.of();
        List<ValueRow> values = dao.values(l.code()).stream().filter(v -> sees(c, v)).toList();
        long activeCount = values.stream().filter(ValueRow::active).count();
        List<Map<String, Object>> items = new ArrayList<>();
        List<ValueRow> active = values.stream().filter(ValueRow::active).toList();
        for (ValueRow v : values) {
            items.add(valueView(l, v, a, names, usage, active, activeCount));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("code", l.code());
        out.put("name", l.name());
        out.put("owner", Map.of("role", l.ownerRole(), "name", roleNames().getOrDefault(l.ownerRole(), l.ownerRole())));
        out.put("usualScope", AdminSupport.KIND.getOrDefault(l.usualScope(), l.usualScope()));
        out.put("fixed", l.fixed());
        out.put("values", items);
        Map<String, String> modes = new LinkedHashMap<>();
        a.forEach((k, x) -> modes.put(k, x.name().toLowerCase()));
        out.put("access", modes);
        out.put("actions", canEdit(a) && !l.fixed() ? List.of("addValue") : List.of());
        return out;
    }

    private static Map<String, Object> valueView(ListRow l, ValueRow v, Map<String, FieldAccess> a, Map<String, String> names,
                                                 Map<String, Integer> usage, List<ValueRow> active, long activeCount) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", v.id());
        m.put("code", v.code());
        m.put("label", v.label());
        m.put("order", v.order());
        m.put("active", v.active());
        if (v.locked()) {
            m.put("protected", true);
        }
        m.put("scope", scopeView(v.scopeType(), v.scopeValue(), null, null, names, null));
        if (a.containsKey("whereUsed")) {
            m.put("usedBy", usage.getOrDefault(v.code(), 0));
        }
        m.put("version", v.version());
        List<String> actions = new ArrayList<>();
        if (canEdit(a)) {
            actions.add("rename");
            if (v.active()) {
                int i = indexOf(active, v.id());
                if (i > 0) {
                    actions.add("moveUp");
                }
                if (i >= 0 && i < active.size() - 1) {
                    actions.add("moveDown");
                }
                if (!l.fixed() && !v.locked() && activeCount > 1) {
                    actions.add("retire");
                }
            } else if (!l.fixed()) {
                actions.add("restore");
            }
        }
        m.put("actions", actions);
        return m;
    }

    private static int indexOf(List<ValueRow> values, long id) {
        for (int i = 0; i < values.size(); i++) {
            if (values.get(i).id() == id) {
                return i;
            }
        }
        return -1;
    }

    // ------------------------------------------------------------------ changes

    @Transactional
    public Map<String, Object> addValue(Caller c, String code, Map<String, Object> in) {
        Set<String> roles = support.screenRoles(c, SCREEN_LISTS);
        ListRow l = listOf(code);
        Map<String, FieldAccess> a = access(c, roles, l);
        List<String> keys = new ArrayList<>(List.of("label"));
        if (in.containsKey("scope")) {
            keys.add("scope");
        }
        support.requireEdit(c, SCREEN_LISTS, a, keys, "LIST", l.code());
        if (l.fixed()) {
            throw new ApiException(ErrorCode.LIST_LOCKED, l.name() + " is fixed: the service relies on exactly these values. You can rename them.");
        }
        String label = text(in, "label", "label", 200, true);
        String[] scope = scope(in, l);
        List<ValueRow> values = dao.values(l.code());
        for (ValueRow v : values) {
            if (v.label().equalsIgnoreCase(label) && v.scopeType().equals(scope[0]) && Objects.equals(v.scopeValue(), scope[1])) {
                throw new ApiException(ErrorCode.LIST_VALUE_EXISTS, v.active()
                        ? "\"" + v.label() + "\" is already in this list here."
                        : "\"" + v.label() + "\" is retired in this list. Restore it instead.", "label");
            }
        }
        String base = AdminSupport.codeOf(label, 56);
        String valueCode = base;
        for (int n = 2; taken(values, valueCode); n++) {
            valueCode = base + "_" + n;
        }
        int order = values.stream().mapToInt(ValueRow::order).max().orElse(-1) + 1;
        String bu = "BU".equals(scope[0]) ? scope[1] : null;
        long id = dao.addValue(l.code(), valueCode, label, order, scope[0], scope[1], bu, c.login());
        changed(c, l, valueCode, "added", Map.of("label", label, "scope", scope[0] + (scope[1] == null ? "" : ":" + scope[1])));
        return valueOf(c, roles, l, id);
    }

    private static boolean taken(List<ValueRow> values, String code) {
        return values.stream().anyMatch(v -> v.code().equals(code));
    }

    /** {kind, code} to (SCOPE_TYPE, SCOPE_VALUE); a value with no scope applies everywhere (GLOBAL), whatever the list's usual scope. */
    private String[] scope(Map<String, Object> in, ListRow l) {
        if (!(in.get("scope") instanceof Map<?, ?> s)) {
            if (in.get("scope") != null) {
                throw new ApiException(ErrorCode.VAL_FMT, "Send the scope as a kind and a code.", "scope");
            }
            return new String[] {"GLOBAL", null};
        }
        String kind = s.get("kind") instanceof String k ? k : "global";
        String type = AdminSupport.TYPE.get(kind);
        if (type == null || "DEAL".equals(type)) {
            throw new ApiException(ErrorCode.VAL_UNKNOWN, "A list value applies everywhere, to a business unit, a product line or a region.", "scope");
        }
        if ("GLOBAL".equals(type)) {
            return new String[] {"GLOBAL", null};
        }
        String code = s.get("code") instanceof String x && !x.isBlank() ? x.strip() : null;
        if (code == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Pick " + SCOPE_LABEL.get(type) + " for the value.", "scope");
        }
        if (!support.scopeNames().containsKey(type + ":" + code)) {
            throw new ApiException(ErrorCode.VAL_UNKNOWN, "There is no such scope: " + code + ".", "scope");
        }
        return new String[] {type, code};
    }

    @Transactional
    public Map<String, Object> updateValue(Caller c, String code, long id, Long ifMatch, Map<String, Object> in) {
        Set<String> roles = support.screenRoles(c, SCREEN_LISTS);
        ListRow l = listOf(code);
        Map<String, FieldAccess> a = access(c, roles, l);
        List<String> keys = new ArrayList<>();
        if (in.containsKey("label")) {
            keys.add("label");
        }
        if (in.containsKey("order")) {
            keys.add("order");
        }
        if (in.containsKey("scope")) {
            throw new ApiException(ErrorCode.VAL_RANGE, "A value keeps its scope. Retire it and add one where it should apply.", "scope");
        }
        if (keys.isEmpty()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Send a new label or a new place in the list.", "label");
        }
        support.requireEdit(c, SCREEN_LISTS, a, keys, "LIST", l.code());
        ValueRow v = valueRow(c, l, id);
        long version = AdminSupport.expect(ifMatch, v.version());
        String label = in.containsKey("label") ? text(in, "label", "label", 200, true) : v.label();
        if (!label.equalsIgnoreCase(v.label())) {
            for (ValueRow o : dao.values(l.code())) {
                if (o.id() != v.id() && o.active() && o.label().equalsIgnoreCase(label) && o.scopeType().equals(v.scopeType())
                        && Objects.equals(o.scopeValue(), v.scopeValue())) {
                    throw new ApiException(ErrorCode.LIST_VALUE_EXISTS, "\"" + o.label() + "\" is already in this list here.", "label");
                }
            }
        }
        int order = v.order();
        if (in.containsKey("order")) {
            if (!(in.get("order") instanceof Number n)) {
                throw new ApiException(ErrorCode.VAL_FMT, "Send the place in the list as a number.", "order");
            }
            if (!v.active()) {
                throw new ApiException(ErrorCode.LIST_LOCKED, "Restore the value before moving it.", "order");
            }
            order = reorder(l, v, n.intValue());
        }
        AdminSupport.stale(dao.updateValue(v.id(), version, label, order, v.active(), c.login()));
        Map<String, Object> d = new LinkedHashMap<>();
        if (!label.equals(v.label())) {
            d.put("labelBefore", v.label());
            d.put("labelAfter", label);
        }
        if (order != v.order()) {
            d.put("orderBefore", v.order());
            d.put("orderAfter", order);
        }
        changed(c, l, v.code(), "changed", d);
        return valueOf(c, roles, l, id);
    }

    /** Places the value at {@code target} among the active values (0 = top) and renumbers the rest. */
    private int reorder(ListRow l, ValueRow v, int target) {
        List<ValueRow> active = new ArrayList<>(dao.values(l.code()).stream().filter(ValueRow::active).toList());
        active.removeIf(x -> x.id() == v.id());
        int at = Math.max(0, Math.min(target, active.size()));
        active.add(at, v);
        for (int i = 0; i < active.size(); i++) {
            if (active.get(i).id() != v.id() && active.get(i).order() != i) {
                dao.setOrder(active.get(i).id(), i);
            }
        }
        return at;
    }

    @Transactional
    public Map<String, Object> retire(Caller c, String code, long id, Long ifMatch, boolean retire) {
        Set<String> roles = support.screenRoles(c, SCREEN_LISTS);
        ListRow l = listOf(code);
        support.requireEdit(c, SCREEN_LISTS, access(c, roles, l), List.of("retireOrRestore"), "LIST", l.code());
        ValueRow v = valueRow(c, l, id);
        long version = AdminSupport.expect(ifMatch, v.version());
        if (retire == !v.active()) {
            throw new ApiException(ErrorCode.LIST_LOCKED, retire ? "This value is already retired." : "This value is already in use.");
        }
        if (l.fixed()) {
            throw new ApiException(ErrorCode.LIST_LOCKED, l.name() + " is fixed: the service relies on exactly these values.");
        }
        if (retire && v.locked()) {
            throw new ApiException(ErrorCode.LIST_LOCKED, "\"" + v.label() + "\" is what we fall back to when nothing else is set, so it stays. You can rename it.");
        }
        if (retire && dao.values(l.code()).stream().filter(ValueRow::active).count() <= 1) {
            throw new ApiException(ErrorCode.LIST_LOCKED, "This is the last value in use. Add another before retiring it.");
        }
        if (!retire) {
            for (ValueRow o : dao.values(l.code())) {
                if (o.id() != v.id() && o.active() && o.label().equalsIgnoreCase(v.label())
                        && o.scopeType().equals(v.scopeType()) && Objects.equals(o.scopeValue(), v.scopeValue())) {
                    throw new ApiException(ErrorCode.LIST_VALUE_EXISTS, "\"" + o.label() + "\" is already in use here. Rename one first.");
                }
            }
        }
        int order = v.order();
        if (!retire) {
            order = dao.values(l.code()).stream().filter(ValueRow::active).mapToInt(ValueRow::order).max().orElse(-1) + 1;
        }
        AdminSupport.stale(dao.updateValue(v.id(), version, v.label(), order, !retire, c.login()));
        changed(c, l, v.code(), retire ? "retired" : "restored", Map.of("label", v.label()));
        return valueOf(c, roles, l, id);
    }

    // ------------------------------------------------------------------ helpers

    private ListRow listOf(String code) {
        return dao.list(code).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no list " + code + "."));
    }

    private ValueRow valueRow(Caller c, ListRow l, long id) {
        return dao.value(l.code(), id).filter(v -> sees(c, v))
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no such value in " + l.name() + "."));
    }

    private Map<String, Object> valueOf(Caller c, Set<String> roles, ListRow l, long id) {
        Map<String, FieldAccess> a = access(c, roles, l);
        List<ValueRow> values = dao.values(l.code());
        List<ValueRow> active = values.stream().filter(ValueRow::active).toList();
        ValueRow v = values.stream().filter(x -> x.id() == id).findFirst().orElseThrow();
        Map<String, Integer> usage = a.containsKey("whereUsed") ? dao.usage(l.code()) : Map.of();
        return valueView(l, v, a, support.scopeNames(), usage, active, active.size());
    }

    private void changed(Caller c, ListRow l, String valueCode, String change, Map<String, Object> detail) {
        Map<String, Object> d = new LinkedHashMap<>(detail);
        d.put("list", l.code());
        d.put("value", valueCode);
        d.put("change", change);
        audit.record(new AuditService.Entry(c.login(), "list.value." + change, "LIST", l.code(), null, "GLOBAL", null, d));
        outbox.publish("config.version.published", "LIST", l.code(), Map.of("list", l.code(), "value", valueCode,
                "change", change, "by", c.login()));
    }

    private Map<String, String> roleNames() {
        Map<String, String> out = new LinkedHashMap<>();
        for (RoleRow r : dao.roles()) {
            out.put(r.code(), r.name());
        }
        return out;
    }
}
