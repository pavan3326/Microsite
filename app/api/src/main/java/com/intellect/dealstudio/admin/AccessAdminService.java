package com.intellect.dealstudio.admin;

import static com.intellect.dealstudio.admin.AdminSupport.SCREEN_GROUPS;
import static com.intellect.dealstudio.admin.AdminSupport.SCREEN_PEOPLE;
import static com.intellect.dealstudio.admin.AdminSupport.holds;
import static com.intellect.dealstudio.admin.AdminSupport.holdsOn;
import static com.intellect.dealstudio.admin.AdminSupport.scopeView;
import static com.intellect.dealstudio.admin.AdminSupport.text;
import static com.intellect.dealstudio.admin.AdminSupport.who;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.admin.AdminDao.DealRow;
import com.intellect.dealstudio.admin.AdminDao.GrantRow;
import com.intellect.dealstudio.admin.AdminDao.ItemRow;
import com.intellect.dealstudio.admin.AdminDao.PersonRow;
import com.intellect.dealstudio.admin.AdminDao.RequestRow;
import com.intellect.dealstudio.admin.AdminDao.ReviewRow;
import com.intellect.dealstudio.admin.AdminDao.RoleRow;
import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.BusinessDate;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldAccess;
import com.intellect.dealstudio.config.RecordRelation;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.ScopedRecord;
import com.intellect.dealstudio.jobs.OutboxService;

/**
 * People and access (DS-ADM-01, SC-A02; UJ-A02). The administrator adds people and asks for roles at a scope; the
 * security officer approves or rejects each request; nobody approves a request they made or a role for themselves.
 * An approved request becomes a grant, which the session, bids and meetings read on the next request. Removing a role
 * takes effect at once and needs no second person. Each quarter the administrator prepares the access review (keep or
 * remove every grant) and the security officer confirms it; nobody confirms a review they prepared or decides on a
 * grant of their own. The product line admin reads who holds roles on their own lines.
 */
@Service
public class AccessAdminService {

    /** The owner group's roles (masters: "Product line owner group"). */
    static final List<String> GROUP_ROLES = List.of("PLA", "CED", "PLP", "CMO", "SBO", "RGO");
    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    private final AdminDao dao;
    private final AdminSupport support;
    private final AuditService audit;
    private final OutboxService outbox;
    private final BusinessDate businessDate;

    public AccessAdminService(AdminDao dao, AdminSupport support, AuditService audit, OutboxService outbox,
                              BusinessDate businessDate) {
        this.dao = dao;
        this.support = support;
        this.audit = audit;
        this.outbox = outbox;
        this.businessDate = businessDate;
    }

    // ================================================================== context

    /** How one person stands on the people screen. */
    private record View(Caller c, Set<String> roles, boolean full, boolean manage, boolean review, Set<String> lines,
                        Map<String, FieldAccess> person, Map<String, FieldAccess> grant, Map<String, FieldAccess> rev,
                        Map<String, String> names, Map<String, String> scopes, Map<String, RoleRow> roleRows,
                        Map<Long, DealRow> deals) {
    }

    private View view(Caller c) {
        Set<String> roles = support.screenRoles(c, SCREEN_PEOPLE);
        boolean manage = holds(c, "IAM_MANAGE");
        boolean review = holds(c, "IAM_REVIEW");
        Set<String> lines = AdminSupport.linesAdministered(c);
        Map<String, String> names = dao.people().stream().collect(Collectors.toMap(PersonRow::login, PersonRow::name));
        Map<String, RoleRow> roleRows = new LinkedHashMap<>();
        dao.roles().forEach(r -> roleRows.put(r.code(), r));
        Map<Long, DealRow> deals = new HashMap<>();
        dao.openDeals().forEach(d -> deals.put(d.bidId(), d));
        return new View(c, roles, manage || review, manage, review, lines,
                support.fields(SCREEN_PEOPLE, "person", roles, RecordRelation.NONE),
                support.fields(SCREEN_PEOPLE, "grant", roles, RecordRelation.NONE),
                support.fields(SCREEN_PEOPLE, "review", roles, RecordRelation.NONE),
                names, support.scopeNames(), roleRows, deals);
    }

    /** A grant the viewer may see: everything for administrators and security, their own lines for a line admin. */
    private static boolean sees(View v, String productLine) {
        return v.full() || (productLine != null && v.lines().contains(productLine));
    }

    // ================================================================== people

