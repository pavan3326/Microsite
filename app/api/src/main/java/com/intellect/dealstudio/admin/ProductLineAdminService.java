package com.intellect.dealstudio.admin;

import static com.intellect.dealstudio.admin.AdminSupport.SCREEN_GROUPS;
import static com.intellect.dealstudio.admin.AdminSupport.SCREEN_LINES;
import static com.intellect.dealstudio.admin.AdminSupport.holds;
import static com.intellect.dealstudio.admin.AdminSupport.scopeView;
import static com.intellect.dealstudio.admin.AdminSupport.text;
import static com.intellect.dealstudio.admin.AdminSupport.who;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.admin.AdminDao.GrantRow;
import com.intellect.dealstudio.admin.AdminDao.GroupRow;
import com.intellect.dealstudio.admin.AdminDao.LineRow;
import com.intellect.dealstudio.admin.AdminDao.PersonRow;
import com.intellect.dealstudio.admin.AdminDao.RequestRow;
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
 * The product line registry (DS-ADM-11, SC-B01; UJ-B01) and each line's owner group (DS-ADM-02, SC-A04). The
 * administrator registers a line with its business unit, regions and opportunity types; the line's own admin then
 * completes the summary, current release and knowledge source. Registering a line creates its owner group, whose
 * members are the active owner-group roles at that line: adding one is a role request for security to approve,
 * removing one ends the role at once.
 */
@Service
public class ProductLineAdminService {

    private static final List<String> SOURCES = List.of("MSOCK", "TEMPLATE");

    private final AdminDao dao;
    private final AdminSupport support;
    private final AuditService audit;
    private final OutboxService outbox;

    public ProductLineAdminService(AdminDao dao, AdminSupport support, AuditService audit, OutboxService outbox) {
        this.dao = dao;
        this.support = support;
        this.audit = audit;
        this.outbox = outbox;
    }

    private static boolean owns(Caller c, String line) {
        return AdminSupport.linesAdministered(c).contains(line);
    }

    private Map<String, FieldAccess> lineAccess(Caller c, Set<String> roles, String line) {
        Map<String, FieldAccess> a = new LinkedHashMap<>();
        RecordRelation rel = new RecordRelation(line != null && owns(c, line), false);
        a.putAll(support.fields(SCREEN_LINES, "registration", roles, rel));
        a.putAll(support.fields(SCREEN_LINES, "details", roles, rel));
        return a;
    }

    private static Map<String, String> modes(Map<String, FieldAccess> a) {
        Map<String, String> m = new LinkedHashMap<>();
        a.forEach((k, x) -> m.put(k, x.name().toLowerCase()));
        return m;
    }

    // ================================================================== registry

    public Map<String, Object> lines(Caller c) {
        Set<String> roles = support.screenRoles(c, SCREEN_LINES);
        Map<String, String> names = support.scopeNames();
        List<Map<String, Object>> items = new ArrayList<>();
        for (LineRow l : dao.lines()) {
            Map<String, Object> m = summary(l, names);
            m.put("canEdit", lineAccess(c, roles, l.code()).values().stream().anyMatch(x -> x == FieldAccess.EDIT));
            m.put("mine", owns(c, l.code()));
            items.add(m);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", items);
        boolean register = lineAccess(c, roles, null).get("name") == FieldAccess.EDIT && holds(c, "CFG_MANAGE");
        out.put("actions", register ? List.of("register") : List.of());
        return out;
    }

    private Map<String, Object> summary(LineRow l, Map<String, String> names) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", l.code());
        m.put("name", l.name());
        m.put("businessUnit", scopeView("BU", l.bu(), null, null, names, null));
        m.put("status", l.status());
        m.put("regions", dao.lineRegions(l.code()).stream().map(r -> scopeView("REGION", r, null, null, names, null)).toList());
        m.put("opportunityTypes", dao.lineOppTypes(l.code()));
        m.put("missing", missing(l));
        return m;
    }

    private static List<String> missing(LineRow l) {
        List<String> out = new ArrayList<>();
        if (l.summary() == null) {
            out.add("summary");
        }
        if (l.currentRelease() == null) {
            out.add("currentRelease");
        }
        if (l.knowledgeSource() == null) {
            out.add("knowledgeSource");
        }
        return out;
    }

