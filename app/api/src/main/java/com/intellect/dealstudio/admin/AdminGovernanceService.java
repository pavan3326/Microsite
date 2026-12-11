package com.intellect.dealstudio.admin;

import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

import static com.intellect.dealstudio.admin.AdminGovernanceDao.CHAIN;
import static com.intellect.dealstudio.admin.AdminGovernanceDao.GRANT;
import static com.intellect.dealstudio.admin.AdminGovernanceDao.LIST_VALUE;
import static com.intellect.dealstudio.admin.AdminGovernanceDao.OWNER_GROUP;
import static com.intellect.dealstudio.admin.AdminGovernanceDao.PRODUCT_LINE;
import static com.intellect.dealstudio.admin.AdminGovernanceDao.RELEASE;
import static com.intellect.dealstudio.admin.AdminGovernanceDao.SCALE;
import static com.intellect.dealstudio.admin.AdminGovernanceDao.SYSTEM;
import static com.intellect.dealstudio.admin.AdminGovernanceDao.TEMPLATE;
import static com.intellect.dealstudio.admin.AdminGovernanceDao.TERM;

/**
 * Admin, RBAC Governance & Audit Console service backing DS-ADM-01 through DS-ADM-11.
 * Enforces strict per-screen allowlist, per-screen data isolation, role checks, If-Match, and immutable audit logging.
 *
 * 9 Dec 2026: we moved the console from one JSON document ("admin-governance" in DS_WF_DOCUMENT) to its own tables
 * (V202, read and written by AdminGovernanceDao). One document meant every write queued behind one row lock and
 * nothing could be queried. Now each write locks only the record it changes. The answers, checks, error codes, audit
 * and outbox events are unchanged; the demo rows moved to the demo migration (V203).
 */
@Service
public class AdminGovernanceService {
    private static final String TYPE = "ADMIN_CONFIG";
    private static final Set<String> ADM_SCREENS = Set.of(
            "DS-ADM-01", "DS-ADM-02", "DS-ADM-03", "DS-ADM-04", "DS-ADM-05", "DS-ADM-06",
            "DS-ADM-07", "DS-ADM-08", "DS-ADM-09", "DS-ADM-10", "DS-ADM-11");

    private final AdminGovernanceDao dao;
    private final WorkflowStore store;
    private final WorkflowGate gate;
    private final JdbcClient jdbc;
    private final Clock clock;

