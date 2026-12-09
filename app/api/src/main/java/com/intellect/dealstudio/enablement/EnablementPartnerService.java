package com.intellect.dealstudio.enablement;

import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

/**
 * Sandbox Mapping (DS-SBX-01), Developer Kit (DS-SBX-04), Enablement Hub (DS-ENB-01),
 * Practice Rooms (DS-ENB-02), and Partner Portal (DS-PTR-01).
 */
@Service
public class EnablementPartnerService {
    private static final String DOC = "studio-enablement-partner";
    private final WorkflowStore store;
    private final WorkflowGate gate;
    private final Clock clock;

    public EnablementPartnerService(WorkflowStore store, WorkflowGate gate, Clock clock) {
        this.store = store;
        this.gate = gate;
        this.clock = clock;
    }

    // --------------------------------------------------------------------- DS-SBX-01 Sandbox mapping
    public Map<String, Object> getSandboxMappings(Caller c) {
        Set<String> roles = gate.require(c, "DS-SBX-01");
        return map("items", records(db().get("sandboxMappings")), "access", map("edit", roles.contains("SBO")));
    }

    @Transactional
    public Map<String, Object> updateSandboxMapping(Caller c, String id, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-SBX-01");
        gate.role(c, "SBO");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("sandboxMappings"));
        Map<String, Object> item = find(list, id, "Sandbox mapping not found.");
        gate.version(ifMatch, item);
        item.put("featureFlag", req(body, "featureFlag", "Enter the sandbox feature flag key."));
        item.put("demoPersona", req(body, "demoPersona", "Enter the demo persona."));
        item.put("dataPack", req(body, "dataPack", "Enter the synthetic data pack."));
        item.put("maxDays", Math.min(90, Math.max(7, num(body.get("maxDays"), 30))));
        item.put("dailyCostCapGbp", Math.max(5, num(body.get("dailyCostCapGbp"), 25)));
        item.put("version", num(item.get("version"), 1) + 1);
        item.put("updatedBy", c.displayName());
        item.put("updatedAt", now());
        root.put("sandboxMappings", list);
        save(c, root, "sandbox.mapping.updated", id, Map.of("featureFlag", item.get("featureFlag")));
        return item;
    }

    // --------------------------------------------------------------------- DS-SBX-04 Developer kit
    public Map<String, Object> getDeveloperKit(Caller c) {
        Set<String> roles = gate.require(c, "DS-SBX-04");
        return map("keys", records(db().get("developerKeys")),
                "collections", List.of(
                        map("name", "Wealth OpenAPI 3.1 Specification", "format", "OpenAPI YAML", "version", "R27.1"),
                        map("name", "Postman Evaluation Collection", "format", "Postman v2.1", "version", "R27.1"),
                        map("name", "TypeScript & Java Sandbox SDKs", "format", "SDK Bundle", "version", "2.4.0")),
                "access", map("issue", roles.contains("PIT")));
    }

    @Transactional
    public Map<String, Object> issueDeveloperKey(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-SBX-04");
        gate.role(c, "PIT");
        String label = req(body, "label", "Enter a label for the sandbox API key.");
        String scope = textOr(body.get("scope"), "sandbox:read sandbox:orders");
        Map<String, Object> root = db();
        List<Map<String, Object>> keys = records(root.get("developerKeys"));
        String prefix = "sbx_live_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        Map<String, Object> item = map("id", "KEY-" + (keys.size() + 1), "label", label, "prefix", prefix + "••••",
                "scope", scope, "status", "active", "issuedBy", c.displayName(), "issuedAt", now(), "expiresAt", "2027-02-28");
        keys.add(0, item);
        root.put("developerKeys", keys);
        save(c, root, "sandbox.developer_key.issued", String.valueOf(item.get("id")), Map.of("label", label));
        return item;
    }

    // --------------------------------------------------------------------- DS-ENB-01 Enablement hub
    public Map<String, Object> getEnablementHub(Caller c) {
        Set<String> roles = gate.require(c, "DS-ENB-01");
        return map("items", records(db().get("playbooks")), "access", map("publish", roles.contains("ENB")));
    }

    @Transactional
    public Map<String, Object> addPlaybook(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ENB-01");
        gate.role(c, "ENB");
        String title = req(body, "title", "Enter playbook or battle card title.");
        String kind = textOr(body.get("kind"), "Battle Card");
        String summary = req(body, "summary", "Enter key talk track or competitive takeaway.");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("playbooks"));
        Map<String, Object> item = map("id", "PLB-" + (list.size() + 1), "version", 1,
                "title", title, "kind", kind, "productLine", textOr(body.get("productLine"), "iGCB / Wealth"),
                "summary", summary, "publishedBy", c.displayName(), "publishedAt", now());
        list.add(0, item);
        root.put("playbooks", list);
        save(c, root, "enablement.playbook.published", String.valueOf(item.get("id")), Map.of("title", title));
        return item;
    }

    // --------------------------------------------------------------------- DS-ENB-02 Practice rooms
    public Map<String, Object> getPracticeRooms(Caller c) {
        Set<String> roles = gate.require(c, "DS-ENB-02");
        return map("items", records(db().get("practiceRooms")), "access", map("create", roles.contains("ENB") || roles.contains("SEL")));
    }

    @Transactional
    public Map<String, Object> createPracticeRoom(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ENB-02");
        requireAny(c, Set.of("ENB", "SEL"), "Only enablement or sales users can create practice rooms.");
        String scenario = req(body, "scenario", "Enter the coaching scenario name.");
        String focus = textOr(body.get("focus"), "Discovery & Objection Handling");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("practiceRooms"));
        Map<String, Object> item = map("id", "PRC-" + (list.size() + 1), "scenario", scenario,
                "focus", focus, "prospectVisible", false, "owner", c.displayName(),
                "status", "active", "createdAt", now());
        list.add(0, item);
        root.put("practiceRooms", list);
        save(c, root, "enablement.practice_room.created", String.valueOf(item.get("id")), Map.of("scenario", scenario));
        return item;
    }

    // --------------------------------------------------------------------- DS-PTR-01 Partner portal
    public Map<String, Object> getPartnerDeals(Caller c) {
        Set<String> roles = gate.require(c, "DS-PTR-01");
        return map("items", records(db().get("partnerDeals")),
                "access", map("register", roles.contains("PAR"), "approve", roles.contains("SEL")));
    }

    @Transactional
    public Map<String, Object> registerPartnerDeal(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-PTR-01");
        gate.role(c, "PAR");
        String bank = req(body, "bankName", "Enter the prospective bank name.");
        String partner = textOr(body.get("partnerName"), c.displayName());
        String productLine = textOr(body.get("productLine"), "iGCB / Wealth");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("partnerDeals"));
        Map<String, Object> item = map("id", "PTR-" + (list.size() + 1), "version", 1,
                "bankName", bank, "partnerName", partner, "productLine", productLine,
                "estimatedValueGbp", Math.max(50000, num(body.get("estimatedValueGbp"), 450000)),
                "status", "pending_approval", "coBrandedRoom", "Pending approval", "registeredAt", now());
        list.add(0, item);
        root.put("partnerDeals", list);
        save(c, root, "partner.deal.registered", String.valueOf(item.get("id")), Map.of("bankName", bank));
        return item;
    }

    @Transactional
    public Map<String, Object> approvePartnerDeal(Caller c, String dealId, String ifMatch) {
        gate.require(c, "DS-PTR-01");
        gate.role(c, "SEL");
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("partnerDeals"));
        Map<String, Object> item = find(list, dealId, "Partner deal registration not found.");
        gate.version(ifMatch, item);
        item.put("status", "approved");
        item.put("coBrandedRoom", "RM-PTR-" + dealId.replace("PTR-", ""));
        item.put("approvedBy", c.displayName());
        item.put("approvedAt", now());
        item.put("version", num(item.get("version"), 1) + 1);
        root.put("partnerDeals", list);
        save(c, root, "partner.deal.approved", dealId, Map.of("coBrandedRoom", item.get("coBrandedRoom")));
        return item;
    }

    private Map<String, Object> db() {
        return store.read(DOC, () -> map(
                "sandboxMappings", List.of(
                        map("id", "MAP-1", "version", 1, "productLine", "iGCB / Wealth", "featureName", "Client Onboarding & Digital KYC",
                                "featureFlag", "wealth.onboarding.v2", "demoPersona", "UK Private Banker + HNW Client",
                                "dataPack", "uk-hnw-synthetic-500", "maxDays", 45, "dailyCostCapGbp", 22, "updatedBy", "Sandbox Owner", "updatedAt", "2027-01-09T10:00:00Z"),
                        map("id", "MAP-2", "version", 1, "productLine", "iGCB / Wealth", "featureName", "Automated Tax-Loss Harvesting",
                                "featureFlag", "wealth.cgt.harvesting", "demoPersona", "Discretionary Portfolio Manager",
                                "dataPack", "uk-portfolios-multi-ccy", "maxDays", 30, "dailyCostCapGbp", 28, "updatedBy", "Sandbox Owner", "updatedAt", "2027-01-09T10:30:00Z")),
                "developerKeys", List.of(
                        map("id", "KEY-1", "label", "Ashcombe Integration Eval", "prefix", "sbx_live_84ac91ef02••••",
                                "scope", "sandbox:read sandbox:orders", "status", "active", "issuedBy", "Platform Ops", "issuedAt", "2027-01-09T11:00:00Z", "expiresAt", "2027-02-28")),
                "playbooks", List.of(
                        map("id", "PLB-1", "version", 1, "title", "UK Wealth Discovery Call Playbook", "kind", "Playbook", "productLine", "iGCB / Wealth",
                                "summary", "Lead with adviser onboarding speed, UK data residency in eu-west-2, and live sandbox proof within 48 hours.", "publishedBy", "Enablement Team", "publishedAt", "2027-01-08T09:00:00Z"),
                        map("id", "PLB-2", "version", 1, "title", "Competing Against Legacy Core Suites", "kind", "Battle Card", "productLine", "iGCB / Wealth",
                                "summary", "Highlight modular eMACH.ai deployment without rip-and-replace and transparent 18-week migration milestones.", "publishedBy", "Enablement Team", "publishedAt", "2027-01-08T10:00:00Z")),
                "practiceRooms", List.of(
                        map("id", "PRC-1", "scenario", "Private Bank CIO Security Deep-Dive", "focus", "Residency & SOC 2 Objection Handling",
                                "prospectVisible", false, "owner", "Sam Okafor", "status", "active", "createdAt", "2027-01-09T13:00:00Z")),
                "partnerDeals", List.of(
                        map("id", "PTR-1", "version", 1, "bankName", "Caledonian Private Wealth", "partnerName", "Accenture UK FS",
                                "productLine", "iGCB / Wealth", "estimatedValueGbp", 620000, "status", "pending_approval",
                                "coBrandedRoom", "Pending approval", "registeredAt", "2027-01-10T11:30:00Z"))));
    }

    private void save(Caller c, Map<String, Object> root, String action, String id, Map<String, ?> detail) {
        store.save(DOC, root);
        store.changed(c, action, "STUDIO_EXT", id, detail);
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