    public Map<String, Object> people(Caller c) {
        View v = view(c);
        List<GrantRow> grants = dao.grants();
        Map<Long, List<GrantRow>> byUser = new HashMap<>();
        grants.stream().filter(GrantRow::active).filter(g -> sees(v, g.productLine()))
                .forEach(g -> byUser.computeIfAbsent(g.userId(), k -> new ArrayList<>()).add(g));
        Map<Long, Long> pending = new HashMap<>();
        if (v.full()) {
            dao.requests("PENDING").forEach(r -> pending.merge(r.userId(), 1L, Long::sum));
        }
        List<Map<String, Object>> items = new ArrayList<>();
        int noAccess = 0;
        for (PersonRow p : dao.people()) {
            List<GrantRow> mine = byUser.getOrDefault(p.userId(), List.of());
            if (!v.full() && mine.isEmpty()) {
                continue; // a line admin sees the people on their own lines only
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("login", p.login());
            m.put("name", p.name());
            if (v.person().containsKey("nameAndJobTitle")) {
                m.put("jobTitle", p.jobTitle());
            }
            if (v.person().containsKey("status")) {
                m.put("status", p.status());
            }
            m.put("roles", mine.stream().map(GrantRow::role).collect(Collectors.toCollection(TreeSet::new)));
            if (v.full()) {
                m.put("pending", pending.getOrDefault(p.userId(), 0L));
            }
            if ("ACTIVE".equals(p.status()) && mine.isEmpty()) {
                noAccess++;
            }
            items.add(m);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", items);
        if (v.full()) {
            Map<String, Object> counts = new LinkedHashMap<>();
            counts.put("people", items.size());
            counts.put("pending", pending.values().stream().mapToLong(Long::longValue).sum());
            counts.put("withoutAccess", noAccess);
            out.put("counts", counts);
        }
        List<String> actions = new ArrayList<>();
        if (v.manage()) {
            actions.add("addPerson");
        }
        out.put("actions", actions);
        return out;
    }

    public Map<String, Object> person(Caller c, String login) {
        View v = view(c);
        PersonRow p = dao.person(login).orElseThrow(() -> notFound(login));
        return personView(v, p);
    }

    private Map<String, Object> personView(View v, PersonRow p) {
        List<GrantRow> grants = dao.grantsOf(p.userId()).stream().filter(g -> sees(v, g.productLine())).toList();
        if (!v.full() && grants.stream().noneMatch(GrantRow::active)) {
            throw notFound(p.login()); // a line admin cannot look people up outside their lines
        }
        Map<Long, String> lastReview = lastReviewed();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("login", p.login());
        m.put("name", p.name());
        if (v.person().containsKey("nameAndJobTitle")) {
            m.put("jobTitle", p.jobTitle());
        }
        if (v.person().containsKey("email")) {
            m.put("email", p.email());
        }
        if (v.person().containsKey("status")) {
            m.put("status", p.status());
            m.put("source", p.source());
        }
        if (p.region() != null) {
            m.put("region", scopeView("REGION", p.region(), null, null, v.scopes(), null));
        }
        m.put("createdAt", p.createdAt() == null ? null : p.createdAt().toString());
        m.put("version", p.version());
        Map<String, String> access = new LinkedHashMap<>();
        v.person().forEach((k, a) -> access.put(k, a.name().toLowerCase()));
        v.grant().forEach((k, a) -> access.put(k, a.name().toLowerCase()));
        m.put("access", access);
        List<Map<String, Object>> gs = new ArrayList<>();
        for (GrantRow g : grants) {
            gs.add(grantView(v, g, lastReview));
        }
        m.put("grants", gs);
        if (v.grant().containsKey("reason")) {
            m.put("requests", dao.requestsOf(p.userId()).stream().map(r -> requestView(v, r)).toList());
        }
        List<String> actions = new ArrayList<>();
        boolean self = p.login().equals(v.c().login());
        if (v.manage() && !"LEFT".equals(p.status())) {
            actions.add("edit");
            if ("ACTIVE".equals(p.status())) {
                actions.add("requestRole");
            }
            if (!self) {
                actions.add("markLeft");
            }
        }
        m.put("actions", actions);
        return m;
    }

    private Map<String, Object> grantView(View v, GrantRow g, Map<Long, String> lastReview) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", g.grantId());
        m.put("role", g.role());
        m.put("roleName", roleName(v, g.role()));
        m.put("scope", scope(v, g.scopeType(), g.scopeValue(), g.bu(), g.productLine(), g.region(), g.bidId()));
        m.put("active", g.active());
        if (v.grant().containsKey("reason")) {
            m.put("grantedBy", who(g.grantedBy(), v.names()));
            if (g.approvedBy() != null) {
                m.put("approvedBy", who(g.approvedBy(), v.names()));
            }
            if (g.revokedBy() != null) {
                m.put("revokedBy", who(g.revokedBy(), v.names()));
                m.put("revokeReason", g.revokeReason());
            }
        }
        if (g.validTo() != null && g.revokedBy() == null) {
            m.put("validTo", g.validTo().toString());
        }
        String last = lastReview.get(g.grantId());
        if (last != null) {
            m.put("lastReview", last);
        }
        m.put("version", g.version());
        List<String> actions = new ArrayList<>();
        // 10-Dec-2026 write sweep: the person view belongs to the People screen (DS-ADM-01). A line admin may
        // remove owner-group roles, but does that on the Owner groups screen (DS-ADM-02), which lists its own
        // members. Here the button is offered only to someone the People screen lets change roles, so a
        // read-mode viewer (PLA) no longer sees Remove.
        boolean screenEdits = v.grant().get("roleAndScope") == FieldAccess.EDIT;
        if (screenEdits && g.active() && !g.login().equals(v.c().login()) && canRemove(v.c(), g)) {
            actions.add("revoke");
        }
        m.put("actions", actions);
        return m;
    }

    private Map<String, Object> requestView(View v, RequestRow r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.id());
        m.put("person", who(r.login(), v.names()));
        m.put("role", r.role());
        m.put("roleName", roleName(v, r.role()));
        m.put("scope", scope(v, r.scopeType(), r.scopeValue(), r.bu(), r.productLine(), r.region(), r.bidId()));
        m.put("reason", r.reason());
        if (r.validTo() != null) {
            m.put("validTo", r.validTo().toString());
        }
        m.put("status", r.status());
        m.put("requestedBy", who(r.requestedBy(), v.names()));
        m.put("createdAt", r.requestedAt() == null ? null : r.requestedAt().toString());
        if (r.decidedBy() != null) {
            m.put("decidedBy", who(r.decidedBy(), v.names()));
        }
        if (r.decisionNote() != null) {
            m.put("decisionNote", r.decisionNote());
        }
        m.put("version", r.version());
        List<String> actions = new ArrayList<>();
        String heldBack = null;
        if ("PENDING".equals(r.status())) {
            if (v.review()) {
                if (r.requestedBy().equals(v.c().login())) {
                    heldBack = "OWN_REQUEST";
                } else if (r.login().equals(v.c().login())) {
                    heldBack = "OWN_ROLE";
                } else {
                    actions.add("approve");
                    actions.add("reject");
                }
            }
            if (r.requestedBy().equals(v.c().login())) {
                actions.add("withdraw");
            }
        }
        if (heldBack != null) {
            m.put("heldBack", heldBack);
        }
        m.put("actions", actions);
        return m;
    }

    private Map<String, Object> scope(View v, String type, String value, String bu, String pl, String region, Long bidId) {
        String code = switch (type) {
            case "BU" -> bu;
            case "PRODUCT_LINE" -> pl;
            case "REGION" -> region;
            case "DEAL" -> value;
            default -> value;
        };
        String dealName = null;
        if ("DEAL".equals(type) && bidId != null) {
            DealRow d = v.deals().get(bidId);
            if (d == null) {
                d = dao.deal(bidId).orElse(null);
            }
            if (d != null) {
                dealName = d.account() + ": " + d.title();
            }
        }
        return scopeView(type, code, bu, "REGION".equals(type) ? pl : null, v.scopes(), dealName);
    }

    private static String roleName(View v, String code) {
        RoleRow r = v.roleRows().get(code);
        return r == null ? code : r.name();
    }

    /** Grant id to the last confirmed review that kept it ("2026-Q4"). */
    private Map<Long, String> lastReviewed() {
        Map<Long, String> out = new HashMap<>();
        // Small: one row per grant per quarter.
        for (String period : List.of(currentPeriod(), previous(currentPeriod()), previous(previous(currentPeriod())))) {
            dao.review(period).filter(r -> "CONFIRMED".equals(r.status())).ifPresent(r -> {
                for (ItemRow i : dao.items(r.id())) {
                    if ("KEEP".equals(i.decision())) {
                        out.merge(i.grantId(), r.period(), (a, b) -> a.compareTo(b) >= 0 ? a : b);
                    }
                }
            });
        }
        return out;
    }

