package com.intellect.dealstudio.knowledge;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.knowledge.KnowledgeDao.Kind;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

/**
 * Multi-product Knowledge & Content Studio service backing DS-KNW-01 through DS-KNW-14.
 *
 * 9 Dec 2026: we moved the studio off its one JSON document ("knowledge-studio" in DS_WF_DOCUMENT) onto its own
 * tables (V190, demo rows V191), read and written through {@link KnowledgeDao}. One document meant every write in the
 * studio waited on one row lock and nothing in it could be queried. Now a change locks only the record it changes;
 * an add locks only its line's numbering. The API answers exactly as before: same keys, order, ids, status codes and
 * error codes. The checks are unchanged (screen, role, If-Match version), and every change still goes through
 * {@code store.changed} for the audit entry and the outbox event, with the same action names.
 */
@Service
public class KnowledgeService {
    private static final List<String> LINES = List.of("iGCB / Wealth", "iGTB / Corporate Liquidity", "eMACH.ai Core");
    private static final Set<String> KNW_SCREENS = Set.of(
            "DS-KNW-01", "DS-KNW-02", "DS-KNW-03", "DS-KNW-04", "DS-KNW-05", "DS-KNW-06", "DS-KNW-07",
            "DS-KNW-08", "DS-KNW-09", "DS-KNW-10", "DS-KNW-11", "DS-KNW-12", "DS-KNW-13", "DS-KNW-14");
    private final WorkflowStore store;
    private final WorkflowGate gate;
    private final KnowledgeDao dao;
    private final Clock clock;
    private final ReadinessCheck readiness;

    public KnowledgeService(WorkflowStore store, WorkflowGate gate, KnowledgeDao dao, Clock clock, ReadinessCheck readiness) {
        this.store = store;
        this.gate = gate;
        this.dao = dao;
        this.clock = clock;
        this.readiness = readiness;
    }

    public Map<String, Object> overview(Caller c, String screenId, String productLine) {
        String screen = (screenId == null || screenId.isBlank()) ? "DS-KNW-01" : screenId.trim();
        if (!KNW_SCREENS.contains(screen)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Screen ID must be a Knowledge Studio screen (DS-KNW-01..DS-KNW-14).", "screenId");
        }
        Set<String> roles = gate.require(c, screen);
        String line = lineName(productLine);
        return map(
                "productLine", line,
                "productLines", LINES,
                "annexures", "DS-KNW-01".equals(screen) ? dao.list(Kind.ANNEXURE, line) : List.of(),
                "uploads", "DS-KNW-02".equals(screen) ? dao.list(Kind.UPLOAD, line) : List.of(),
                "releaseDiffs", "DS-KNW-03".equals(screen) ? dao.list(Kind.RELEASE_DIFF, line) : List.of(),
                "journeys", "DS-KNW-04".equals(screen) ? dao.list(Kind.JOURNEY, line) : List.of(),
                "features", "DS-KNW-05".equals(screen) ? dao.list(Kind.FEATURE, line) : List.of(),
                "answers", "DS-KNW-06".equals(screen) ? dao.list(Kind.ANSWER, line) : List.of(),
                "proofs", "DS-KNW-07".equals(screen) ? dao.list(Kind.PROOF, line) : List.of(),
                "collateral", "DS-KNW-08".equals(screen) ? dao.list(Kind.COLLATERAL, line) : List.of(),
                "templates", "DS-KNW-09".equals(screen) ? dao.list(Kind.TEMPLATE, line) : List.of(),
                "regionalTeams", "DS-KNW-10".equals(screen) ? dao.list(Kind.REGIONAL_MEMBER, line) : List.of(),
                "readiness", "DS-KNW-11".equals(screen) ? readinessView(line) : Map.of(),
                "health", "DS-KNW-12".equals(screen) ? dao.list(Kind.HEALTH, line) : List.of(),
                "bidPromotions", "DS-KNW-13".equals(screen) ? dao.list(Kind.BID_PROMOTION, line) : List.of(),
                "performance", "DS-KNW-14".equals(screen) ? dao.list(Kind.PERFORMANCE, line) : List.of(),
                "access", map(
                        "ced", roles.contains("CED"),
                        "pla", roles.contains("PLA"),
                        "plp", roles.contains("PLP"),
                        "rgo", roles.contains("RGO"),
                        "sbo", roles.contains("SBO"),
                        "cmo", roles.contains("CMO"),
                        "tec", roles.contains("TEC"),
                        "leg", roles.contains("LEG")));
    }