    public AdminGovernanceService(AdminGovernanceDao dao, WorkflowStore store, WorkflowGate gate, JdbcClient jdbc, Clock clock) {
        this.dao = dao;
        this.store = store;
        this.gate = gate;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    public Map<String, Object> overview(Caller c, String screenId, String query) {
        String screen = (screenId == null || screenId.isBlank()) ? "DS-ADM-01" : screenId.trim();
        if (!ADM_SCREENS.contains(screen)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Screen ID must be an Admin console screen (DS-ADM-01..DS-ADM-11).", "screenId");
        }
        Set<String> roles = gate.require(c, screen);
        return map(
                "screenId", screen,
                "users", "DS-ADM-01".equals(screen) ? dao.list(GRANT) : List.of(),
                "ownerGroups", "DS-ADM-02".equals(screen) ? dao.list(OWNER_GROUP) : List.of(),
                "metadataLists", "DS-ADM-03".equals(screen) ? dao.list(LIST_VALUE) : List.of(),
                "approvalChains", "DS-ADM-04".equals(screen) ? dao.list(CHAIN) : List.of(),
                "terminology", "DS-ADM-05".equals(screen) ? dao.list(TERM) : List.of(),
                "templates", "DS-ADM-06".equals(screen) ? dao.list(TEMPLATE) : List.of(),
                "integrations", "DS-ADM-07".equals(screen) ? dao.list(SYSTEM) : List.of(),
                "releases", "DS-ADM-08".equals(screen) ? dao.list(RELEASE) : List.of(),
                "scales", "DS-ADM-09".equals(screen) ? dao.list(SCALE) : List.of(),
                "auditEntries", "DS-ADM-10".equals(screen) ? searchAudit(query) : List.of(),
                "productLines", "DS-ADM-11".equals(screen) ? dao.list(PRODUCT_LINE) : List.of(),
                "access", map(
                        "adm", roles.contains("ADM"),
                        "sec", roles.contains("SEC"),
                        "pla", roles.contains("PLA"),
                        "sop", roles.contains("SOP"),
                        "mkt", roles.contains("MKT"),
                        "plp", roles.contains("PLP"),
                        "com", roles.contains("COM")));
    }

    // DS-ADM-01: Grant scoped role & confirm quarterly access review
    @Transactional
    public Map<String, Object> grantRole(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-01");
        gate.role(c, "ADM");
        String login = req(body, "login", "Enter the user login.");
        String displayName = req(body, "displayName", "Enter the user display name.");
        String roleCode = req(body, "roleCode", "Enter the role code.");
        String scope = textOr(body.get("scope"), "WEALTH / UK");
        return created(c, GRANT, map("login", login, "displayName", displayName, "roleCode", roleCode, "scope", scope,
                        "status", "active", "grantedBy", c.displayName(), "grantedAt", clock.instant()),
                "admin.role_grant.created", Map.of("login", login, "roleCode", roleCode, "scope", scope));
    }

    @Transactional
    public Map<String, Object> confirmAccessReview(Caller c, String grantId, String ifMatch) {
        gate.require(c, "DS-ADM-01");
        gate.role(c, "SEC");
        Map<String, Object> item = locked(GRANT, grantId, ifMatch, "Role grant not found.");
        return changed(c, GRANT, grantId, item, map("lastReviewedBy", c.displayName(), "lastReviewedAt", clock.instant()),
                "admin.access_review.confirmed", Map.of());
    }

    // DS-ADM-02: Owner groups per product line
    @Transactional
    public Map<String, Object> saveOwnerGroup(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-02");
        requireAny(c, Set.of("ADM", "PLA"), "Only Platform Admins or Product Line Admins can assign owner groups.");
        String productLine = req(body, "productLine", "Enter product line name.");
        return created(c, OWNER_GROUP, map("productLine", productLine,
                        "pla", req(body, "pla", "Assign a Product Line Admin."),
                        "ced", textOr(body.get("ced"), "Elena Novak"),
                        "plp", textOr(body.get("plp"), "Daniel Mensah"),
                        "cmo", textOr(body.get("cmo"), "Sofia Costa"),
                        "sbo", textOr(body.get("sbo"), "Sandbox Owner")),
                "admin.owner_group.saved", Map.of("productLine", productLine));
    }

    // DS-ADM-03: Metadata & LOV maintenance
    @Transactional
    public Map<String, Object> addMetadataValue(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-03");
        requireAny(c, Set.of("ADM", "SOP"), "Only Platform Admins or Sales Ops can edit metadata lists.");
        String listCode = req(body, "listCode", "Enter list code.");
        String value = req(body, "value", "Enter list value.");
        return created(c, LIST_VALUE, map("listCode", listCode, "scope", textOr(body.get("scope"), "Global"),
                        "value", value, "status", "active", "updatedBy", c.displayName()),
                "admin.metadata.added", Map.of("listCode", listCode, "value", value));
    }

    // DS-ADM-04: Workflow & approval chains
    @Transactional
    public Map<String, Object> addApprovalChain(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-04");
        gate.role(c, "ADM");
        String name = req(body, "name", "Enter chain name.");
        String triggerRule = req(body, "triggerRule", "Enter trigger rule.");
        String steps = req(body, "steps", "Enter approval steps.");
        return created(c, CHAIN, map("name", name, "triggerRule", triggerRule, "steps", steps,
                        "sodChecked", true, "updatedBy", c.displayName()),
                "admin.approval_chain.added", Map.of("name", name));
    }

    // DS-ADM-05: Languages & terminology
    @Transactional
    public Map<String, Object> addTerminology(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-05");
        gate.role(c, "ADM");
        String key = req(body, "key", "Enter term key.");
        String term = req(body, "term", "Enter approved term.");
        return created(c, TERM, map("language", textOr(body.get("language"), "en-GB"), "key", key, "term", term,
                        "productLine", textOr(body.get("productLine"), "iGCB / Wealth")),
                "admin.terminology.added", Map.of("key", key));
    }

    // DS-ADM-06: Notification & communication templates
    @Transactional
    public Map<String, Object> addTemplate(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-06");
        gate.role(c, "MKT");
        String name = req(body, "name", "Enter template name.");
        String subject = req(body, "subject", "Enter email subject.");
        String bodyText = req(body, "body", "Enter template body.");
        return created(c, TEMPLATE, map("name", name, "channel", textOr(body.get("channel"), "Email"),
                        "subject", subject, "body", bodyText, "updatedBy", c.displayName()),
                "admin.template.added", Map.of("name", name));
    }

    // DS-ADM-07: Integration hub
    @Transactional
    public Map<String, Object> addIntegration(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-07");
        gate.role(c, "ADM");
        String system = req(body, "system", "Enter external system name.");
        return created(c, SYSTEM, map("system", system, "direction", textOr(body.get("direction"), "Bi-directional"),
                        "status", "healthy", "lastSyncAt", clock.instant(), "errorCount", 0),
                "admin.integration.added", Map.of("system", system));
    }

    // DS-ADM-08: Configuration release (bundle, approve, promote, rollback)
    @Transactional
    public Map<String, Object> createRelease(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-08");
        gate.role(c, "ADM");
        String tag = req(body, "tag", "Enter release tag.");
        String summary = req(body, "summary", "Enter release summary.");
        return created(c, RELEASE, map("tag", tag, "summary", summary,
                        "impactedAreas", textOr(body.get("impactedAreas"), "RBAC & Workflows"),
                        "status", "draft", "createdBy", c.displayName()),
                "admin.release.created", Map.of("tag", tag));
    }

    @Transactional
    public Map<String, Object> releaseAction(Caller c, String releaseId, String action, String ifMatch) {
        gate.require(c, "DS-ADM-08");
        Map<String, Object> item = locked(RELEASE, releaseId, ifMatch, "Configuration release not found.");
        Map<String, Object> change;
        switch (action) {
            case "approve" -> {
                requireAny(c, Set.of("SEC", "PLP"), "Only Security or Product Line Approvers can approve a configuration release.");
                if (!"draft".equals(item.get("status"))) throw new ApiException(ErrorCode.LINE_STATE, "Only draft releases can be approved.");
                change = map("status", "approved", "approvedBy", c.displayName());
            }
            case "promote" -> {
                gate.role(c, "ADM");
                if (!"approved".equals(item.get("status"))) throw new ApiException(ErrorCode.LINE_STATE, "Release must be approved before promotion.");
                change = map("status", "promoted", "promotedBy", c.displayName());
            }
            case "rollback" -> {
                gate.role(c, "ADM");
                if (!"promoted".equals(item.get("status"))) throw new ApiException(ErrorCode.LINE_STATE, "Only promoted releases can be rolled back.");
                change = map("status", "rolled_back", "rolledBackBy", c.displayName());
            }
            default -> throw new ApiException(ErrorCode.VAL_RANGE, "Unsupported release action.", "action");
        }
        return changed(c, RELEASE, releaseId, item, change, "admin.release." + action, Map.of("status", change.get("status")));
    }

    // DS-ADM-09: Bank response-scale library
    @Transactional
    public Map<String, Object> addScale(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-09");
        gate.role(c, "SOP");
        String bankName = req(body, "bankName", "Enter bank name.");
        String codes = req(body, "codes", "Enter scale codes.");
        String commercialRule = req(body, "commercialRule", "Enter commercial money rule.");
        return created(c, SCALE, map("bankName", bankName, "codes", codes, "commercialRule", commercialRule,
                        "moneyConfirmed", false),
                "admin.scale.added", Map.of("bankName", bankName));
    }

    @Transactional
    public Map<String, Object> confirmScaleMoney(Caller c, String scaleId, String ifMatch) {
        gate.require(c, "DS-ADM-09");
        gate.role(c, "COM");
        Map<String, Object> item = locked(SCALE, scaleId, ifMatch, "Response scale not found.");
        return changed(c, SCALE, scaleId, item, map("moneyConfirmed", true, "confirmedBy", c.displayName()),
                "admin.scale.money_confirmed", Map.of());
    }

    // DS-ADM-11: Product line registry
    @Transactional
    public Map<String, Object> registerProductLine(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-11");
        requireAny(c, Set.of("ADM", "PLA"), "Only Platform Admins or Product Line Admins can register product lines.");
        String code = req(body, "code", "Enter product line code.");
        String name = req(body, "name", "Enter product line name.");
        return created(c, PRODUCT_LINE, map("code", code, "name", name,
                        "regions", textOr(body.get("regions"), "UK, ME"),
                        "opportunityTypes", textOr(body.get("opportunityTypes"), "New Logo, Existing Account"),
                        "status", "active"),
                "admin.product_line.registered", Map.of("code", code));
    }

    // DS-ADM-10: Live immutable audit trail query
    private List<Map<String, Object>> searchAudit(String query) {
        String q = (query == null || query.isBlank()) ? "" : "%" + query.trim().toLowerCase(Locale.ROOT) + "%";
        String sql = q.isEmpty()
                ? "SELECT AUDIT_ID, OCCURRED_AT, ACTOR_LOGIN, ACTOR_KIND, ACTION, ENTITY_TYPE, ENTITY_ID, DETAIL_JSON FROM DS_AUD_EVENT ORDER BY AUDIT_ID DESC FETCH FIRST 100 ROWS ONLY"
                : "SELECT AUDIT_ID, OCCURRED_AT, ACTOR_LOGIN, ACTOR_KIND, ACTION, ENTITY_TYPE, ENTITY_ID, DETAIL_JSON FROM DS_AUD_EVENT WHERE LOWER(ACTOR_LOGIN) LIKE :q OR LOWER(ACTION) LIKE :q OR LOWER(ENTITY_TYPE) LIKE :q OR LOWER(ENTITY_ID) LIKE :q OR LOWER(DETAIL_JSON) LIKE :q ORDER BY AUDIT_ID DESC FETCH FIRST 100 ROWS ONLY"; // 10-Dec-2026 write sweep: the details are searched too
        var spec = jdbc.sql(sql);
        if (!q.isEmpty()) spec = spec.param("q", q);
        return spec.query((rs, rowNum) -> map(
                "id", rs.getLong("AUDIT_ID"),
                "occurredAt", String.valueOf(rs.getTimestamp("OCCURRED_AT")),
                "actorLogin", rs.getString("ACTOR_LOGIN"),
                "actorKind", rs.getString("ACTOR_KIND"),
                "action", rs.getString("ACTION"),
                "entityType", rs.getString("ENTITY_TYPE"),
                "entityId", rs.getString("ENTITY_ID"),
                "detailJson", rs.getString("DETAIL_JSON") == null ? "{}" : rs.getString("DETAIL_JSON")
        )).list();
    }

    /** Adds a record at the top of its list, records the change, and answers the record as stored. */
    private Map<String, Object> created(Caller c, AdminGovernanceDao.Table t, Map<String, Object> values, String action,
                                        Map<String, ?> detail) {
        String ref = dao.insert(t, values, Map.of(), c.login());
        store.changed(c, action, TYPE, ref, detail);
        return dao.find(t, ref).orElseThrow();
    }

    /** Reads and locks one record, then checks the caller's If-Match against its version. */
    private Map<String, Object> locked(AdminGovernanceDao.Table t, String ref, String ifMatch, String notFound) {
        Map<String, Object> item = dao.lock(t, ref).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, notFound));
        gate.version(ifMatch, item);
        return item;
    }

    /** Applies a change to a locked record, moves its version on, records the change, and answers the record. */
    private Map<String, Object> changed(Caller c, AdminGovernanceDao.Table t, String ref, Map<String, Object> item,
                                        Map<String, Object> change, String action, Map<String, ?> detail) {
        if (dao.update(t, ref, num(item.get("version"), 1), change, c.login(), clock.instant()) != 1)
            throw new ApiException(ErrorCode.VERSION_STALE, "Refresh this record before saving.", "version");
        store.changed(c, action, TYPE, ref, detail);
        return dao.find(t, ref).orElseThrow();
    }

    private static void requireAny(Caller c, Set<String> allowed, String msg) {
        if (c.roles().stream().noneMatch(allowed::contains)) throw new ApiException(ErrorCode.NO_PERMISSION, msg);
    }
    private static String req(Map<String, Object> b, String f, String msg) {
        String s = text(b.get(f)).trim();
        if (s.isEmpty()) throw new ApiException(ErrorCode.VAL_REQ, msg, f);
        return s;
    }
    private static String text(Object o) { return o instanceof String s ? s : ""; }
    private static String textOr(Object o, String fb) { String s = text(o).trim(); return s.isEmpty() ? fb : s; }
    private static int num(Object o, int fb) { return o instanceof Number n ? n.intValue() : fb; }
    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put(String.valueOf(kv[i]), kv[i + 1]);
        return m;
    }
}