    public Map<String, Object> line(Caller c, String code) {
        Set<String> roles = support.screenRoles(c, SCREEN_LINES);
        return lineView(c, roles, lineOf(code));
    }

    private Map<String, Object> lineView(Caller c, Set<String> roles, LineRow l) {
        Map<String, String> names = support.scopeNames();
        Map<String, FieldAccess> a = lineAccess(c, roles, l.code());
        Map<String, Object> m = summary(l, names);
        if (l.summary() != null) {
            m.put("summary", l.summary());
        }
        if (l.currentRelease() != null) {
            m.put("currentRelease", l.currentRelease());
        }
        if (l.knowledgeSource() != null) {
            m.put("knowledgeSource", l.knowledgeSource());
        }
        m.put("registeredBy", who(l.registeredBy(), people()));
        dao.group(l.code()).ifPresent(g -> m.put("ownerGroup", Map.of("name", g.name(),
                "members", members(l.code()).size())));
        m.put("version", l.version());
        m.put("access", modes(a));
        m.put("actions", a.values().stream().anyMatch(x -> x == FieldAccess.EDIT) ? List.of("edit") : List.of());
        return m;
    }

    @Transactional
    public Map<String, Object> register(Caller c, Map<String, Object> in) {
        Set<String> roles = support.screenRoles(c, SCREEN_LINES);
        Map<String, FieldAccess> a = lineAccess(c, roles, null);
        support.requireEdit(c, SCREEN_LINES, a, List.of("name", "businessUnit", "regions", "opportunityTypes"),
                "PRODUCT_LINE", "new");
        if (!holds(c, "CFG_MANAGE")) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "None of your roles allows registering a product line.");
        }
        String name = text(in, "name", "name", 200, true);
        String bu = text(in, "businessUnit", "businessUnit", 40, true);
        if (!dao.scopeExists("BU", bu)) {
            throw new ApiException(ErrorCode.VAL_UNKNOWN, "There is no business unit " + bu + ".", "businessUnit");
        }
        List<String> regions = regions(in);
        List<String> types = types(in);
        String code = AdminSupport.codeOf(name, 60);
        if (dao.scopeExists("PRODUCT_LINE", code) || dao.scopeNameTaken("PRODUCT_LINE", name)) {
            throw new ApiException(ErrorCode.PRODUCT_LINE_EXISTS, "A product line called " + name + " is already registered.", "name");
        }
        dao.registerLine(code, name, bu, c.login());
        dao.setLineRegions(code, regions);
        dao.setLineOppTypes(code, types);
        dao.ensureGroup(code, name, bu, c.login());
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("name", name);
        d.put("businessUnit", bu);
        d.put("regions", regions);
        d.put("opportunityTypes", types);
        audit.record(new AuditService.Entry(c.login(), "productline.registered", "PRODUCT_LINE", code, bu, "PRODUCT_LINE", code, d));
        outbox.publish("productline.registered", "PRODUCT_LINE", code, Map.of("productLine", code, "businessUnit", bu,
                "registeredBy", c.login()));
        return lineView(c, roles, lineOf(code));
    }

    private List<String> regions(Map<String, Object> in) {
        List<String> regions = AdminSupport.strings(in.get("regions"), "regions");
        if (regions == null || regions.isEmpty()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Pick at least one region.", "regions");
        }
        for (String r : regions) {
            if (!dao.scopeExists("REGION", r)) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "There is no region " + r + ".", "regions");
            }
        }
        return regions;
    }

    private List<String> types(Map<String, Object> in) {
        List<String> types = AdminSupport.strings(in.get("opportunityTypes"), "opportunityTypes");
        if (types == null || types.isEmpty()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Pick at least one opportunity type.", "opportunityTypes");
        }
        List<String> known = dao.values("OPPORTUNITY_TYPE").stream().filter(ValueRow::active).map(ValueRow::code).toList();
        for (String t : types) {
            if (!known.contains(t)) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "There is no opportunity type " + t + " in use.", "opportunityTypes");
            }
        }
        return types;
    }

    @Transactional
    public Map<String, Object> update(Caller c, String code, Long ifMatch, Map<String, Object> in) {
        Set<String> roles = support.screenRoles(c, SCREEN_LINES);
        LineRow l = lineOf(code);
        Map<String, FieldAccess> a = lineAccess(c, roles, code);
        List<String> keys = in.keySet().stream().filter(k -> List.of("name", "regions", "opportunityTypes", "summary",
                "currentRelease", "knowledgeSource", "businessUnit").contains(k)).toList();
        if (keys.isEmpty()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Send at least one detail to change.", "summary");
        }
        if (in.containsKey("businessUnit")) {
            throw new ApiException(ErrorCode.VAL_RANGE, "A line stays in the business unit it was registered in.", "businessUnit");
        }
        support.requireEdit(c, SCREEN_LINES, a, keys, "PRODUCT_LINE", code);
        long version = AdminSupport.expect(ifMatch, l.version());
        String name = in.containsKey("name") ? text(in, "name", "name", 200, true) : l.name();
        if (!name.equalsIgnoreCase(l.name()) && dao.scopeNameTaken("PRODUCT_LINE", name)) {
            throw new ApiException(ErrorCode.PRODUCT_LINE_EXISTS, "A product line called " + name + " is already registered.", "name");
        }
        String summary = in.containsKey("summary") ? text(in, "summary", "summary", 1000, false) : l.summary();
        String release = in.containsKey("currentRelease") ? text(in, "currentRelease", "currentRelease", 40, false) : l.currentRelease();
        String source = in.containsKey("knowledgeSource") ? text(in, "knowledgeSource", "knowledgeSource", 20, false) : l.knowledgeSource();
        if (source != null && !SOURCES.contains(source)) {
            throw new ApiException(ErrorCode.VAL_UNKNOWN, "Knowledge comes from the product knowledge base or from our template.", "knowledgeSource");
        }
        String status = summary != null && release != null && source != null ? "DETAILS_DONE" : "REGISTERED";
        AdminSupport.stale(dao.updateLine(code, version, name, summary, release, source, status, c.login()));
        if (in.containsKey("regions")) {
            dao.setLineRegions(code, regions(in));
        }
        if (in.containsKey("opportunityTypes")) {
            dao.setLineOppTypes(code, types(in));
        }
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("fields", keys.stream().sorted().toList());
        d.put("statusBefore", l.status());
        d.put("statusAfter", status);
        audit.record(new AuditService.Entry(c.login(), "productline.changed", "PRODUCT_LINE", code, l.bu(), "PRODUCT_LINE", code, d));
        return lineView(c, roles, lineOf(code));
    }

    // ================================================================== owner groups

    private Map<String, FieldAccess> groupAccess(Set<String> roles, Caller c, String line) {
        return support.fields(SCREEN_GROUPS, "group", roles, new RecordRelation(owns(c, line), false));
    }

    private List<GrantRow> members(String line) {
        return dao.grants().stream().filter(GrantRow::active)
                .filter(g -> AccessAdminService.GROUP_ROLES.contains(g.role()) && line.equals(g.productLine()))
                .filter(g -> "PRODUCT_LINE".equals(g.scopeType()) || "REGION".equals(g.scopeType()))
                .toList();
    }

    public Map<String, Object> group(Caller c, String code) {
        Set<String> roles = support.screenRoles(c, SCREEN_GROUPS);
        LineRow l = lineOf(code);
        Map<String, FieldAccess> a = groupAccess(roles, c, code);
        if (!c.roles().contains("ADM") && !owns(c, code)) {
            throw new ApiException(ErrorCode.OUT_OF_SCOPE, "You look after the owner group of your own product line only.");
        }
        Map<String, String> names = support.scopeNames();
        Map<String, String> people = people();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("productLine", Map.of("code", l.code(), "name", l.name()));
        GroupRow g = dao.group(code).orElse(null);
        out.put("name", g == null ? l.name() + " owner group" : g.name());
        out.put("version", g == null ? 0 : g.version());
        boolean edit = a.get("membersByRole") == FieldAccess.EDIT;
        Map<String, RoleRow> roleRows = new LinkedHashMap<>();
        dao.roles().forEach(r -> roleRows.put(r.code(), r));
        List<GrantRow> members = members(code);
        List<RequestRow> pending = dao.requests("PENDING").stream()
                .filter(r -> AccessAdminService.GROUP_ROLES.contains(r.role()) && code.equals(r.productLine())).toList();
        List<Map<String, Object>> slots = new ArrayList<>();
        for (String role : AccessAdminService.GROUP_ROLES) {
            Map<String, Object> s = new LinkedHashMap<>();
            s.put("role", role);
            RoleRow rr = roleRows.get(role);
            s.put("roleName", rr == null ? role : rr.name());
            s.put("does", rr == null ? null : rr.description());
            List<Map<String, Object>> ms = new ArrayList<>();
            for (GrantRow gr : members) {
                if (!gr.role().equals(role)) {
                    continue;
                }
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("grantId", gr.grantId());
                m.put("person", who(gr.login(), people));
                m.put("scope", scopeView(gr.scopeType(), "REGION".equals(gr.scopeType()) ? gr.region() : gr.productLine(),
                        gr.bu(), "REGION".equals(gr.scopeType()) ? gr.productLine() : null, names, null));
                m.put("version", gr.version());
                m.put("actions", edit && !gr.login().equals(c.login()) ? List.of("remove") : List.of());
                ms.add(m);
            }
            s.put("members", ms);
            s.put("waiting", pending.stream().filter(r -> r.role().equals(role)).map(r -> {
                Map<String, Object> w = new LinkedHashMap<>();
                w.put("id", r.id());
                w.put("person", who(r.login(), people));
                w.put("requestedBy", who(r.requestedBy(), people));
                return w;
            }).toList());
            slots.add(s);
        }
        out.put("slots", slots);
        out.put("regions", dao.lineRegions(code).stream().map(r -> scopeView("REGION", r, null, null, names, null)).toList());
        if (edit) {
            List<Map<String, Object>> candidates = new ArrayList<>();
            for (PersonRow p : dao.people()) {
                if ("ACTIVE".equals(p.status())) {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("login", p.login());
                    m.put("name", p.name());
                    m.put("jobTitle", p.jobTitle());
                    candidates.add(m);
                }
            }
            out.put("candidates", candidates);
        }
        out.put("access", modes(a));
        List<String> actions = new ArrayList<>();
        if (a.get("groupName") == FieldAccess.EDIT) {
            actions.add("rename");
        }
        if (edit) {
            actions.add("addMember");
        }
        out.put("actions", actions);
        return out;
    }

    @Transactional
    public Map<String, Object> renameGroup(Caller c, String code, Long ifMatch, Map<String, Object> in) {
        Set<String> roles = support.screenRoles(c, SCREEN_GROUPS);
        LineRow l = lineOf(code);
        if (!c.roles().contains("ADM") && !owns(c, code)) {
            throw new ApiException(ErrorCode.OUT_OF_SCOPE, "You look after the owner group of your own product line only.");
        }
        support.requireEdit(c, SCREEN_GROUPS, groupAccess(roles, c, code), List.of("groupName"), "OWNER_GROUP", code);
        String name = text(in, "name", "groupName", 200, true);
        // A line registered before groups existed has no row yet and reads as version 0; renaming it makes the row,
        // so the caller's 0 is the version it saw, and the new row's version is the one to guard.
        boolean existed = dao.group(code).isPresent();
        GroupRow g = dao.ensureGroup(code, l.name(), l.bu(), c.login());
        long version = existed ? AdminSupport.expect(ifMatch, g.version()) : AdminSupport.expect(ifMatch == null ? null : (ifMatch == 0 ? g.version() : ifMatch), g.version());
        AdminSupport.stale(dao.renameGroup(g.id(), version, name, c.login()));
        audit.record(new AuditService.Entry(c.login(), "ownergroup.renamed", "OWNER_GROUP", code, l.bu(), "PRODUCT_LINE", code,
                Map.of("before", g.name(), "after", name)));
        return group(c, code);
    }

    // ------------------------------------------------------------------ helpers

    private LineRow lineOf(String code) {
        return dao.line(code).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no product line " + code + "."));
    }

    private Map<String, String> people() {
        Map<String, String> m = new LinkedHashMap<>();
        dao.people().forEach(p -> m.put(p.login(), p.name()));
        return m;
    }
}