    // DS-KNW-01: Shared corporate annexures
    @Transactional
    public Map<String, Object> addAnnexure(Caller c, Map<String, Object> body) {
        gate.require(c, "DS-KNW-01");
        gate.role(c, "CED");
        String title = req(body, "title", "Enter annexure title.");
        String category = textOr(body.get("category"), "Certificate");
        String validUntil = textOr(body.get("validUntil"), "2027-12-31");
        Map<String, Object> item = add(c, Kind.ANNEXURE, null, map(
                "title", title, "category", category, "validUntil", validUntil,
                "owner", c.displayName(), "updatedAt", now(), "status", "current"));
        store.changed(c, "knowledge.annexure.added", "KNOWLEDGE", String.valueOf(item.get("id")), Map.of("title", title));
        return item;
    }

    // DS-KNW-02: Standard upload template for lines without an MSOCK
    @Transactional
    public Map<String, Object> addUpload(Caller c, String productLine, Map<String, Object> body) {
        gate.require(c, "DS-KNW-02");
        requireAnyRole(c, Set.of("PLA", "CED"), "Only product line admins or content editors can upload knowledge batches.");
        String fileName = req(body, "fileName", "Enter the upload template filename.");
        int rowsAccepted = Math.max(0, num(body.get("rowsAccepted"), 24));
        int rowsRejected = Math.max(0, num(body.get("rowsRejected"), 0));
        Map<String, Object> item = add(c, Kind.UPLOAD, productLine, map(
                "fileName", fileName, "rowsAccepted", rowsAccepted, "rowsRejected", rowsRejected,
                "status", rowsRejected > 0 ? "needs_fix" : "validated", "uploadedBy", c.displayName(), "uploadedAt", now()));
        store.changed(c, "knowledge.upload.recorded", "KNOWLEDGE", String.valueOf(item.get("id")), Map.of("fileName", fileName));
        return item;
    }

    // DS-KNW-03: Release diff review & approval
    @Transactional
    public Map<String, Object> approveDiff(Caller c, String productLine, String diffId, String ifMatch) {
        gate.require(c, "DS-KNW-03");
        gate.role(c, "PLP");
        Map<String, Object> item = change(c, Kind.RELEASE_DIFF, productLine, diffId, ifMatch, "Release diff not found.",
                map("status", "approved", "approvedBy", c.displayName(), "approvedAt", now()));
        store.changed(c, "knowledge.release_diff.approved", "KNOWLEDGE", diffId, Map.of("productLine", lineName(productLine)));
        return item;
    }

    // DS-KNW-04: Journey curation
    @Transactional
    public Map<String, Object> addJourney(Caller c, String productLine, Map<String, Object> body) {
        gate.require(c, "DS-KNW-04");
        gate.role(c, "CED");
        String name = req(body, "name", "Enter journey name.");
        String oppType = textOr(body.get("opportunityType"), "New Logo");
        String outcome = req(body, "outcome", "Enter the prospect outcome summary.");
        Map<String, Object> item = add(c, Kind.JOURNEY, productLine, map(
                "name", name, "opportunityType", oppType, "outcome", outcome,
                "status", "published", "updatedBy", c.displayName(), "updatedAt", now()));
        store.changed(c, "knowledge.journey.added", "KNOWLEDGE", String.valueOf(item.get("id")), Map.of("name", name));
        return item;
    }

