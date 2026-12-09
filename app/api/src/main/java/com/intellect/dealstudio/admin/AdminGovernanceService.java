package com.intellect.dealstudio.admin;

import java.time.Clock;
import java.util.ArrayList;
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

/**
 * Admin, RBAC Governance & Audit Console service backing DS-ADM-01 through DS-ADM-11.
 * Enforces strict per-screen allowlist, per-screen data isolation, role checks, If-Match, and immutable audit logging.
 */
@Service
public class AdminGovernanceService {
    private static final String DOC = "admin-governance";
    private static final Set<String> ADM_SCREENS = Set.of(
            "DS-ADM-01", "DS-ADM-02", "DS-ADM-03", "DS-ADM-04", "DS-ADM-05", "DS-ADM-06",
            "DS-ADM-07", "DS-ADM-08", "DS-ADM-09", "DS-ADM-10", "DS-ADM-11");

    private final WorkflowStore store;
    private final WorkflowGate gate;
    private final JdbcClient jdbc;
    private final Clock clock;

    public AdminGovernanceService(WorkflowStore store, WorkflowGate gate, JdbcClient jdbc, Clock clock) {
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
        Map<String, Object> root = db();
        return map(
                "screenId", screen,
                "users", "DS-ADM-01".equals(screen) ? records(root.get("users")) : List.of(),
                "ownerGroups", "DS-ADM-02".equals(screen) ? records(root.get("ownerGroups")) : List.of(),
                "metadataLists", "DS-ADM-03".equals(screen) ? records(root.get("metadataLists")) : List.of(),
                "approvalChains", "DS-ADM-04".equals(screen) ? records(root.get("approvalChains")) : List.of(),
                "terminology", "DS-ADM-05".equals(screen) ? records(root.get("terminology")) : List.of(),
                "templates", "DS-ADM-06".equals(screen) ? records(root.get("templates")) : List.of(),
                "integrations", "DS-ADM-07".equals(screen) ? records(root.get("integrations")) : List.of(),
                "releases", "DS-ADM-08".equals(screen) ? records(root.get("releases")) : List.of(),
                "scales", "DS-ADM-09".equals(screen) ? records(root.get("scales")) : List.of(),
                "auditEntries", "DS-ADM-10".equals(screen) ? searchAudit(query) : List.of(),
                "productLines", "DS-ADM-11".equals(screen) ? records(root.get("productLines")) : List.of(),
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
        Map<String, Object> root = db();
        List<Map<String, Object>> users = records(root.get("users"));
        Map<String, Object> item = map("id", "GRT-" + (users.size() + 1), "version", 1,
                "login", login, "displayName", displayName, "roleCode", roleCode, "scope", scope,
                "status", "active", "grantedBy", c.displayName(), "grantedAt", now());
        users.add(0, item);
        root.put("users", users);
        save(c, root, "admin.role_grant.created", String.valueOf(item.get("id")), Map.of("login", login, "roleCode", roleCode, "scope", scope));
        return item;
    }

    @Transactional
    public Map<String, Object> confirmAccessReview(Caller c, String grantId, String ifMatch) {
        gate.require(c, "DS-ADM-01");
        gate.role(c, "SEC");
        Map<String, Object> root = db();
        List<Map<String, Object>> users = records(root.get("users"));
        Map<String, Object> item = find(users, grantId, "Role grant not found.");
        gate.version(ifMatch, item);
        item.put("lastReviewedBy", c.displayName());
        item.put("lastReviewedAt", now());
        item.put("version", num(item.get("version"), 1) + 1);
        root.put("users", users);
        save(c, root, "admin.access_review.confirmed", grantId, Map.of());
        return item;
    }

    // DS-ADM-02: Owner groups per product line
    @Transactional
    public Map<String, Object> saveOwnerGroup(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-02");
        requireAny(c, Set.of("ADM", "PLA"), "Only Platform Admins or Product Line Admins can assign owner groups.");
        String productLine = req(body, "productLine", "Enter product line name.");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("ownerGroups"));
        Map<String, Object> item = map("id", "OWN-" + (list.size() + 1), "version", 1,
                "productLine", productLine,
                "pla", req(body, "pla", "Assign a Product Line Admin."),
                "ced", textOr(body.get("ced"), "Elena Novak"),
                "plp", textOr(body.get("plp"), "Daniel Mensah"),
                "cmo", textOr(body.get("cmo"), "Sofia Costa"),
                "sbo", textOr(body.get("sbo"), "Sandbox Owner"));
        list.add(0, item);
        root.put("ownerGroups", list);
        save(c, root, "admin.owner_group.saved", String.valueOf(item.get("id")), Map.of("productLine", productLine));
        return item;
    }