    // ------------------------------------------------------------------ add and change people

    @Transactional
    public Map<String, Object> addPerson(Caller c, Map<String, Object> in) {
        View v = view(c);
        requireManage(v);
        support.requireEdit(c, SCREEN_PEOPLE, v.person(), in.keySet().stream().map(AccessAdminService::personField)
                .filter(Objects::nonNull).toList(), "USER", "new");
        String name = text(in, "name", "nameAndJobTitle", 200, true);
        String jobTitle = text(in, "jobTitle", "nameAndJobTitle", 200, false);
        String email = email(in);
        String region = region(in, v);
        String login = text(in, "login", "login", 120, false);
        login = login == null ? loginOf(name) : login.toLowerCase();
        if (!login.matches("[a-z][a-z0-9.\\-]{1,119}")) {
            throw new ApiException(ErrorCode.VAL_FMT, "A sign-in name uses lower-case letters, digits, dots and dashes.", "login");
        }
        if (dao.person(login).isPresent()) {
            throw new ApiException(ErrorCode.PERSON_EXISTS, "Someone already signs in as " + login + ". Open their record instead.", "login");
        }
        long id = dao.addPerson(login, name, email, jobTitle, region, null, c.login());
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("name", name);
        detail.put("source", "MANUAL");
        audit.record(new AuditService.Entry(c.login(), "user.provisioned", "USER", login, null, "GLOBAL", null, detail));
        outbox.publish("user.provisioned", "USER", login, Map.of("login", login, "userId", id, "source", "MANUAL"));
        return personView(view(c), dao.person(login).orElseThrow());
    }

    private static String personField(String key) {
        return switch (key) {
            case "name", "jobTitle" -> "nameAndJobTitle";
            case "email" -> "email";
            case "status" -> "status";
            default -> null;
        };
    }