    // DS-KNW-05: Feature catalogue curation
    @Transactional
    public Map<String, Object> addFeature(Caller c, String productLine, Map<String, Object> body) {
        gate.require(c, "DS-KNW-05");
        requireAnyRole(c, Set.of("CED", "SBO", "CMO"), "Only content editors, sandbox owners, or commercial owners can curate features.");
        String name = req(body, "name", "Enter feature name.");
        String kind = textOr(body.get("kind"), "optional");
        int weeks = Math.max(1, num(body.get("weeks"), 4));
        Map<String, Object> item = add(c, Kind.FEATURE, productLine, map(
                "name", name, "kind", kind, "weeks", weeks, "releaseTag", textOr(body.get("releaseTag"), "R27.1"),
                "status", "active", "updatedBy", c.displayName()));
        store.changed(c, "knowledge.feature.added", "KNOWLEDGE", String.valueOf(item.get("id")), Map.of("name", name));
        return item;
    }

    // DS-KNW-06: Answer & security library
    @Transactional
    public Map<String, Object> addAnswer(Caller c, String productLine, Map<String, Object> body) {
        gate.require(c, "DS-KNW-06");
        requireAnyRole(c, Set.of("CED", "TEC"), "Only content editors or technical leads can add library answers.");
        String topic = req(body, "topic", "Enter requirement topic.");
        String category = textOr(body.get("category"), "Functional");
        String canonicalText = req(body, "canonicalText", "Enter canonical response text.");
        Map<String, Object> item = add(c, Kind.ANSWER, productLine, map(
                "topic", topic, "category", category, "fit", textOr(body.get("fit"), "S"),
                "canonicalText", canonicalText, "owner", c.displayName(), "updatedAt", now()));
        store.changed(c, "knowledge.answer.added", "KNOWLEDGE", String.valueOf(item.get("id")), Map.of("topic", topic));
        return item;
    }

    // DS-KNW-07: Proof library with consent & expiry
    @Transactional
    public Map<String, Object> addProof(Caller c, String productLine, Map<String, Object> body) {
        gate.require(c, "DS-KNW-07");
        gate.role(c, "CED");
        String client = req(body, "client", "Enter client or anonymised proof name.");
        String headline = req(body, "headline", "Enter measurable outcome headline.");
        String expiresAt = textOr(body.get("expiresAt"), "2027-12-31");
        Map<String, Object> item = add(c, Kind.PROOF, productLine, map(
                "client", client, "headline", headline, "expiresAt", expiresAt,
                "consentStatus", "pending_legal", "owner", c.displayName()));
        store.changed(c, "knowledge.proof.added", "KNOWLEDGE", String.valueOf(item.get("id")), Map.of("client", client));
        return item;
    }

    @Transactional
    public Map<String, Object> approveProofConsent(Caller c, String productLine, String proofId, String ifMatch) {
        gate.require(c, "DS-KNW-07");
        gate.role(c, "LEG");
        Map<String, Object> item = change(c, Kind.PROOF, productLine, proofId, ifMatch, "Proof item not found.",
                map("consentStatus", "approved", "approvedBy", c.displayName()));
        store.changed(c, "knowledge.proof.consent_approved", "KNOWLEDGE", proofId, Map.of());
        return item;
    }

    // DS-KNW-08: Collateral & media assets
    @Transactional
    public Map<String, Object> addCollateral(Caller c, String productLine, Map<String, Object> body) {
        gate.require(c, "DS-KNW-08");
        gate.role(c, "CED");
        String title = req(body, "title", "Enter collateral title.");
        String format = textOr(body.get("format"), "PDF Deck");
        Map<String, Object> item = add(c, Kind.COLLATERAL, productLine, map(
                "title", title, "format", format, "audience", textOr(body.get("audience"), "Executive & CIO"),
                "updatedBy", c.displayName(), "updatedAt", now()));
        store.changed(c, "knowledge.collateral.added", "KNOWLEDGE", String.valueOf(item.get("id")), Map.of("title", title));
        return item;
    }

