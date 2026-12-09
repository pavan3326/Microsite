package com.intellect.dealstudio.knowledge;

import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

/**
 * Multi-product Knowledge & Content Studio service backing DS-KNW-01 through DS-KNW-14.
 */
@Service
public class KnowledgeService {
    private static final String DOC = "knowledge-studio";
    private static final List<String> LINES = List.of("iGCB / Wealth", "iGTB / Corporate Liquidity", "eMACH.ai Core");
    private static final Set<String> KNW_SCREENS = Set.of(
            "DS-KNW-01", "DS-KNW-02", "DS-KNW-03", "DS-KNW-04", "DS-KNW-05", "DS-KNW-06", "DS-KNW-07",
            "DS-KNW-08", "DS-KNW-09", "DS-KNW-10", "DS-KNW-11", "DS-KNW-12", "DS-KNW-13", "DS-KNW-14");
    private final WorkflowStore store;
    private final WorkflowGate gate;
    private final Clock clock;

    public KnowledgeService(WorkflowStore store, WorkflowGate gate, Clock clock) {
        this.store = store;
        this.gate = gate;
        this.clock = clock;
    }

    public Map<String, Object> overview(Caller c, String screenId, String productLine) {
        String screen = (screenId == null || screenId.isBlank()) ? "DS-KNW-01" : screenId.trim();
        if (!KNW_SCREENS.contains(screen)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Screen ID must be a Knowledge Studio screen (DS-KNW-01..DS-KNW-14).", "screenId");
        }
        Set<String> roles = gate.require(c, screen);
        String line = lineName(productLine);
        Map<String, Object> root = db();
        Map<String, Object> lineDoc = obj(obj(root.get("lines")).get(line));
        return map(
                "productLine", line,
                "productLines", LINES,
                "annexures", "DS-KNW-01".equals(screen) ? records(root.get("annexures")) : List.of(),
                "uploads", "DS-KNW-02".equals(screen) ? records(lineDoc.get("uploads")) : List.of(),
                "releaseDiffs", "DS-KNW-03".equals(screen) ? records(lineDoc.get("releaseDiffs")) : List.of(),
                "journeys", "DS-KNW-04".equals(screen) ? records(lineDoc.get("journeys")) : List.of(),
                "features", "DS-KNW-05".equals(screen) ? records(lineDoc.get("features")) : List.of(),
                "answers", "DS-KNW-06".equals(screen) ? records(lineDoc.get("answers")) : List.of(),
                "proofs", "DS-KNW-07".equals(screen) ? records(lineDoc.get("proofs")) : List.of(),
                "collateral", "DS-KNW-08".equals(screen) ? records(lineDoc.get("collateral")) : List.of(),
                "templates", "DS-KNW-09".equals(screen) ? records(lineDoc.get("templates")) : List.of(),
                "regionalTeams", "DS-KNW-10".equals(screen) ? records(lineDoc.get("regionalTeams")) : List.of(),
                "readiness", "DS-KNW-11".equals(screen) ? obj(lineDoc.get("readiness")) : Map.of(),
                "health", "DS-KNW-12".equals(screen) ? records(lineDoc.get("health")) : List.of(),
                "bidPromotions", "DS-KNW-13".equals(screen) ? records(lineDoc.get("bidPromotions")) : List.of(),
                "performance", "DS-KNW-14".equals(screen) ? records(lineDoc.get("performance")) : List.of(),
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
        Map<String, Object> root = db();
        List<Map<String, Object>> list = records(root.get("annexures"));
        Map<String, Object> item = map("id", "ANX-" + (list.size() + 1), "version", 1,
                "title", title, "category", category, "validUntil", validUntil,
                "owner", c.displayName(), "updatedAt", now(), "status", "current");
        list.add(0, item);
        root.put("annexures", list);
        save(c, root, "knowledge.annexure.added", String.valueOf(item.get("id")), Map.of("title", title));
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
        Map<String, Object> root = db();
        Map<String, Object> line = ensureLine(root, productLine);
        List<Map<String, Object>> list = records(line.get("uploads"));
        Map<String, Object> item = map("id", "UPL-" + (list.size() + 1), "version", 1,
                "fileName", fileName, "rowsAccepted", rowsAccepted, "rowsRejected", rowsRejected,
                "status", rowsRejected > 0 ? "needs_fix" : "validated", "uploadedBy", c.displayName(), "uploadedAt", now());
        list.add(0, item);
        line.put("uploads", list);
        save(c, root, "knowledge.upload.recorded", String.valueOf(item.get("id")), Map.of("fileName", fileName));
        return item;
    }

    // DS-KNW-03: Release diff review & approval
    @Transactional
    public Map<String, Object> approveDiff(Caller c, String productLine, String diffId, String ifMatch) {
        gate.require(c, "DS-KNW-03");
        gate.role(c, "PLP");
        Map<String, Object> root = db();
        Map<String, Object> line = ensureLine(root, productLine);
        List<Map<String, Object>> list = records(line.get("releaseDiffs"));
        Map<String, Object> item = find(list, diffId, "Release diff not found.");
        gate.version(ifMatch, item);
        item.put("status", "approved");
        item.put("approvedBy", c.displayName());
        item.put("approvedAt", now());
        item.put("version", num(item.get("version"), 1) + 1);
        line.put("releaseDiffs", list);
        save(c, root, "knowledge.release_diff.approved", diffId, Map.of("productLine", lineName(productLine)));
        return item;
    }

    // DS-KNW-04: Journey curation
    @Transactional
    public Map<String, Object> addJourney(Caller c, String productLine, Map<String, Object> body) {
        gate.require(c, "DS-KNW-04");
        gate.role(c, "CED");
        String name = req(body, "name", "Enter journey name.");
        String oppType = textOr(body.get("opportunityType"), "New Logo");
        String outcome = req(body, "outcome", "Enter buyer outcome summary.");
        Map<String, Object> root = db();
        Map<String, Object> line = ensureLine(root, productLine);
        List<Map<String, Object>> list = records(line.get("journeys"));
        Map<String, Object> item = map("id", "JRN-" + (list.size() + 1), "version", 1,
                "name", name, "opportunityType", oppType, "outcome", outcome,
                "status", "published", "updatedBy", c.displayName(), "updatedAt", now());
        list.add(0, item);
        line.put("journeys", list);
        save(c, root, "knowledge.journey.added", String.valueOf(item.get("id")), Map.of("name", name));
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
        Map<String, Object> root = db();
        Map<String, Object> line = ensureLine(root, productLine);
        List<Map<String, Object>> list = records(line.get("features"));
        Map<String, Object> item = map("id", "FTR-" + (list.size() + 1), "version", 1,
                "name", name, "kind", kind, "weeks", weeks, "releaseTag", textOr(body.get("releaseTag"), "R27.1"),
                "status", "active", "updatedBy", c.displayName());
        list.add(0, item);
        line.put("features", list);
        save(c, root, "knowledge.feature.added", String.valueOf(item.get("id")), Map.of("name", name));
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
        Map<String, Object> root = db();
        Map<String, Object> line = ensureLine(root, productLine);
        List<Map<String, Object>> list = records(line.get("answers"));
        Map<String, Object> item = map("id", "ANS-" + (list.size() + 1), "version", 1,
                "topic", topic, "category", category, "fit", textOr(body.get("fit"), "S"),
                "canonicalText", canonicalText, "owner", c.displayName(), "updatedAt", now());
        list.add(0, item);
        line.put("answers", list);
        save(c, root, "knowledge.answer.added", String.valueOf(item.get("id")), Map.of("topic", topic));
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
        Map<String, Object> root = db();
        Map<String, Object> line = ensureLine(root, productLine);
        List<Map<String, Object>> list = records(line.get("proofs"));
        Map<String, Object> item = map("id", "PRF-" + (list.size() + 1), "version", 1,
                "client", client, "headline", headline, "expiresAt", expiresAt,
                "consentStatus", "pending_legal", "owner", c.displayName());
        list.add(0, item);
        line.put("proofs", list);
        save(c, root, "knowledge.proof.added", String.valueOf(item.get("id")), Map.of("client", client));
        return item;
    }

    @Transactional
    public Map<String, Object> approveProofConsent(Caller c, String productLine, String proofId, String ifMatch) {
        gate.require(c, "DS-KNW-07");
        gate.role(c, "LEG");
        Map<String, Object> root = db();
        Map<String, Object> line = ensureLine(root, productLine);
        List<Map<String, Object>> list = records(line.get("proofs"));
        Map<String, Object> item = find(list, proofId, "Proof item not found.");
        gate.version(ifMatch, item);
        item.put("consentStatus", "approved");
        item.put("approvedBy", c.displayName());
        item.put("version", num(item.get("version"), 1) + 1);
        line.put("proofs", list);
        save(c, root, "knowledge.proof.consent_approved", proofId, Map.of());
        return item;
    }

    // DS-KNW-08: Collateral & media assets
    @Transactional
    public Map<String, Object> addCollateral(Caller c, String productLine, Map<String, Object> body) {
        gate.require(c, "DS-KNW-08");
        gate.role(c, "CED");
        String title = req(body, "title", "Enter collateral title.");
        String format = textOr(body.get("format"), "PDF Deck");
        Map<String, Object> root = db();
        Map<String, Object> line = ensureLine(root, productLine);
        List<Map<String, Object>> list = records(line.get("collateral"));
        Map<String, Object> item = map("id", "COL-" + (list.size() + 1), "version", 1,
                "title", title, "format", format, "audience", textOr(body.get("audience"), "Executive & CIO"),
                "updatedBy", c.displayName(), "updatedAt", now());
        list.add(0, item);
        line.put("collateral", list);
        save(c, root, "knowledge.collateral.added", String.valueOf(item.get("id")), Map.of("title", title));
        return item;
    }

    // DS-KNW-09: Template & page-block library
    @Transactional
    public Map<String, Object> addTemplate(Caller c, String productLine, Map<String, Object> body) {
        gate.require(c, "DS-KNW-09");
        gate.role(c, "CED");
        String name = req(body, "name", "Enter template name.");
        String blockType = textOr(body.get("blockType"), "Room Hero + Value Pillars");
        Map<String, Object> root = db();
        Map<String, Object> line = ensureLine(root, productLine);
        List<Map<String, Object>> list = records(line.get("templates"));
        Map<String, Object> item = map("id", "TPL-" + (list.size() + 1), "version", 1,
                "name", name, "blockType", blockType, "status", "published", "updatedBy", c.displayName());
        list.add(0, item);
        line.put("templates", list);
        save(c, root, "knowledge.template.added", String.valueOf(item.get("id")), Map.of("name", name));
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
        Map<String, Object> root = db();
        Map<String, Object> line = ensureLine(root, productLine);
        List<Map<String, Object>> list = records(line.get("regionalTeams"));
        Map<String, Object> item = map("id", "RTM-" + (list.size() + 1), "version", 1,
                "region", region, "person", person, "roleTitle", roleTitle, "active", true);
        list.add(0, item);
        line.put("regionalTeams", list);
        save(c, root, "knowledge.regional_team.added", String.valueOf(item.get("id")), Map.of("region", region, "person", person));
        return item;
    }

    // DS-KNW-11: Readiness check & publish line version
    @Transactional
    public Map<String, Object> publishLineVersion(Caller c, String productLine, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-KNW-11");
        gate.role(c, "PLP");
        Map<String, Object> root = db();
        Map<String, Object> line = ensureLine(root, productLine);
        Map<String, Object> readiness = new LinkedHashMap<>(obj(line.get("readiness")));
        gate.version(ifMatch, readiness);
        int nextVer = num(readiness.get("version"), 1) + 1;
        readiness.put("version", nextVer);
        readiness.put("publishedTag", "v2027." + nextVer);
        readiness.put("status", "published");
        readiness.put("publishedBy", c.displayName());
        readiness.put("publishedAt", now());
        readiness.put("note", textOr(body.get("note"), "Published after readiness check"));
        line.put("readiness", readiness);
        save(c, root, "knowledge.line_version.published", lineName(productLine), Map.of("tag", readiness.get("publishedTag")));
        return readiness;
    }

    // DS-KNW-12: Library health issue resolution
    @Transactional
    public Map<String, Object> resolveHealthIssue(Caller c, String productLine, String issueId, String ifMatch) {
        gate.require(c, "DS-KNW-12");
        gate.role(c, "CED");
        Map<String, Object> root = db();
        Map<String, Object> line = ensureLine(root, productLine);
        List<Map<String, Object>> list = records(line.get("health"));
        Map<String, Object> item = find(list, issueId, "Library health issue not found.");
        gate.version(ifMatch, item);
        item.put("status", "resolved");
        item.put("resolvedBy", c.displayName());
        item.put("version", num(item.get("version"), 1) + 1);
        line.put("health", list);
        save(c, root, "knowledge.health.resolved", issueId, Map.of());
        return item;
    }

    // DS-KNW-13: Promote bid answers into library
    @Transactional
    public Map<String, Object> promoteBidAnswer(Caller c, String productLine, String promoId, String ifMatch) {
        gate.require(c, "DS-KNW-13");
        gate.role(c, "CED");
        Map<String, Object> root = db();
        Map<String, Object> line = ensureLine(root, productLine);
        List<Map<String, Object>> promos = records(line.get("bidPromotions"));
        Map<String, Object> promo = find(promos, promoId, "Bid promotion candidate not found.");
        gate.version(ifMatch, promo);
        promo.put("status", "promoted");
        promo.put("promotedBy", c.displayName());
        promo.put("promotedAt", now());
        promo.put("version", num(promo.get("version"), 1) + 1);
        line.put("bidPromotions", promos);

        List<Map<String, Object>> answers = records(line.get("answers"));
        answers.add(0, map("id", "ANS-" + (answers.size() + 1), "version", 1,
                "topic", promo.get("topic"), "category", "Promoted from " + promo.get("sourceBid"),
                "fit", "S", "canonicalText", promo.get("answerText"),
                "owner", c.displayName(), "updatedAt", now()));
        line.put("answers", answers);
        save(c, root, "knowledge.bid_answer.promoted", promoId, Map.of("sourceBid", promo.get("sourceBid")));
        return promo;
    }

    // --------------------------------------------------------------------- Seed & helpers
    private Map<String, Object> db() {
        return store.read(DOC, () -> {
            Map<String, Object> lines = new LinkedHashMap<>();
            lines.put(LINES.get(0), seedLine("iGCB / Wealth", "v2027.1"));
            lines.put(LINES.get(1), seedLine("iGTB / Corporate Liquidity", "v2027.1"));
            lines.put(LINES.get(2), seedLine("eMACH.ai Core", "v2027.1"));
            return map("annexures", List.of(
                    map("id", "ANX-1", "version", 1, "title", "Intellect Design Arena Corporate Profile 2027", "category", "Company Profile", "validUntil", "2027-12-31", "owner", "Elena Novak", "updatedAt", "2027-01-05T09:00:00Z", "status", "current"),
                    map("id", "ANX-2", "version", 1, "title", "ISO 27001 & SOC 2 Type II Attestation Pack", "category", "Certificate", "validUntil", "2027-09-30", "owner", "Li Wei", "updatedAt", "2027-01-06T11:00:00Z", "status", "current")),
                    "lines", lines);
        });
    }

    private static Map<String, Object> seedLine(String name, String tag) {
        return map(
                "uploads", List.of(
                        map("id", "UPL-1", "version", 1, "fileName", name.replaceAll("[^A-Za-z0-9]", "-") + "-Template.xlsx", "rowsAccepted", 48, "rowsRejected", 2, "status", "needs_fix", "uploadedBy", "Product Line Admin", "uploadedAt", "2027-01-08T10:00:00Z")),
                "releaseDiffs", List.of(
                        map("id", "DIF-1", "version", 1, "release", "R27.1", "summary", "Added automated CGT harvesting & joint trust workflow; 3 answers updated.", "impactedRooms", 2, "status", "pending_approval")),
                "journeys", List.of(
                        map("id", "JRN-1", "version", 1, "name", "High-Net-Worth Digital Onboarding", "opportunityType", "New Logo", "outcome", "Cut adviser onboarding from 11 days to 45 minutes with automated KYC.", "status", "published", "updatedBy", "Elena Novak", "updatedAt", "2027-01-07T09:00:00Z"),
                        map("id", "JRN-2", "version", 1, "name", "Discretionary Portfolio Rebalancing", "opportunityType", "Existing Account", "outcome", "Model drift alerts and bulk tax-aware rebalancing across 20k mandates.", "status", "published", "updatedBy", "Elena Novak", "updatedAt", "2027-01-07T09:30:00Z")),
                "features", List.of(
                        map("id", "FTR-1", "version", 1, "name", "Client Onboarding & Digital KYC", "kind", "platform", "weeks", 6, "releaseTag", "R27.1", "status", "active", "updatedBy", "Elena Novak"),
                        map("id", "FTR-2", "version", 1, "name", "Automated Tax-Loss Harvesting", "kind", "optional", "weeks", 4, "releaseTag", "R27.1", "status", "active", "updatedBy", "Elena Novak")),
                "answers", List.of(
                        map("id", "ANS-1", "version", 1, "topic", "UK GDPR & London Data Residency", "category", "Security", "fit", "S", "canonicalText", "All client PII and ledger records remain strictly within AWS eu-west-2 (London) with customer-managed KMS keys.", "owner", "Li Wei", "updatedAt", "2027-01-08T14:00:00Z"),
                        map("id", "ANS-2", "version", 1, "topic", "Multi-Currency Portfolio Valuation", "category", "Functional", "fit", "S", "canonicalText", "Real-time multi-currency valuation with configurable FX snap rates and historical lookback.", "owner", "Elena Novak", "updatedAt", "2027-01-08T14:30:00Z")),
                "proofs", List.of(
                        map("id", "PRF-1", "version", 1, "client", "Tier-1 UK Private Bank (Anonymised)", "headline", "42% faster RM onboarding and £14B migrated in 18 weeks.", "expiresAt", "2027-11-30", "consentStatus", "approved", "owner", "Elena Novak"),
                        map("id", "PRF-2", "version", 1, "client", "Nordic Wealth Group", "headline", "Cut compliance review cost by 31% in first 6 months.", "expiresAt", "2027-08-31", "consentStatus", "pending_legal", "owner", "Elena Novak")),
                "collateral", List.of(
                        map("id", "COL-1", "version", 1, "title", name + " Executive Overview Deck", "format", "PDF Deck", "audience", "Board & CIO", "updatedBy", "Elena Novak", "updatedAt", "2027-01-06T12:00:00Z")),
                "templates", List.of(
                        map("id", "TPL-1", "version", 1, "name", "UK Private Bank Flagship Room", "blockType", "Hero + Journeys + Feature Board + Hosting", "status", "published", "updatedBy", "Elena Novak")),
                "regionalTeams", List.of(
                        map("id", "RTM-1", "version", 1, "region", "UK", "person", "Sam Okafor", "roleTitle", "UK Wealth Sales Director", "active", true),
                        map("id", "RTM-2", "version", 1, "region", "UK", "person", "Asha Rao", "roleTitle", "Principal Functional Architect", "active", true)),
                "readiness", map("version", 1, "publishedTag", tag, "status", "ready_to_publish",
                        "checksPassed", 6, "checksTotal", 6, "note", "All mandatory journeys, features, security answers, and proof consents verified."),
                "health", List.of(
                        map("id", "HLT-1", "version", 1, "kind", "Expiring Proof", "item", "PRF-2 Nordic Wealth consent renewal due in 45 days", "severity", "medium", "status", "open"),
                        map("id", "HLT-2", "version", 1, "kind", "Unowned Answer", "item", "ANS-09 legacy FIX 4.4 connectivity note needs owner", "severity", "low", "status", "open")),
                "bidPromotions", List.of(
                        map("id", "PRM-1", "version", 1, "sourceBid", "BID-2027-001", "topic", "Joint Trust Account Beneficial Owners (up to 8)", "answerText", "Standard configuration supports up to 8 beneficial owners per trust account with full KYC audit trail.", "suggestedBy", "Asha Rao", "status", "pending")),
                "performance", List.of(
                        map("id", "PERF-1", "asset", "High-Net-Worth Digital Onboarding", "roomViews", 64, "rfpReuses", 11, "winRatePct", 68),
                        map("id", "PERF-2", "asset", "UK GDPR & London Data Residency", "roomViews", 49, "rfpReuses", 19, "winRatePct", 74)));
    }

    private String lineName(String raw) { return raw != null && LINES.contains(raw) ? raw : LINES.getFirst(); }
    private Map<String, Object> ensureLine(Map<String, Object> root, String productLine) {
        String key = lineName(productLine);
        Map<String, Object> lines = new LinkedHashMap<>(obj(root.get("lines")));
        Map<String, Object> line = new LinkedHashMap<>(obj(lines.get(key)));
        lines.put(key, line);
        root.put("lines", lines);
        return line;
    }
    private void save(Caller c, Map<String, Object> root, String action, String id, Map<String, ?> detail) {
        store.save(DOC, root);
        store.changed(c, action, "KNOWLEDGE", id, detail);
    }
    private String now() { return clock.instant().toString(); }
    private static void requireAnyRole(Caller c, Set<String> allowed, String msg) {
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
    @SuppressWarnings("unchecked") private static Map<String, Object> obj(Object o) { return o instanceof Map<?, ?> m ? (Map<String, Object>) m : new LinkedHashMap<>(); }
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
