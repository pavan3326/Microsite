package com.intellect.dealstudio.enablement;

import java.time.Clock;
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

import static com.intellect.dealstudio.enablement.EnablementPartnerDao.DEAL;
import static com.intellect.dealstudio.enablement.EnablementPartnerDao.KEY;
import static com.intellect.dealstudio.enablement.EnablementPartnerDao.MAPPING;
import static com.intellect.dealstudio.enablement.EnablementPartnerDao.PLAYBOOK;
import static com.intellect.dealstudio.enablement.EnablementPartnerDao.PRACTICE;

/**
 * Sandbox Mapping (DS-SBX-01), Developer Kit (DS-SBX-04), Enablement Hub (DS-ENB-01),
 * Practice Rooms (DS-ENB-02), and Partner Portal (DS-PTR-01).
 *
 * 9 Dec 2026: we moved these screens from one JSON document ("studio-enablement-partner" in DS_WF_DOCUMENT) to their
 * own tables (V200, read and written by EnablementPartnerDao). One document meant every write queued behind one row
 * lock and nothing could be queried. Now each write locks only the record it changes. The answers, checks, error
 * codes, audit and outbox events are unchanged; the demo rows moved to the demo migration (V201).
 */
@Service
public class EnablementPartnerService {
    private static final String TYPE = "STUDIO_EXT";
    private final EnablementPartnerDao dao;
    private final WorkflowStore store;
    private final WorkflowGate gate;
    private final Clock clock;

    public EnablementPartnerService(EnablementPartnerDao dao, WorkflowStore store, WorkflowGate gate, Clock clock) {
        this.dao = dao;
        this.store = store;
        this.gate = gate;
        this.clock = clock;
    }

    // --------------------------------------------------------------------- DS-SBX-01 Sandbox mapping
    public Map<String, Object> getSandboxMappings(Caller c) {
        Set<String> roles = gate.require(c, "DS-SBX-01");
        return map("items", dao.list(MAPPING), "access", map("edit", roles.contains("SBO")));
    }

    @Transactional
    public Map<String, Object> updateSandboxMapping(Caller c, String id, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-SBX-01");
        gate.role(c, "SBO");
        Map<String, Object> item = dao.lock(MAPPING, id).orElseThrow(() -> notFound("Sandbox mapping not found."));
        gate.version(ifMatch, item);
        Map<String, Object> change = map(
                "featureFlag", req(body, "featureFlag", "Enter the sandbox feature flag key."),
                "demoPersona", req(body, "demoPersona", "Enter the demo persona."),
                "dataPack", req(body, "dataPack", "Enter the synthetic data pack."),
                "maxDays", Math.min(90, Math.max(7, num(body.get("maxDays"), 30))),
                "dailyCostCapGbp", Math.max(5, num(body.get("dailyCostCapGbp"), 25)),
                "updatedBy", c.displayName(),
                "updatedAt", clock.instant());
        write(dao.update(MAPPING, id, num(item.get("version"), 1), change, c.login(), clock.instant()));
        store.changed(c, "sandbox.mapping.updated", TYPE, id, Map.of("featureFlag", change.get("featureFlag")));
        return dao.find(MAPPING, id).orElseThrow();
    }