    // DS-KNW-09: Template & page-block library
    @Transactional
    public Map<String, Object> addTemplate(Caller c, String productLine, Map<String, Object> body) {
        gate.require(c, "DS-KNW-09");
        gate.role(c, "CED");
        String name = req(body, "name", "Enter template name.");
        String blockType = textOr(body.get("blockType"), "Room Hero + Value Pillars");
        Map<String, Object> item = add(c, Kind.TEMPLATE, productLine, map(
                "name", name, "blockType", blockType, "status", "published", "updatedBy", c.displayName()));
        store.changed(c, "knowledge.template.added", "KNOWLEDGE", String.valueOf(item.get("id")), Map.of("name", name));
        return item;
    }

    // DS-KNW-10: Team by region
    @Transactional
    public Map<String, Object> addRegionalMember(Caller c, String productLine, Map<String, Object> body) {
        gate.require(c, "DS-KNW-10");
        gate.role(c, "RGO");
        String region = textOr(body.get("region"), "UK");
        String person = req(body, "person", "Enter team member name.");
        String roleTitle = req(body, "roleTitle", "Enter role title shown in Deal Rooms.");
        Map<String, Object> item = add(c, Kind.REGIONAL_MEMBER, productLine, map(
                "region", region, "person", person, "roleTitle", roleTitle, "active", true));
        store.changed(c, "knowledge.regional_team.added", "KNOWLEDGE", String.valueOf(item.get("id")), Map.of("region", region, "person", person));
        return item;
    }

    // DS-KNW-11: Readiness check & publish line version

    /** The line's readiness row with the six checks worked out now, so the screen never shows a stale count. */
    private Map<String, Object> readinessView(String line) {
        Map<String, Object> out = new LinkedHashMap<>(dao.readiness(line).orElseGet(LinkedHashMap::new));
        List<Map<String, Object>> checks = readiness.run(line);
        out.put("checks", checks);
        out.put("checksPassed", ReadinessCheck.passed(checks));
        out.put("checksTotal", checks.size());
        return out;
    }

    /** UJ-B13: the product line admin runs the readiness check. A pass raises EV-KNW-05 productline.ready. */
    @Transactional
    public Map<String, Object> runReadinessCheck(Caller c, String productLine, String ifMatch) {
        gate.require(c, "DS-KNW-11");
        gate.role(c, "PLA");
        String line = lineName(productLine);
        var found = dao.lockReadiness(line);
        found.ifPresent(r -> gate.version(ifMatch, r));
        List<Map<String, Object>> checks = readiness.run(line);
        int passed = ReadinessCheck.passed(checks);
        if (found.isPresent() && !dao.recordCheck(line, num(found.get().get("version"), 1), passed, checks.size(), c.login())) {
            throw stale();
        }
        List<String> gaps = checks.stream().filter(m -> !Boolean.TRUE.equals(m.get("passed"))).map(m -> (String) m.get("code")).toList();
        store.changed(c, "knowledge.readiness.checked", "KNOWLEDGE", line, Map.of("passed", passed, "total", checks.size(), "gaps", gaps));
        if (gaps.isEmpty()) {
            store.changed(c, "productline.ready", "KNOWLEDGE", line, Map.of("checks", checks.size()));
        }
        return readinessView(line);
    }