    @Transactional
    public Map<String, Object> updatePerson(Caller c, String login, Long ifMatch, Map<String, Object> in) {
        View v = view(c);
        PersonRow p = dao.person(login).orElseThrow(() -> notFound(login));
        requireManage(v);
        support.requireEdit(c, SCREEN_PEOPLE, v.person(), in.keySet().stream().map(AccessAdminService::personField)
                .filter(Objects::nonNull).toList(), "USER", login);
        long version = AdminSupport.expect(ifMatch, p.version());
        if ("LEFT".equals(p.status())) {
            throw new ApiException(ErrorCode.GRANT_STATE, p.name() + " has left. Their record is kept as it was.");
        }
        String name = in.containsKey("name") ? text(in, "name", "nameAndJobTitle", 200, true) : p.name();
        String jobTitle = in.containsKey("jobTitle") ? text(in, "jobTitle", "nameAndJobTitle", 200, false) : p.jobTitle();
        String email = in.containsKey("email") ? email(in) : p.email();
        String region = in.containsKey("region") ? region(in, v) : p.region();
        String status = p.status();
        if (in.containsKey("status")) {
            status = text(in, "status", "status", 20, true);
            if (!List.of("ACTIVE", "DISABLED", "LEFT").contains(status)) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "A person is active, disabled or has left.", "status");
            }
            if (!status.equals(p.status()) && login.equals(c.login())) {
                throw new ApiException(ErrorCode.ADMIN_FOUR_EYES, "Ask another administrator to change your own status.", "status");
            }
        }
        AdminSupport.stale(dao.updatePerson(p.userId(), version, name, email, jobTitle, region, status, c.login()));
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("fields", new TreeSet<>(in.keySet()));
        detail.put("statusBefore", p.status());
        detail.put("statusAfter", status);
        audit.record(new AuditService.Entry(c.login(), "user.changed", "USER", login, null, "GLOBAL", null, detail));
        if ("LEFT".equals(status) && !"LEFT".equals(p.status())) {
            // EV-ACC-03: a person leaves. Every role they hold ends today and their waiting requests are withdrawn.
            for (GrantRow g : dao.grantsOf(p.userId())) {
                if (g.active()) {
                    revokeNow(c, g, "Left the company.");
                }
            }
            for (RequestRow r : dao.requestsOf(p.userId())) {
                if ("PENDING".equals(r.status())) {
                    dao.decideRequest(r.id(), r.version(), "WITHDRAWN", c.login(), "The person left.", null, false);
                }
            }
        }
        return personView(view(c), dao.person(login).orElseThrow());
    }

    private static String email(Map<String, Object> in) {
        String e = text(in, "email", "email", 200, false);
        if (e != null && !EMAIL.matcher(e).matches()) {
            throw new ApiException(ErrorCode.VAL_FMT, "Enter an email address like name@example.com.", "email");
        }
        return e;
    }

    private String region(Map<String, Object> in, View v) {
        String r = text(in, "region", "region", 40, false);
        if (r != null && !v.scopes().containsKey("REGION:" + r)) {
            throw new ApiException(ErrorCode.VAL_UNKNOWN, "There is no region " + r + ".", "region");
        }
        return r;
    }

    /**
     * The demo directory's rule: lower case, spaces as dots. 10-Dec-2026 write sweep: digits are now kept ("Gov Sweep
     * 622443" became gov.sweep before), since a sign-in name allows them and dropping them made clashes likelier.
     */
    static String loginOf(String name) {
        return name.toLowerCase().replaceAll("[^a-z0-9 ]", "").strip().replaceAll(" +", ".");
    }

    // ================================================================== role requests

    public Map<String, Object> requests(Caller c, String status) {
        View v = view(c);
        if (!v.full()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Only administrators and security see requests for roles.");
        }
        String s = status == null || status.isBlank() ? "PENDING" : status.strip().toUpperCase();
        if (!List.of("PENDING", "APPROVED", "REJECTED", "WITHDRAWN", "ALL").contains(s)) {
            throw new ApiException(ErrorCode.VAL_UNKNOWN, "Ask for pending, approved, rejected, withdrawn or all requests.", "status");
        }
        List<Map<String, Object>> items = dao.requests("ALL".equals(s) ? null : s).stream().map(r -> requestView(v, r)).toList();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("status", s);
        out.put("items", items);
        return out;
    }

    /** What a role can be granted at: staff roles, business units, product lines, regions and open deals. */
    public Map<String, Object> options(Caller c) {
        boolean people = c.roles().stream().anyMatch(r -> List.of("ADM", "SEC", "PLA", "SOP").contains(r));
        if (!people) {
            support.screenRoles(c, SCREEN_GROUPS);
        }
        // no view(): sales operations reads these for list scopes and does not open the people page
        List<Map<String, Object>> roles = new ArrayList<>();
        for (RoleRow r : dao.roles()) {
            if (!"STAFF".equals(r.kind())) {
                continue;
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("code", r.code());
            m.put("name", r.name());
            m.put("group", r.group());
            m.put("does", r.description());
            m.put("wholeScope", r.wholeScope());
            roles.add(m);
        }
        Map<String, Object> scopes = new LinkedHashMap<>();
        List<Map<String, Object>> bus = new ArrayList<>();
        List<Map<String, Object>> lines = new ArrayList<>();
        List<Map<String, Object>> regions = new ArrayList<>();
        for (AdminDao.ScopeRow s : dao.scopes()) {
            if (!s.active()) {
                continue;
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("code", s.code());
            m.put("name", s.name());
            switch (s.type()) {
                case "BU" -> bus.add(m);
                case "PRODUCT_LINE" -> {
                    m.put("businessUnit", s.bu());
                    lines.add(m);
                }
                case "REGION" -> {
                    m.put("businessUnit", s.bu());
                    regions.add(m);
                }
                default -> { }
            }
        }
        List<Map<String, Object>> deals = new ArrayList<>();
        for (DealRow d : dao.openDeals()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("code", d.ref());
            m.put("name", d.account() + ": " + d.title());
            m.put("productLine", d.productLine());
            m.put("businessUnit", d.bu());
            deals.add(m);
        }
        scopes.put("businessUnits", bus);
        scopes.put("productLines", lines);
        scopes.put("regions", regions);
        scopes.put("deals", deals);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("roles", roles);
        out.put("scopes", scopes);
        out.put("groupRoles", GROUP_ROLES);
        return out;
    }

    /** The target of a request, resolved from {role, scope: {kind, code, productLine?}}. */
    private record Target(String role, String type, String value, String bu, String pl, String region, String oppType,
                          DealRow deal) {
        ScopedRecord record() {
            return new ScopedRecord(bu, pl, region, oppType, null);
        }
    }

    private Target target(View v, Map<String, Object> in) {
        String role = text(in, "role", "roleAndScope", 40, true);
        RoleRow r = v.roleRows().get(role);
        if (r == null || !"STAFF".equals(r.kind())) {
            throw new ApiException(ErrorCode.VAL_UNKNOWN, "There is no staff role " + role + ".", "role");
        }
        if (!(in.get("scope") instanceof Map<?, ?> scope)) {
            throw new ApiException(ErrorCode.VAL_REQ, "Say where the role applies.", "scope");
        }
        String kind = scope.get("kind") instanceof String k ? k : null;
        String type = kind == null ? null : AdminSupport.TYPE.get(kind);
        if (type == null) {
            throw new ApiException(ErrorCode.VAL_UNKNOWN, "A role applies everywhere, to a business unit, a product line, a region or a deal.", "scope");
        }
        String code = scope.get("code") instanceof String s && !s.isBlank() ? s.strip() : null;
        String pl = scope.get("productLine") instanceof String s && !s.isBlank() ? s.strip() : null;
        if (!"GLOBAL".equals(type) && code == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Pick the " + label(type) + " the role applies to.", "scope");
        }
        Map<String, String> names = v.scopes();
        return switch (type) {
            case "GLOBAL" -> new Target(role, type, null, null, null, null, null, null);
            case "BU" -> {
                known(names, "BU", code);
                yield new Target(role, type, code, code, null, null, null, null);
            }
            case "PRODUCT_LINE" -> new Target(role, type, code, buOf("PRODUCT_LINE", code), code, null, null, null);
            case "REGION" -> {
                String bu = buOf("REGION", code);
                if (pl != null) {
                    known(names, "PRODUCT_LINE", pl);
                }
                yield new Target(role, type, code, bu, pl, code, null, null);
            }
            default -> {
                if (r.wholeScope()) {
                    throw new ApiException(ErrorCode.VAL_RANGE, r.name() + " reads a whole business unit or more, so it is not given on one deal.", "scope");
                }
                DealRow d = dao.deal(code).filter(x -> "OPEN".equals(x.status()))
                        .orElseThrow(() -> new ApiException(ErrorCode.VAL_UNKNOWN, "There is no open deal " + code + ".", "scope"));
                yield new Target(role, type, d.ref(), d.bu(), d.productLine(), d.region(), d.oppType(), d);
            }
        };
    }

    private static String label(String type) {
        return switch (type) {
            case "BU" -> "business unit";
            case "PRODUCT_LINE" -> "product line";
            case "REGION" -> "region";
            default -> "deal";
        };
    }

    private static void known(Map<String, String> names, String type, String code) {
        if (!names.containsKey(type + ":" + code)) {
            throw new ApiException(ErrorCode.VAL_UNKNOWN, "There is no " + label(type) + " " + code + ".", "scope");
        }
    }

    private String buOf(String type, String code) {
        return dao.scopes().stream().filter(s -> s.type().equals(type) && s.code().equals(code)).findFirst()
                .map(AdminDao.ScopeRow::bu)
                .orElseThrow(() -> new ApiException(ErrorCode.VAL_UNKNOWN, "There is no " + label(type) + " " + code + ".", "scope"));
    }

    /** Asking for a role: an administrator anywhere their own grant covers; a line admin for their own owner group. */
    private void requireAsk(Caller c, Target t) {
        if (holdsOn(c, "IAM_MANAGE", t.record())) {
            return;
        }
        boolean group = GROUP_ROLES.contains(t.role()) && t.pl() != null
                && ("PRODUCT_LINE".equals(t.type()) || "REGION".equals(t.type()));
        if (group && holdsOn(c, "OWNER_GROUP_MANAGE", new ScopedRecord(t.bu(), t.pl(), null, null, null))) {
            return;
        }
        if (holds(c, "IAM_MANAGE") || holds(c, "OWNER_GROUP_MANAGE")) {
            throw new ApiException(ErrorCode.OUT_OF_SCOPE, "This role and scope are outside what you look after.");
        }
        throw new ApiException(ErrorCode.NO_PERMISSION, "None of your roles allows asking for roles.");
    }

    private boolean canRemove(Caller c, GrantRow g) {
        ScopedRecord r = new ScopedRecord(g.bu(), g.productLine(), g.region(), g.oppType(), null);
        if (holdsOn(c, "IAM_MANAGE", r)) {
            return true;
        }
        return GROUP_ROLES.contains(g.role()) && g.productLine() != null
                && holdsOn(c, "OWNER_GROUP_MANAGE", new ScopedRecord(g.bu(), g.productLine(), null, null, null));
    }

    @Transactional
    public Map<String, Object> requestRole(Caller c, String login, Map<String, Object> in) {
        boolean people = c.roles().stream().anyMatch(r -> List.of("ADM", "SEC").contains(r));
        support.screenRoles(c, people ? SCREEN_PEOPLE : SCREEN_GROUPS);
        View v = view(c);
        PersonRow p = dao.person(login).orElseThrow(() -> notFound(login));
        Target t = target(v, in);
        requireAsk(c, t);
        if (people) {
            support.requireEdit(c, SCREEN_PEOPLE, v.grant(), List.of("roleAndScope", "reason"), "USER", login);
        } else {
            // a line admin edits their own line's owner group ("E owner")
            Map<String, FieldAccess> fields = support.fields(SCREEN_GROUPS, "group", v.roles(),
                    new RecordRelation(t.pl() != null && v.lines().contains(t.pl()), false));
            support.requireEdit(c, SCREEN_GROUPS, fields, List.of("membersByRole"), "USER", login);
        }
        String reason = text(in, "reason", "reason", 400, true);
        LocalDate validTo = null;
        if (in.get("validTo") != null) {
            try {
                validTo = LocalDate.parse(String.valueOf(in.get("validTo")));
            } catch (DateTimeParseException e) {
                throw new ApiException(ErrorCode.VAL_FMT, "Give the end date as YYYY-MM-DD.", "validTo");
            }
            if (!validTo.isAfter(businessDate.today())) {
                throw new ApiException(ErrorCode.VAL_RANGE, "The end date must be after today.", "validTo");
            }
        }
        if (!"ACTIVE".equals(p.status())) {
            throw new ApiException(ErrorCode.GRANT_STATE, p.name() + " is not active, so they cannot be given a role.");
        }
        for (GrantRow g : dao.grantsOf(p.userId())) {
            if (g.active() && same(g.role(), g.scopeType(), g.bu(), g.productLine(), g.region(), g.scopeValue(), t)) {
                throw new ApiException(ErrorCode.GRANT_EXISTS, p.name() + " already holds this role here.");
            }
        }
        for (RequestRow r : dao.requestsOf(p.userId())) {
            if ("PENDING".equals(r.status()) && same(r.role(), r.scopeType(), r.bu(), r.productLine(), r.region(), r.scopeValue(), t)) {
                throw new ApiException(ErrorCode.GRANT_EXISTS, "This role is already waiting for approval for " + p.name() + ".");
            }
        }
        Long group = null;
        if (GROUP_ROLES.contains(t.role()) && t.pl() != null) {
            group = dao.ensureGroup(t.pl(), v.scopes().getOrDefault("PRODUCT_LINE:" + t.pl(), t.pl()), t.bu(), c.login()).id();
        }
        long id = dao.insertRequest(p.userId(), t.role(), t.type(), t.value(), t.bu(), t.pl(), t.region(), t.oppType(),
                t.deal() == null ? null : t.deal().bidId(), group, validTo, reason, c.login());
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("login", login);
        detail.put("role", t.role());
        detail.put("scope", t.type() + (t.value() == null ? "" : ":" + t.value()));
        detail.put("reason", reason);
        audit.record(new AuditService.Entry(c.login(), "role.requested", "GRANT_REQUEST", String.valueOf(id), t.bu(),
                t.type(), t.value(), detail));
        return requestView(view(c), dao.request(id).orElseThrow());
    }

    private static boolean same(String role, String type, String bu, String pl, String region, String value, Target t) {
        return role.equals(t.role()) && type.equals(t.type()) && Objects.equals(bu, t.bu()) && Objects.equals(pl, t.pl())
                && Objects.equals(region, t.region()) && ("DEAL".equals(type) ? Objects.equals(value, t.value()) : true);
    }

    @Transactional
    public Map<String, Object> approve(Caller c, long id, Long ifMatch, Map<String, Object> in) {
        View v = view(c);
        RequestRow r = decidable(v, id, ifMatch);
        String note = text(in, "note", "note", 400, false);
        // re-checked here: the person may have been disabled, or the bid closed, since the request was made
        PersonRow p = dao.person(r.login()).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is nobody here who signs in as " + r.login() + "."));
        if (!"ACTIVE".equals(p.status())) {
            throw new ApiException(ErrorCode.GRANT_STATE, p.name() + " is not active, so they cannot be given a role.");
        }
        if ("DEAL".equals(r.scopeType()) && (r.bidId() == null || !v.deals().containsKey(r.bidId()))) {
            throw new ApiException(ErrorCode.GRANT_STATE, "That deal is no longer open, so the role cannot start. Reject the request instead.");
        }
        long grantId = dao.insertGrant(r, c.login());
        boolean team = false;
        if ("DEAL".equals(r.scopeType()) && r.bidId() != null && !dao.onTeam(r.bidId(), r.userId())) {
            dao.addToTeam(r.bidId(), r.userId(), roleName(v, r.role()), c.login());
            team = true;
        }
        AdminSupport.stale(dao.decideRequest(r.id(), r.version(), "APPROVED", c.login(), note, grantId, team));
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("login", r.login());
        detail.put("role", r.role());
        detail.put("requestedBy", r.requestedBy());
        detail.put("request", r.id());
        audit.record(new AuditService.Entry(c.login(), "role.assigned", "GRANT", String.valueOf(grantId), r.bu(),
                r.scopeType(), r.scopeValue(), detail));
        outbox.publish("role.assigned", "GRANT", String.valueOf(grantId), Map.of("login", r.login(), "role", r.role(),
                "scopeType", r.scopeType(), "approvedBy", c.login()));
        return requestView(view(c), dao.request(id).orElseThrow());
    }

    @Transactional
    public Map<String, Object> reject(Caller c, long id, Long ifMatch, Map<String, Object> in) {
        View v = view(c);
        RequestRow r = decidable(v, id, ifMatch);
        String note = text(in, "note", "note", 400, true);
        AdminSupport.stale(dao.decideRequest(r.id(), r.version(), "REJECTED", c.login(), note, null, false));
        audit.record(new AuditService.Entry(c.login(), "role.request.rejected", "GRANT_REQUEST", String.valueOf(id), r.bu(),
                r.scopeType(), r.scopeValue(), Map.of("login", r.login(), "role", r.role(), "note", note)));
        return requestView(view(c), dao.request(id).orElseThrow());
    }

    @Transactional
    public Map<String, Object> withdraw(Caller c, long id, Long ifMatch) {
        View v = view(c);
        RequestRow r = dao.request(id).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no such request."));
        if (!r.requestedBy().equals(c.login())) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Only the person who asked can withdraw a request.");
        }
        if (!"PENDING".equals(r.status())) {
            throw new ApiException(ErrorCode.GRANT_STATE, "This request is already " + r.status().toLowerCase() + ".");
        }
        AdminSupport.expect(ifMatch, r.version());
        AdminSupport.stale(dao.decideRequest(r.id(), r.version(), "WITHDRAWN", c.login(), null, null, false));
        audit.record(new AuditService.Entry(c.login(), "role.request.withdrawn", "GRANT_REQUEST", String.valueOf(id), r.bu(),
                r.scopeType(), r.scopeValue(), Map.of("login", r.login(), "role", r.role())));
        return requestView(v, dao.request(id).orElseThrow());
    }

    /** Approve and reject: security's permission, the request still waiting, and four eyes (D1). */
    private RequestRow decidable(View v, long id, Long ifMatch) {
        RequestRow r = dao.request(id).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no such request."));
        support.requireEdit(v.c(), SCREEN_PEOPLE, v.grant(), List.of("approval"), "GRANT_REQUEST", String.valueOf(id));
        if (!holdsOn(v.c(), "IAM_REVIEW", new ScopedRecord(r.bu(), r.productLine(), r.region(), r.oppType(), null))) {
            throw new ApiException(ErrorCode.OUT_OF_SCOPE, "This request is outside the scope you review.");
        }
        if (!"PENDING".equals(r.status())) {
            throw new ApiException(ErrorCode.GRANT_STATE, "This request is already " + r.status().toLowerCase() + ".");
        }
        AdminSupport.expect(ifMatch, r.version());
        if (r.requestedBy().equals(v.c().login())) {
            throw refusedFourEyes(v.c(), r, "You asked for this role, so someone else approves it.");
        }
        if (r.login().equals(v.c().login())) {
            throw refusedFourEyes(v.c(), r, "This role is for you, so someone else approves it.");
        }
        return r;
    }

    private static ApiException refusedFourEyes(Caller c, RequestRow r, String why) {
        return new ApiException(ErrorCode.ADMIN_FOUR_EYES, why).audited(new AuditService.Entry(c.login(),
                "role.approve.refused", "GRANT_REQUEST", String.valueOf(r.id()), r.bu(), r.scopeType(), r.scopeValue(),
                Map.of("code", "ADMIN-FOUR-EYES", "requestedBy", r.requestedBy(), "login", r.login())));
    }

    // ------------------------------------------------------------------ remove a role

    @Transactional
    public Map<String, Object> revoke(Caller c, long grantId, Long ifMatch, Map<String, Object> in) {
        boolean people = c.roles().stream().anyMatch(r -> List.of("ADM", "SEC").contains(r));
        support.screenRoles(c, people ? SCREEN_PEOPLE : SCREEN_GROUPS);
        View v = view(c);
        GrantRow g = dao.grant(grantId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no such role."));
        Map<String, FieldAccess> fields = people ? v.grant() : support.fields(SCREEN_GROUPS, "group", v.roles(),
                new RecordRelation(g.productLine() != null && v.lines().contains(g.productLine()), false));
        support.requireEdit(c, people ? SCREEN_PEOPLE : SCREEN_GROUPS, fields,
                List.of(people ? "roleAndScope" : "membersByRole"), "GRANT", String.valueOf(grantId));
        if (!canRemove(c, g)) {
            throw new ApiException(holds(c, "IAM_MANAGE") || holds(c, "OWNER_GROUP_MANAGE") ? ErrorCode.OUT_OF_SCOPE : ErrorCode.NO_PERMISSION,
                    "You cannot remove this role.");
        }
        if (!g.active()) {
            throw new ApiException(ErrorCode.GRANT_STATE, "This role has already ended.");
        }
        AdminSupport.expect(ifMatch, g.version());
        if (g.login().equals(c.login())) {
            throw new ApiException(ErrorCode.ADMIN_FOUR_EYES, "Ask another administrator to remove a role of your own.");
        }
        String reason = text(in, "reason", "reason", 400, true);
        revokeNow(c, g, reason);
        if (!people) {
            return Map.of("revoked", grantId);
        }
        return personView(view(c), dao.person(g.login()).orElseThrow());
    }

    /** Ends a grant today and, for a deal role, takes the person off the deal team if the grant put them there. */
    private void revokeNow(Caller c, GrantRow g, String reason) {
        AdminSupport.stale(dao.revokeGrant(g.grantId(), g.version(), c.login(), reason));
        if ("DEAL".equals(g.scopeType()) && g.bidId() != null) {
            // Off the team once no deal role on this bid is left, if any of their approvals for it put them on the
            // team (only the first approval does, so looking at this grant's request alone would leave them there).
            boolean other = dao.grantsOf(g.userId()).stream()
                    .anyMatch(x -> x.active() && x.grantId() != g.grantId() && g.bidId().equals(x.bidId()));
            boolean added = dao.requestsOf(g.userId()).stream().anyMatch(x -> x.teamAdded() && g.bidId().equals(x.bidId()));
            if (added && !other) {
                dao.removeFromTeam(g.bidId(), g.userId());
            }
        }
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("login", g.login());
        detail.put("role", g.role());
        detail.put("reason", reason);
        audit.record(new AuditService.Entry(c.login(), "role.revoked", "GRANT", String.valueOf(g.grantId()), g.bu(),
                g.scopeType(), g.scopeValue(), detail));
        outbox.publish("role.revoked", "GRANT", String.valueOf(g.grantId()), Map.of("login", g.login(), "role", g.role(),
                "revokedBy", c.login()));
    }

    // ================================================================== the quarterly access review

    String currentPeriod() {
        LocalDate d = businessDate.today();
        return d.getYear() + "-Q" + ((d.getMonthValue() - 1) / 3 + 1);
    }

    static String previous(String period) {
        int y = Integer.parseInt(period.substring(0, 4));
        int q = period.charAt(6) - '0';
        return q == 1 ? (y - 1) + "-Q4" : y + "-Q" + (q - 1);
    }

    /** Due at the end of the quarter's first month (our call: a review that waits until the quarter ends is stale). */
    static LocalDate dueOf(String period) {
        int y = Integer.parseInt(period.substring(0, 4));
        int q = period.charAt(6) - '0';
        LocalDate first = LocalDate.of(y, (q - 1) * 3 + 1, 1);
        return first.plusMonths(1).minusDays(1);
    }

    public Map<String, Object> currentReview(Caller c) {
        View v = view(c);
        requireFull(v);
        String period = currentPeriod();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("period", period);
        out.put("dueDate", dueOf(period).toString());
        Optional<ReviewRow> r = dao.review(period);
        r.ifPresent(x -> out.put("review", reviewView(v, x)));
        dao.lastConfirmed(period).ifPresent(l -> {
            Map<String, Object> last = new LinkedHashMap<>();
            last.put("period", l.period());
            last.put("confirmedBy", who(l.confirmedBy(), v.names()));
            last.put("preparedBy", who(l.preparedBy(), v.names()));
            if (l.confirmNote() != null) {
                last.put("note", l.confirmNote());
            }
            out.put("last", last);
        });
        out.put("actions", r.isEmpty() && v.manage() ? List.of("start") : List.of());
        return out;
    }

    @Transactional
    public Map<String, Object> startReview(Caller c, Map<String, Object> in) {
        View v = view(c);
        requireManage(v);
        support.requireEdit(c, SCREEN_PEOPLE, v.rev(), List.of("keepOrRemove"), "ACCESS_REVIEW", "new");
        String period = text(in, "period", "period", 10, false);
        String current = currentPeriod();
        if (period != null && !period.equals(current)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Only this quarter's review (" + current + ") can be started.", "period");
        }
        if (dao.review(current).isPresent()) {
            throw new ApiException(ErrorCode.REVIEW_STATE, "This quarter's review has already started.");
        }
        long id = dao.startReview(current, dueOf(current), c.login());
        audit.record(new AuditService.Entry(c.login(), "access_review.started", "ACCESS_REVIEW", current, null, "GLOBAL", null,
                Map.of("period", current, "grants", dao.items(id).size())));
        return reviewView(view(c), dao.review(id).orElseThrow());
    }

    @Transactional
    public Map<String, Object> decideItem(Caller c, long reviewId, long itemId, Long ifMatch, Map<String, Object> in) {
        View v = view(c);
        requireFull(v);
        support.requireEdit(c, SCREEN_PEOPLE, v.rev(), List.of("keepOrRemove"), "ACCESS_REVIEW", String.valueOf(reviewId));
        ReviewRow r = dao.review(reviewId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no such review."));
        boolean mayDecide = ("OPEN".equals(r.status()) && v.manage()) || ("SUBMITTED".equals(r.status()) && v.review());
        if ("CONFIRMED".equals(r.status())) {
            throw new ApiException(ErrorCode.REVIEW_STATE, "This review is confirmed and can no longer change.");
        }
        if (!mayDecide) {
            throw new ApiException(ErrorCode.REVIEW_STATE, "OPEN".equals(r.status())
                    ? "The administrator is still preparing this review."
                    : "This review is with the security officer.");
        }
        AdminSupport.expect(ifMatch, r.version());
        ItemRow item = dao.items(reviewId).stream().filter(i -> i.id() == itemId).findFirst()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no such line in this review."));
        GrantRow g = dao.grant(item.grantId()).orElseThrow();
        if (g.login().equals(c.login())) {
            throw new ApiException(ErrorCode.ADMIN_FOUR_EYES, "This role is yours, so someone else decides whether you keep it.");
        }
        if (!g.active()) {
            throw new ApiException(ErrorCode.REVIEW_STATE, "This role has already ended, so there is nothing to decide.");
        }
        String decision = text(in, "decision", "keepOrRemove", 10, true).toUpperCase();
        if (!List.of("KEEP", "REMOVE").contains(decision)) {
            throw new ApiException(ErrorCode.VAL_UNKNOWN, "Keep or remove the role.", "decision");
        }
        String note = text(in, "note", "note", 400, "REMOVE".equals(decision));
        dao.decideItem(itemId, decision, c.login(), note);
        dao.touchReview(reviewId, c.login());
        audit.record(new AuditService.Entry(c.login(), "access_review.decided", "ACCESS_REVIEW", r.period(), g.bu(),
                g.scopeType(), g.scopeValue(), detail("grant", g.grantId(), "decision", decision, "note", note)));
        return reviewView(view(c), dao.review(reviewId).orElseThrow());
    }

    @Transactional
    public Map<String, Object> submitReview(Caller c, long reviewId, Long ifMatch) {
        View v = view(c);
        requireManage(v);
        support.requireEdit(c, SCREEN_PEOPLE, v.rev(), List.of("keepOrRemove"), "ACCESS_REVIEW", String.valueOf(reviewId));
        ReviewRow r = dao.review(reviewId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no such review."));
        if (!"OPEN".equals(r.status())) {
            throw new ApiException(ErrorCode.REVIEW_STATE, "This review has already gone to the security officer.");
        }
        AdminSupport.expect(ifMatch, r.version());
        long open = undecided(r, c.login());
        if (open > 0) {
            throw new ApiException(ErrorCode.REVIEW_INCOMPLETE, open == 1 ? "One role still needs keep or remove."
                    : open + " roles still need keep or remove.");
        }
        AdminSupport.stale(dao.setReview(r.id(), r.version(), "SUBMITTED", null, null, null, true, c.login()));
        audit.record(new AuditService.Entry(c.login(), "access_review.submitted", "ACCESS_REVIEW", r.period(), null, "GLOBAL",
                null, Map.of("period", r.period())));
        return reviewView(view(c), dao.review(reviewId).orElseThrow());
    }

    @Transactional
    public Map<String, Object> confirmReview(Caller c, long reviewId, Long ifMatch, Map<String, Object> in) {
        View v = view(c);
        ReviewRow r = reviewForSecurity(v, reviewId, ifMatch);
        if (r.preparedBy().equals(c.login())) {
            throw new ApiException(ErrorCode.ADMIN_FOUR_EYES, "You prepared this review, so someone else confirms it.")
                    .audited(new AuditService.Entry(c.login(), "access_review.confirm.refused", "ACCESS_REVIEW", r.period(),
                            null, "GLOBAL", null, Map.of("code", "ADMIN-FOUR-EYES")));
        }
        long open = undecided(r, null);
        if (open > 0) {
            throw new ApiException(ErrorCode.REVIEW_INCOMPLETE, open == 1 ? "One role still needs keep or remove."
                    : open + " roles still need keep or remove.");
        }
        String note = text(in, "note", "note", 1000, false);
        int removed = 0;
        for (ItemRow i : dao.items(r.id())) {
            GrantRow g = dao.grant(i.grantId()).orElseThrow();
            if (!g.active()) {
                continue;
            }
            if ("REMOVE".equals(i.decision())) {
                revokeNow(c, g, "Removed in the " + r.period() + " access review" + (i.note() == null ? "." : ": " + i.note()));
                removed++;
            } else {
                dao.markReviewed(g.grantId());
            }
        }
        AdminSupport.stale(dao.setReview(r.id(), r.version(), "CONFIRMED", c.login(), note, r.returnNote(), false, c.login()));
        audit.record(new AuditService.Entry(c.login(), "access_review.confirmed", "ACCESS_REVIEW", r.period(), null, "GLOBAL",
                null, detail("period", r.period(), "removed", removed, "note", note)));
        return reviewView(view(c), dao.review(reviewId).orElseThrow());
    }

    @Transactional
    public Map<String, Object> returnReview(Caller c, long reviewId, Long ifMatch, Map<String, Object> in) {
        View v = view(c);
        ReviewRow r = reviewForSecurity(v, reviewId, ifMatch);
        String note = text(in, "note", "note", 1000, true);
        AdminSupport.stale(dao.setReview(r.id(), r.version(), "OPEN", null, null, note, false, c.login()));
        audit.record(new AuditService.Entry(c.login(), "access_review.returned", "ACCESS_REVIEW", r.period(), null, "GLOBAL",
                null, Map.of("period", r.period(), "note", note)));
        return reviewView(view(c), dao.review(reviewId).orElseThrow());
    }

    private ReviewRow reviewForSecurity(View v, long reviewId, Long ifMatch) {
        support.requireEdit(v.c(), SCREEN_PEOPLE, v.rev(), List.of("confirmation"), "ACCESS_REVIEW", String.valueOf(reviewId));
        if (!v.review()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Only security confirms an access review.");
        }
        ReviewRow r = dao.review(reviewId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no such review."));
        if (!"SUBMITTED".equals(r.status())) {
            throw new ApiException(ErrorCode.REVIEW_STATE, "OPEN".equals(r.status())
                    ? "The administrator has not sent this review yet." : "This review is already confirmed.");
        }
        AdminSupport.expect(ifMatch, r.version());
        return r;
    }

    /** Lines still to decide. The preparer's own roles are left to security, so they do not hold up sending. */
    private long undecided(ReviewRow r, String skipOwnOf) {
        long n = 0;
        for (ItemRow i : dao.items(r.id())) {
            if (i.decision() != null) {
                continue;
            }
            GrantRow g = dao.grant(i.grantId()).orElseThrow();
            if (!g.active() || (skipOwnOf != null && g.login().equals(skipOwnOf))) {
                continue;
            }
            n++;
        }
        return n;
    }

    private Map<String, Object> reviewView(View v, ReviewRow r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.id());
        m.put("period", r.period());
        m.put("dueDate", r.dueDate().toString());
        m.put("status", r.status());
        m.put("preparedBy", who(r.preparedBy(), v.names()));
        if (r.confirmedBy() != null) {
            m.put("confirmedBy", who(r.confirmedBy(), v.names()));
            m.put("confirmedAt", r.confirmedAt() == null ? null : r.confirmedAt().toString());
        }
        if (r.confirmNote() != null) {
            m.put("confirmNote", r.confirmNote());
        }
        if (r.returnNote() != null && !"CONFIRMED".equals(r.status())) {
            m.put("returnNote", r.returnNote());
        }
        m.put("version", r.version());
        boolean decide = ("OPEN".equals(r.status()) && v.manage()) || ("SUBMITTED".equals(r.status()) && v.review());
        List<Map<String, Object>> items = new ArrayList<>();
        int kept = 0;
        int removed = 0;
        int open = 0;
        int ended = 0;
        for (ItemRow i : dao.items(r.id())) {
            GrantRow g = dao.grant(i.grantId()).orElseThrow();
            Map<String, Object> it = new LinkedHashMap<>();
            it.put("id", i.id());
            it.put("grantId", g.grantId());
            it.put("person", who(g.login(), v.names()));
            it.put("role", g.role());
            it.put("roleName", roleName(v, g.role()));
            it.put("scope", scope(v, g.scopeType(), g.scopeValue(), g.bu(), g.productLine(), g.region(), g.bidId()));
            boolean ended0 = !g.active() && !"CONFIRMED".equals(r.status());
            if (i.decision() != null) {
                it.put("decision", i.decision());
                it.put("decidedBy", who(i.decidedBy(), v.names()));
                if (i.note() != null) {
                    it.put("note", i.note());
                }
            }
            boolean own = g.login().equals(v.c().login());
            if (own) {
                it.put("own", true);
            }
            if (ended0) {
                it.put("ended", true);
                ended++;
            } else if ("KEEP".equals(i.decision())) {
                kept++;
            } else if ("REMOVE".equals(i.decision())) {
                removed++;
            } else {
                open++;
            }
            it.put("actions", decide && !own && !ended0 ? List.of("keep", "remove") : List.of());
            items.add(it);
        }
        m.put("items", items);
        Map<String, Object> counts = new LinkedHashMap<>();
        counts.put("total", items.size());
        counts.put("kept", kept);
        counts.put("removed", removed);
        counts.put("open", open);
        counts.put("ended", ended);
        m.put("counts", counts);
        List<String> actions = new ArrayList<>();
        if ("OPEN".equals(r.status()) && v.manage()) {
            actions.add("submit");
        }
        if ("SUBMITTED".equals(r.status()) && v.review()) {
            if (r.preparedBy().equals(v.c().login())) {
                m.put("heldBack", "OWN_REVIEW");
            } else {
                actions.add("confirm");
            }
            actions.add("return");
        }
        m.put("actions", actions);
        Map<String, String> access = new LinkedHashMap<>();
        v.rev().forEach((k, a) -> access.put(k, a.name().toLowerCase()));
        m.put("access", access);
        return m;
    }

    // ================================================================== helpers

    private static void requireManage(View v) {
        if (!v.manage()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Only an administrator does this.");
        }
    }

    private static void requireFull(View v) {
        if (!v.full()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Only administrators and security see the access review.");
        }
    }

    private static ApiException notFound(String login) {
        return new ApiException(ErrorCode.NOT_FOUND, "There is nobody here who signs in as " + login + ".");
    }

    private static Map<String, Object> detail(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            if (kv[i + 1] != null) {
                m.put(String.valueOf(kv[i]), kv[i + 1]);
            }
        }
        return m;
    }
}