    // --------------------------------------------------------------------- DS-SBX-04 Developer kit
    public Map<String, Object> getDeveloperKit(Caller c) {
        Set<String> roles = gate.require(c, "DS-SBX-04");
        return map("keys", dao.list(KEY),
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
        String prefix = "sbx_live_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        String ref = dao.insert(KEY, map("label", label, "prefix", prefix + "••••", "scope", scope, "status", "active",
                "issuedBy", c.displayName(), "issuedAt", clock.instant(), "expiresAt", "2027-02-28"), Map.of(), c.login());
        store.changed(c, "sandbox.developer_key.issued", TYPE, ref, Map.of("label", label));
        return dao.find(KEY, ref).orElseThrow();
    }

    // --------------------------------------------------------------------- DS-ENB-01 Enablement hub
    public Map<String, Object> getEnablementHub(Caller c) {
        Set<String> roles = gate.require(c, "DS-ENB-01");
        return map("items", dao.list(PLAYBOOK), "access", map("publish", roles.contains("ENB")));
    }

    @Transactional
    public Map<String, Object> addPlaybook(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ENB-01");
        gate.role(c, "ENB");
        String title = req(body, "title", "Enter playbook or battle card title.");
        String kind = textOr(body.get("kind"), "Battle Card");
        String summary = req(body, "summary", "Enter key talk track or competitive takeaway.");
        String ref = dao.insert(PLAYBOOK, map("title", title, "kind", kind,
                "productLine", textOr(body.get("productLine"), "iGCB / Wealth"), "summary", summary,
                "publishedBy", c.displayName(), "publishedAt", clock.instant()), Map.of(), c.login());
        store.changed(c, "enablement.playbook.published", TYPE, ref, Map.of("title", title));
        return dao.find(PLAYBOOK, ref).orElseThrow();
    }

    // --------------------------------------------------------------------- DS-ENB-02 Practice rooms
    public Map<String, Object> getPracticeRooms(Caller c) {
        Set<String> roles = gate.require(c, "DS-ENB-02");
        return map("items", dao.list(PRACTICE), "access", map("create", roles.contains("ENB") || roles.contains("SEL")));
    }

    @Transactional
    public Map<String, Object> createPracticeRoom(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-ENB-02");
        requireAny(c, Set.of("ENB", "SEL"), "Only enablement or sales users can create practice rooms.");
        String scenario = req(body, "scenario", "Enter the coaching scenario name.");
        String focus = textOr(body.get("focus"), "Discovery & Objection Handling");
        String ref = dao.insert(PRACTICE, map("scenario", scenario, "focus", focus, "prospectVisible", false,
                "owner", c.displayName(), "status", "active", "createdAt", clock.instant()), Map.of(), c.login());
        store.changed(c, "enablement.practice_room.created", TYPE, ref, Map.of("scenario", scenario));
        return dao.find(PRACTICE, ref).orElseThrow();
    }

    // --------------------------------------------------------------------- DS-PTR-01 Partner portal
    public Map<String, Object> getPartnerDeals(Caller c) {
        Set<String> roles = gate.require(c, "DS-PTR-01");
        return map("items", dao.list(DEAL),
                "access", map("register", roles.contains("PAR"), "approve", roles.contains("SEL")));
    }

    @Transactional
    public Map<String, Object> registerPartnerDeal(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-PTR-01");
        gate.role(c, "PAR");
        String bank = req(body, "bankName", "Enter the prospective bank name.");
        String partner = textOr(body.get("partnerName"), c.displayName());
        String productLine = textOr(body.get("productLine"), "iGCB / Wealth");
        String ref = dao.insert(DEAL, map("bankName", bank, "partnerName", partner, "productLine", productLine,
                        "estimatedValueGbp", Math.max(50000, num(body.get("estimatedValueGbp"), 450000)),
                        "status", "pending_approval", "coBrandedRoom", "Pending approval", "registeredAt", clock.instant()),
                Map.of("REGISTERED_BY_ID", c.userId()), c.login());
        store.changed(c, "partner.deal.registered", TYPE, ref, Map.of("bankName", bank));
        return dao.find(DEAL, ref).orElseThrow();
    }

    @Transactional
    public Map<String, Object> approvePartnerDeal(Caller c, String dealId, String ifMatch) {
        gate.require(c, "DS-PTR-01");
        gate.role(c, "SEL");
        Map<String, Object> item = dao.lock(DEAL, dealId).orElseThrow(() -> notFound("Partner deal registration not found."));
        gate.version(ifMatch, item);
        String room = "RM-PTR-" + dealId.replace("PTR-", "");
        Map<String, Object> change = map("status", "approved", "coBrandedRoom", room,
                "approvedBy", c.displayName(), "approvedAt", clock.instant());
        write(dao.update(DEAL, dealId, num(item.get("version"), 1), change, c.login(), clock.instant()));
        store.changed(c, "partner.deal.approved", TYPE, dealId, Map.of("coBrandedRoom", room));
        return dao.find(DEAL, dealId).orElseThrow();
    }

    /** The row is locked and its version checked, so the update always lands; anything else is a stale write. */
    private static void write(int rows) {
        if (rows != 1) throw new ApiException(ErrorCode.VERSION_STALE, "Refresh this record before saving.", "version");
    }
    private static ApiException notFound(String msg) { return new ApiException(ErrorCode.NOT_FOUND, msg); }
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