    @Transactional
    public Map<String, Object> publishLineVersion(Caller c, String productLine, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-KNW-11");
        gate.role(c, "PLP");
        String line = lineName(productLine);
        var found = dao.lockReadiness(line);
        Map<String, Object> readiness = found.orElseGet(LinkedHashMap::new);
        gate.version(ifMatch, readiness);
        // The spec's gate: a line opens only once the minimum set is in place.
        List<Map<String, Object>> checks = this.readiness.run(line);
        List<String> gaps = checks.stream().filter(m -> !Boolean.TRUE.equals(m.get("passed"))).map(m -> (String) m.get("label")).toList();
        if (!gaps.isEmpty()) {
            throw new ApiException(ErrorCode.READINESS_GAPS, "The line is not ready to open. Still missing: "
                    + String.join(", ", gaps).toLowerCase(java.util.Locale.ROOT) + ".");
        }
        int version = num(readiness.get("version"), 1);
        int nextVer = version + 1;
        String tag = "v2027." + nextVer;
        String note = textOr(body.get("note"), "Published after readiness check");
        Instant at = clock.instant();
        if (found.isPresent()) {
            if (!dao.publish(line, version, tag, note, c.displayName(), at, c.login())) throw stale();
        } else {
            dao.publishFirst(line, nextVer, tag, note, c.displayName(), at, c.login());
        }
        store.changed(c, "knowledge.line_version.published", "KNOWLEDGE", line, Map.of("tag", tag));
        return readinessView(line);
    }

    // DS-KNW-12: Library health issue resolution
    @Transactional
    public Map<String, Object> resolveHealthIssue(Caller c, String productLine, String issueId, String ifMatch) {
        gate.require(c, "DS-KNW-12");
        gate.role(c, "CED");
        Map<String, Object> item = change(c, Kind.HEALTH, productLine, issueId, ifMatch, "Library health issue not found.",
                map("status", "resolved", "resolvedBy", c.displayName()));
        store.changed(c, "knowledge.health.resolved", "KNOWLEDGE", issueId, Map.of());
        return item;
    }

    // DS-KNW-13: Promote bid answers into library
    @Transactional
    public Map<String, Object> promoteBidAnswer(Caller c, String productLine, String promoId, String ifMatch) {
        gate.require(c, "DS-KNW-13");
        gate.role(c, "CED");
        Map<String, Object> promo = change(c, Kind.BID_PROMOTION, productLine, promoId, ifMatch, "Bid promotion candidate not found.",
                map("status", "promoted", "promotedBy", c.displayName(), "promotedAt", now()));
        add(c, Kind.ANSWER, productLine, map(
                "topic", promo.get("topic"), "category", "Promoted from " + promo.get("sourceBid"),
                "fit", "S", "canonicalText", promo.get("answerText"),
                "owner", c.displayName(), "updatedAt", now()));
        store.changed(c, "knowledge.bid_answer.promoted", "KNOWLEDGE", promoId, Map.of("sourceBid", promo.get("sourceBid")));
        return promo;
    }

    // --------------------------------------------------------------------- Helpers

    /** Adds a record at the top of its list; numbering is serialised per line (or for the shared annexures). */
    private Map<String, Object> add(Caller c, Kind kind, String productLine, Map<String, Object> values) {
        String line = kind.perLine ? lineName(productLine) : null;
        dao.lockNumbering(kind, line);
        String ref = dao.insert(kind, line, values, c.login());
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", ref);
        item.put("version", 1);
        item.putAll(values);
        return item;
    }

    /**
     * Locks one record, checks If-Match against its version, applies the change and returns the record as it now
     * reads. The checks run in the order they always did: not found, then a stale version.
     */
    private Map<String, Object> change(Caller c, Kind kind, String productLine, String ref, String ifMatch, String notFound,
                                       Map<String, Object> values) {
        String line = lineName(productLine);
        Map<String, Object> item = dao.lockItem(kind, line, ref).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, notFound));
        gate.version(ifMatch, item);
        if (!dao.update(kind, line, ref, num(item.get("version"), 1), values, c.login())) throw stale();
        return dao.lockItem(kind, line, ref).orElseThrow();
    }

    private static ApiException stale() {
        return new ApiException(ErrorCode.VERSION_STALE, "Refresh this record before saving.", "version");
    }

    private String lineName(String raw) { return raw != null && LINES.contains(raw) ? raw : LINES.getFirst(); }
    private String now() { return clock.instant().toString(); }
    private static void requireAnyRole(Caller c, Set<String> allowed, String msg) {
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