    // DS-ADM-03: Metadata & LOV maintenance
    @Transactional
    public Map<String, Object> addMetadataValue(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-03");
        requireAny(c, Set.of("ADM", "SOP"), "Only Platform Admins or Sales Ops can edit metadata lists.");
        String listCode = req(body, "listCode", "Enter list code.");
        String value = req(body, "value", "Enter list value.");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("metadataLists"));
        Map<String, Object> item = map("id", "LOV-" + (list.size() + 1), "version", 1,
                "listCode", listCode, "scope", textOr(body.get("scope"), "Global"),
                "value", value, "status", "active", "updatedBy", c.displayName());
        list.add(0, item);
        root.put("metadataLists", list);
        save(c, root, "admin.metadata.added", String.valueOf(item.get("id")), Map.of("listCode", listCode, "value", value));
        return item;
    }

    // DS-ADM-04: Workflow & approval chains
    @Transactional
    public Map<String, Object> addApprovalChain(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-04");
        gate.role(c, "ADM");
        String name = req(body, "name", "Enter chain name.");
        String triggerRule = req(body, "triggerRule", "Enter trigger rule.");
        String steps = req(body, "steps", "Enter approval steps.");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("approvalChains"));
        Map<String, Object> item = map("id", "CHN-" + (list.size() + 1), "version", 1,
                "name", name, "triggerRule", triggerRule, "steps", steps,
                "sodChecked", true, "updatedBy", c.displayName());
        list.add(0, item);
        root.put("approvalChains", list);
        save(c, root, "admin.approval_chain.added", String.valueOf(item.get("id")), Map.of("name", name));
        return item;
    }

    // DS-ADM-05: Languages & terminology
    @Transactional
    public Map<String, Object> addTerminology(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-05");
        gate.role(c, "ADM");
        String key = req(body, "key", "Enter term key.");
        String term = req(body, "term", "Enter approved term.");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("terminology"));
        Map<String, Object> item = map("id", "TRM-" + (list.size() + 1), "version", 1,
                "language", textOr(body.get("language"), "en-GB"), "key", key, "term", term,
                "productLine", textOr(body.get("productLine"), "iGCB / Wealth"));
        list.add(0, item);
        root.put("terminology", list);
        save(c, root, "admin.terminology.added", String.valueOf(item.get("id")), Map.of("key", key));
        return item;
    }

    // DS-ADM-06: Notification & communication templates
    @Transactional
    public Map<String, Object> addTemplate(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-06");
        gate.role(c, "MKT");
        String name = req(body, "name", "Enter template name.");
        String subject = req(body, "subject", "Enter email subject.");
        String bodyText = req(body, "body", "Enter template body.");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("templates"));
        Map<String, Object> item = map("id", "NTF-" + (list.size() + 1), "version", 1,
                "name", name, "channel", textOr(body.get("channel"), "Email"),
                "subject", subject, "body", bodyText, "updatedBy", c.displayName());
        list.add(0, item);
        root.put("templates", list);
        save(c, root, "admin.template.added", String.valueOf(item.get("id")), Map.of("name", name));
        return item;
    }

    // DS-ADM-07: Integration hub
    @Transactional
    public Map<String, Object> addIntegration(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-07");
        gate.role(c, "ADM");
        String system = req(body, "system", "Enter external system name.");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("integrations"));
        Map<String, Object> item = map("id", "INT-" + (list.size() + 1), "version", 1,
                "system", system, "direction", textOr(body.get("direction"), "Bi-directional"),
                "status", "healthy", "lastSyncAt", now(), "errorCount", 0);
        list.add(0, item);
        root.put("integrations", list);
        save(c, root, "admin.integration.added", String.valueOf(item.get("id")), Map.of("system", system));
        return item;
    }

    // DS-ADM-08: Configuration release (bundle, approve, promote, rollback)
    @Transactional
    public Map<String, Object> createRelease(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-08");
        gate.role(c, "ADM");
        String tag = req(body, "tag", "Enter release tag.");
        String summary = req(body, "summary", "Enter release summary.");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("releases"));
        Map<String, Object> item = map("id", "REL-" + (list.size() + 1), "version", 1,
                "tag", tag, "summary", summary,
                "impactedAreas", textOr(body.get("impactedAreas"), "RBAC & Workflows"),
                "status", "draft", "createdBy", c.displayName());
        list.add(0, item);
        root.put("releases", list);
        save(c, root, "admin.release.created", String.valueOf(item.get("id")), Map.of("tag", tag));
        return item;
    }

    @Transactional
    public Map<String, Object> releaseAction(Caller c, String releaseId, String action, String ifMatch) {
        gate.require(c, "DS-ADM-08");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("releases"));
        Map<String, Object> item = find(list, releaseId, "Configuration release not found.");
        gate.version(ifMatch, item);
        switch (action) {
            case "approve" -> {
                requireAny(c, Set.of("SEC", "PLP"), "Only Security or Product Line Approvers can approve a configuration release.");
                if (!"draft".equals(item.get("status"))) throw new ApiException(ErrorCode.LINE_STATE, "Only draft releases can be approved.");
                item.put("status", "approved");
                item.put("approvedBy", c.displayName());
            }
            case "promote" -> {
                gate.role(c, "ADM");
                if (!"approved".equals(item.get("status"))) throw new ApiException(ErrorCode.LINE_STATE, "Release must be approved before promotion.");
                item.put("status", "promoted");
                item.put("promotedBy", c.displayName());
            }
            case "rollback" -> {
                gate.role(c, "ADM");
                if (!"promoted".equals(item.get("status"))) throw new ApiException(ErrorCode.LINE_STATE, "Only promoted releases can be rolled back.");
                item.put("status", "rolled_back");
                item.put("rolledBackBy", c.displayName());
            }
            default -> throw new ApiException(ErrorCode.VAL_RANGE, "Unsupported release action.", "action");
        }
        item.put("version", num(item.get("version"), 1) + 1);
        root.put("releases", list);
        save(c, root, "admin.release." + action, releaseId, Map.of("status", item.get("status")));
        return item;
    }

    // DS-ADM-09: Bank response-scale library
    @Transactional
    public Map<String, Object> addScale(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-09");
        gate.role(c, "SOP");
        String bankName = req(body, "bankName", "Enter bank name.");
        String codes = req(body, "codes", "Enter scale codes.");
        String commercialRule = req(body, "commercialRule", "Enter commercial money rule.");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("scales"));
        Map<String, Object> item = map("id", "SCL-" + (list.size() + 1), "version", 1,
                "bankName", bankName, "codes", codes, "commercialRule", commercialRule,
                "moneyConfirmed", false);
        list.add(0, item);
        root.put("scales", list);
        save(c, root, "admin.scale.added", String.valueOf(item.get("id")), Map.of("bankName", bankName));
        return item;
    }

    @Transactional
    public Map<String, Object> confirmScaleMoney(Caller c, String scaleId, String ifMatch) {
        gate.require(c, "DS-ADM-09");
        gate.role(c, "COM");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("scales"));
        Map<String, Object> item = find(list, scaleId, "Response scale not found.");
        gate.version(ifMatch, item);
        item.put("moneyConfirmed", true);
        item.put("confirmedBy", c.displayName());
        item.put("version", num(item.get("version"), 1) + 1);
        root.put("scales", list);
        save(c, root, "admin.scale.money_confirmed", scaleId, Map.of());
        return item;
    }

    // DS-ADM-11: Product line registry
    @Transactional
    public Map<String, Object> registerProductLine(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ADM-11");
        requireAny(c, Set.of("ADM", "PLA"), "Only Platform Admins or Product Line Admins can register product lines.");
        String code = req(body, "code", "Enter product line code.");
        String name = req(body, "name", "Enter product line name.");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("productLines"));
        Map<String, Object> item = map("id", "PL-" + (list.size() + 1), "version", 1,
                "code", code, "name", name,
                "regions", textOr(body.get("regions"), "UK, ME"),
                "opportunityTypes", textOr(body.get("opportunityTypes"), "New Logo, Existing Account"),
                "status", "active");
        list.add(0, item);
        root.put("productLines", list);
        save(c, root, "admin.product_line.registered", String.valueOf(item.get("id")), Map.of("code", code));
        return item;
    }

    // DS-ADM-10: Live immutable audit trail query
    private List<Map<String, Object>> searchAudit(String query) {
        String q = (query == null || query.isBlank()) ? "" : "%" + query.trim().toLowerCase(Locale.ROOT) + "%";
        String sql = q.isEmpty()
                ? "SELECT AUDIT_ID, OCCURRED_AT, ACTOR_LOGIN, ACTOR_KIND, ACTION, ENTITY_TYPE, ENTITY_ID, DETAIL_JSON FROM DS_AUD_EVENT ORDER BY AUDIT_ID DESC FETCH FIRST 100 ROWS ONLY"
                : "SELECT AUDIT_ID, OCCURRED_AT, ACTOR_LOGIN, ACTOR_KIND, ACTION, ENTITY_TYPE, ENTITY_ID, DETAIL_JSON FROM DS_AUD_EVENT WHERE LOWER(ACTOR_LOGIN) LIKE :q OR LOWER(ACTION) LIKE :q OR LOWER(ENTITY_TYPE) LIKE :q OR LOWER(ENTITY_ID) LIKE :q ORDER BY AUDIT_ID DESC FETCH FIRST 100 ROWS ONLY";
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

    private Map<String, Object> db() {
        return store.read(DOC, () -> map(
                "users", List.of(
                        map("id", "GRT-1", "version", 1, "login", "sam.okafor", "displayName", "Sam Okafor", "roleCode", "SEL", "scope", "WEALTH / UK", "status", "active", "lastReviewedBy", "Security Gov", "lastReviewedAt", "2027-01-05T10:00:00Z"),
                        map("id", "GRT-2", "version", 1, "login", "asha.rao", "displayName", "Asha Rao", "roleCode", "FNL", "scope", "WEALTH / UK", "status", "active"),
                        map("id", "GRT-3", "version", 1, "login", "sofia.costa", "displayName", "Sofia Costa", "roleCode", "COM", "scope", "WEALTH / UK", "status", "active")),
                "ownerGroups", List.of(
                        map("id", "OWN-1", "version", 1, "productLine", "iGCB / Wealth", "pla", "Platform Admin", "ced", "Elena Novak", "plp", "Daniel Mensah", "cmo", "Sofia Costa", "sbo", "Vikram Desai")),
                "metadataLists", List.of(
                        map("id", "LOV-1", "version", 1, "listCode", "PURSUIT_STAGE", "scope", "Global", "value", "P3 — Proposal & Commercial", "status", "active", "updatedBy", "Sales Ops"),
                        map("id", "LOV-2", "version", 1, "listCode", "OUTCOME_REASON", "scope", "UK", "value", "Regulatory Residency Fit", "status", "active", "updatedBy", "Sales Ops")),
                "approvalChains", List.of(
                        map("id", "CHN-1", "version", 1, "name", "Standard Commercial Discount", "triggerRule", "Discount > 5% and <= 12%", "steps", "COM -> BUH", "sodChecked", true, "updatedBy", "Platform Admin"),
                        map("id", "CHN-2", "version", 1, "name", "Executive Discount & Margin Floor", "triggerRule", "Discount > 12% or Margin < 28%", "steps", "COM -> BUH -> FAP", "sodChecked", true, "updatedBy", "Platform Admin")),
                "terminology", List.of(
                        map("id", "TRM-1", "version", 1, "language", "en-GB", "key", "microsite", "term", "Deal Room", "productLine", "iGCB / Wealth"),
                        map("id", "TRM-2", "version", 1, "language", "en-GB", "key", "internal_team", "term", "Intellect Pursuit Team", "productLine", "Global")),
                "templates", List.of(
                        map("id", "NTF-1", "version", 1, "name", "Buyer Deal Room Invite", "channel", "Email", "subject", "Your Intellect Deal Room for {{bankName}} is ready", "body", "Hello {{buyerName}}, explore your tailored journeys, features, and hosting model.", "updatedBy", "Marketing Ops")),
                "integrations", List.of(
                        map("id", "INT-1", "version", 1, "system", "Salesforce CRM", "direction", "Bi-directional", "status", "healthy", "lastSyncAt", "2027-01-11T08:45:00Z", "errorCount", 0),
                        map("id", "INT-2", "version", 1, "system", "Corporate OIDC / Okta", "direction", "Inbound", "status", "healthy", "lastSyncAt", "2027-01-11T08:55:00Z", "errorCount", 0)),
                "releases", List.of(
                        map("id", "REL-1", "version", 1, "tag", "CFG-2027.01", "summary", "Initial UK Wealth discount guardrails and 8-part bid kit policy", "impactedAreas", "Commercial & Bid Workbench", "status", "promoted", "approvedBy", "Security Gov", "promotedBy", "Platform Admin")),
                "scales", List.of(
                        map("id", "SCL-1", "version", 1, "bankName", "Ashcombe & Hale UK", "codes", "S=Standard, C=Configure, E=Extend, R=Roadmap, N=Not Supported", "commercialRule", "E & R require priced day estimate and Product sign-off", "moneyConfirmed", true, "confirmedBy", "Sofia Costa")),
                "productLines", List.of(
                        map("id", "PL-1", "version", 1, "code", "EMACH_WEALTH", "name", "iGCB / Wealth", "regions", "UK, ME, APAC", "opportunityTypes", "New Logo, Existing Account", "status", "active"),
                        map("id", "PL-2", "version", 1, "code", "IGTB_LIQUIDITY", "name", "iGTB / Corporate Liquidity", "regions", "UK, EU, US", "opportunityTypes", "New Logo, Expansion", "status", "active"))));
    }

    private void save(Caller c, Map<String, Object> root, String action, String id, Map<String, ?> detail) {
        store.save(DOC, root);
        store.changed(c, action, "ADMIN_CONFIG", id, detail);
    }
    private String now() { return clock.instant().toString(); }
    private static void requireAny(Caller c, Set<String> allowed, String msg) {
        if (c.roles().stream().noneMatch(allowed::contains)) throw new ApiException(ErrorCode.NO_PERMISSION, msg);
    }
    private static String req(Map<String, Object> b, String f, String msg) {
        String s = text(b.get(f)).trim();
        if (s.isEmpty()) throw new ApiException(ErrorCode.VAL_REQ, msg, f);
        return s;
    }
    private static Map<String, Object> find(List<Map<String, Object>> list, String id, String msg) {
        return list.stream().filter(x -> id.equals(x.get("id"))).findFirst().orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, msg));
    }
    private static String text(Object o) { return o instanceof String s ? s : ""; }
    private static String textOr(Object o, String fb) { String s = text(o).trim(); return s.isEmpty() ? fb : s; }
    private static int num(Object o, int fb) { return o instanceof Number n ? n.intValue() : fb; }
    @SuppressWarnings("unchecked") private static List<Map<String, Object>> records(Object o) {
        if (!(o instanceof List<?> l)) return new ArrayList<>();
        return l.stream().filter(Map.class::isInstance).map(m -> new LinkedHashMap<>((Map<String, Object>) m)).collect(java.util.stream.Collectors.toCollection(ArrayList::new));
    }
    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put(String.valueOf(kv[i]), kv[i + 1]);
        return m;
    }
}
