package com.intellect.dealstudio.bid;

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
 * Extended formal RFP bid workflows: Ask an expert (DS-BID-06), Bid cockpit (DS-BID-08),
 * Technical/sizing/deviations (DS-BID-09), Pre-bid questions (DS-BID-10), Kit assembly (DS-BID-12),
 * and Post-submission clarifications (DS-BID-13).
 */
@Service
public class BidWorkbenchExtService {
    private static final String DOC = "bid-workbench-ext";
    private final WorkflowStore store;
    private final WorkflowGate gate;
    private final Clock clock;

    public BidWorkbenchExtService(WorkflowStore store, WorkflowGate gate, Clock clock) {
        this.store = store;
        this.gate = gate;
        this.clock = clock;
    }

    // --------------------------------------------------------------------- DS-BID-06 Ask an expert
    public Map<String, Object> listExpertQueries(Caller c, String bidRef) {
        Set<String> roles = gate.require(c, "DS-BID-06");
        Map<String, Object> bid = bidDoc(bidRef);
        return map("bidRef", bidRef, "items", records(bid.get("expertQueries")),
                "access", map("ask", roles.contains("FNL") || roles.contains("TEC"), "answer", roles.contains("CED")));
    }

    @Transactional
    public Map<String, Object> createExpertQuery(Caller c, String bidRef, Map<String, Object> body) {
        gate.require(c, "DS-BID-06");
        requireRole(c, Set.of("FNL", "TEC"), "Only functional or technical leads can route expert queries.");
        String lineRef = reqText(body, "lineRef", "Enter the requirement line reference.");
        String expert = reqText(body, "expertName", "Choose the specialist to route this question to.");
        String question = reqText(body, "question", "Write the question for the specialist.");
        Map<String, Object> root = db();
        Map<String, Object> bid = ensureBid(root, bidRef);
        List<Map<String, Object>> list = new ArrayList<>(records(bid.get("expertQueries")));
        Map<String, Object> item = map("id", "EXP-" + (list.size() + 101), "version", 1, "lineRef", lineRef,
                "expertName", expert, "question", question, "askedBy", c.displayName(),
                "askedAt", now(), "status", "open", "answer", "", "promoteToLibrary", false);
        list.add(0, item);
        bid.put("expertQueries", list);
        save(c, root, "bid.expert_query.created", bidRef, Map.of("queryId", item.get("id"), "lineRef", lineRef));
        return item;
    }

    @Transactional
    public Map<String, Object> answerExpertQuery(Caller c, String bidRef, String queryId, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-BID-06");
        gate.role(c, "CED");
        String answer = reqText(body, "answer", "Enter the specialist answer.");
        Map<String, Object> root = db();
        Map<String, Object> bid = ensureBid(root, bidRef);
        List<Map<String, Object>> list = new ArrayList<>(records(bid.get("expertQueries")));
        Map<String, Object> q = findById(list, queryId, "Expert query not found.");
        gate.version(ifMatch, q);
        q.put("answer", answer);
        q.put("answeredBy", c.displayName());
        q.put("answeredAt", now());
        q.put("promoteToLibrary", Boolean.TRUE.equals(body.get("promoteToLibrary")));
        q.put("status", "answered");
        q.put("version", num(q.get("version"), 1) + 1);
        bid.put("expertQueries", list);
        save(c, root, "bid.expert_query.answered", bidRef, Map.of("queryId", queryId));
        return q;
    }

    // --------------------------------------------------------------------- DS-BID-08 Bid cockpit
    public Map<String, Object> getCockpit(Caller c, String bidRef) {
        Set<String> roles = gate.require(c, "DS-BID-08");
        Map<String, Object> bid = bidDoc(bidRef);
        List<Map<String, Object>> sections = records(bid.get("sections"));
        int total = sections.stream().mapToInt(s -> num(s.get("totalLines"), 0)).sum();
        int approved = sections.stream().mapToInt(s -> num(s.get("approvedLines"), 0)).sum();
        int readinessPct = total == 0 ? 0 : Math.round((approved * 100f) / total);
        long openQueries = records(bid.get("expertQueries")).stream().filter(q -> "open".equals(q.get("status"))).count();
        long openPrebid = records(bid.get("prebidQuestions")).stream().filter(q -> !"answered".equals(q.get("status"))).count();
        long kitReady = records(bid.get("kitParts")).stream().filter(k -> "ready".equals(k.get("status"))).count();
        return map("bidRef", bidRef, "title", "Ashcombe & Hale UK Wealth Platform RFP",
                "dueAt", "2027-01-24T17:00:00Z", "readinessPct", readinessPct,
                "approvedLines", approved, "totalLines", total,
                "openExpertQueries", openQueries, "openPrebidQuestions", openPrebid,
                "kitPartsReady", kitReady, "kitPartsTotal", records(bid.get("kitParts")).size(),
                "sections", sections, "chases", records(bid.get("chases")),
                "access", map("chase", roles.contains("BID")));
    }

    @Transactional
    public Map<String, Object> chaseSection(Caller c, String bidRef, Map<String, Object> body) {
        gate.require(c, "DS-BID-08");
        gate.role(c, "BID");
        String sectionCode = reqText(body, "sectionCode", "Select a section to chase.");
        String note = reqText(body, "note", "Enter a short chase note.");
        Map<String, Object> root = db();
        Map<String, Object> bid = ensureBid(root, bidRef);
        List<Map<String, Object>> chases = new ArrayList<>(records(bid.get("chases")));
        Map<String, Object> entry = map("id", "CHS-" + (chases.size() + 1), "sectionCode", sectionCode,
                "note", note, "sentBy", c.displayName(), "sentAt", now());
        chases.add(0, entry);
        bid.put("chases", chases);
        save(c, root, "bid.cockpit.chased", bidRef, Map.of("sectionCode", sectionCode));
        return getCockpit(c, bidRef);
    }

    // --------------------------------------------------------------------- DS-BID-09 Technical, Sizing & Deviations
    public Map<String, Object> getDeliverables(Caller c, String bidRef) {
        Set<String> roles = gate.require(c, "DS-BID-09");
        Map<String, Object> bid = bidDoc(bidRef);
        return map("bidRef", bidRef,
                "technical", bid.get("technical"),
                "sizing", bid.get("sizing"),
                "deviations", records(bid.get("deviations")),
                "access", map("editTechnical", roles.contains("TEC"), "editSizing", roles.contains("SIZ"),
                        "editDeviations", roles.contains("LEG")));
    }

    @Transactional
    public Map<String, Object> updateTechnical(Caller c, String bidRef, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-BID-09");
        gate.role(c, "TEC");
        Map<String, Object> root = db();
        Map<String, Object> bid = ensureBid(root, bidRef);
        Map<String, Object> tech = new LinkedHashMap<>(obj(bid.get("technical")));
        gate.version(ifMatch, tech);
        tech.put("architectureSummary", reqText(body, "architectureSummary", "Enter the technical architecture summary."));
        tech.put("securityPosture", reqText(body, "securityPosture", "Enter the security and residency posture."));
        tech.put("status", textOr(body.get("status"), "draft"));
        tech.put("version", num(tech.get("version"), 1) + 1);
        tech.put("updatedBy", c.displayName());
        tech.put("updatedAt", now());
        bid.put("technical", tech);
        save(c, root, "bid.technical.updated", bidRef, Map.of("status", tech.get("status")));
        return getDeliverables(c, bidRef);
    }

    @Transactional
    public Map<String, Object> updateSizing(Caller c, String bidRef, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-BID-09");
        gate.role(c, "SIZ");
        Map<String, Object> root = db();
        Map<String, Object> bid = ensureBid(root, bidRef);
        Map<String, Object> sizing = new LinkedHashMap<>(obj(bid.get("sizing")));
        gate.version(ifMatch, sizing);
        int users = boundedInt(body.get("concurrentUsers"), "concurrentUsers", 10, 50000);
        int tps = boundedInt(body.get("peakTps"), "peakTps", 1, 10000);
        int storageTb = boundedInt(body.get("storageTb"), "storageTb", 1, 500);
        sizing.put("concurrentUsers", users);
        sizing.put("peakTps", tps);
        sizing.put("storageTb", storageTb);
        sizing.put("recommendedTier", users > 1000 || tps > 400 ? "Enterprise Active-Active HA" : "Dedicated UK Cloud HA");
        sizing.put("estimatedMonthlyInfraGbp", 4200 + users * 4 + tps * 12 + storageTb * 180);
        sizing.put("status", textOr(body.get("status"), "ready"));
        sizing.put("version", num(sizing.get("version"), 1) + 1);
        sizing.put("updatedBy", c.displayName());
        sizing.put("updatedAt", now());
        bid.put("sizing", sizing);
        save(c, root, "bid.sizing.updated", bidRef, Map.of("concurrentUsers", users, "peakTps", tps));
        return getDeliverables(c, bidRef);
    }

    @Transactional
    public Map<String, Object> addDeviation(Caller c, String bidRef, Map<String, Object> body) {
        gate.require(c, "DS-BID-09");
        gate.role(c, "LEG");
        String clause = reqText(body, "clause", "Enter the RFP clause reference.");
        String position = reqText(body, "position", "Enter Intellect's legal position or deviation.");
        String risk = textOr(body.get("risk"), "medium");
        Map<String, Object> root = db();
        Map<String, Object> bid = ensureBid(root, bidRef);
        List<Map<String, Object>> devs = new ArrayList<>(records(bid.get("deviations")));
        devs.add(0, map("id", "DEV-" + (devs.size() + 1), "clause", clause, "position", position,
                "risk", risk, "status", "logged", "author", c.displayName(), "loggedAt", now()));
        bid.put("deviations", devs);
        save(c, root, "bid.deviation.added", bidRef, Map.of("clause", clause));
        return getDeliverables(c, bidRef);
    }

    // --------------------------------------------------------------------- DS-BID-10 Pre-bid questions
    public Map<String, Object> listPrebidQuestions(Caller c, String bidRef) {
        Set<String> roles = gate.require(c, "DS-BID-10");
        Map<String, Object> bid = bidDoc(bidRef);
        return map("bidRef", bidRef, "items", records(bid.get("prebidQuestions")),
                "access", map("suggest", roles.contains("BID") || roles.contains("FNL"), "logAnswer", roles.contains("BID")));
    }

    @Transactional
    public Map<String, Object> createPrebidQuestion(Caller c, String bidRef, Map<String, Object> body) {
        gate.require(c, "DS-BID-10");
        requireRole(c, Set.of("BID", "FNL"), "Only bid managers and functional leads can add pre-bid questions.");
        String section = reqText(body, "section", "Enter the RFP section.");
        String question = reqText(body, "question", "Write the pre-bid question for the bank.");
        Map<String, Object> root = db();
        Map<String, Object> bid = ensureBid(root, bidRef);
        List<Map<String, Object>> list = new ArrayList<>(records(bid.get("prebidQuestions")));
        Map<String, Object> item = map("id", "PBQ-" + (list.size() + 1), "version", 1, "section", section,
                "question", question, "raisedBy", c.displayName(), "raisedAt", now(),
                "status", "submitted", "bankAnswer", "");
        list.add(0, item);
        bid.put("prebidQuestions", list);
        save(c, root, "bid.prebid_question.created", bidRef, Map.of("questionId", item.get("id")));
        return item;
    }

    @Transactional
    public Map<String, Object> logPrebidAnswer(Caller c, String bidRef, String qId, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-BID-10");
        gate.role(c, "BID");
        String answer = reqText(body, "bankAnswer", "Enter the bank's official response.");
        Map<String, Object> root = db();
        Map<String, Object> bid = ensureBid(root, bidRef);
        List<Map<String, Object>> list = new ArrayList<>(records(bid.get("prebidQuestions")));
        Map<String, Object> q = findById(list, qId, "Pre-bid question not found.");
        gate.version(ifMatch, q);
        q.put("bankAnswer", answer);
        q.put("status", "answered");
        q.put("answeredAt", now());
        q.put("version", num(q.get("version"), 1) + 1);
        bid.put("prebidQuestions", list);
        save(c, root, "bid.prebid_question.answered", bidRef, Map.of("questionId", qId));
        return q;
    }

    // --------------------------------------------------------------------- DS-BID-12 Kit assembly (8 parts)
    public Map<String, Object> getKit(Caller c, String bidRef) {
        Set<String> roles = gate.require(c, "DS-BID-12");
        Map<String, Object> bid = bidDoc(bidRef);
        return map("bidRef", bidRef, "parts", records(bid.get("kitParts")),
                "access", map("assemble", roles.contains("BID")));
    }

    @Transactional
    public Map<String, Object> updateKitPart(Caller c, String bidRef, String partId, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-BID-12");
        gate.role(c, "BID");
        Map<String, Object> root = db();
        Map<String, Object> bid = ensureBid(root, bidRef);
        List<Map<String, Object>> parts = new ArrayList<>(records(bid.get("kitParts")));
        Map<String, Object> part = findById(parts, partId, "Submission kit part not found.");
        gate.version(ifMatch, part);
        String status = textOr(body.get("status"), "ready");
        if (!Set.of("pending", "in_review", "ready").contains(status)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Choose pending, in_review, or ready.", "status");
        }
        part.put("status", status);
        if (body.containsKey("fileName")) part.put("fileName", text(body.get("fileName")).trim());
        part.put("updatedBy", c.displayName());
        part.put("updatedAt", now());
        part.put("version", num(part.get("version"), 1) + 1);
        bid.put("kitParts", parts);
        save(c, root, "bid.kit_part.updated", bidRef, Map.of("partId", partId, "status", status));
        return getKit(c, bidRef);
    }

    // --------------------------------------------------------------------- DS-BID-13 Post-submission clarifications
    public Map<String, Object> listClarifications(Caller c, String bidRef) {
        Set<String> roles = gate.require(c, "DS-BID-13");
        Map<String, Object> bid = bidDoc(bidRef);
        return map("bidRef", bidRef, "items", records(bid.get("clarifications")),
                "access", map("log", roles.contains("BID"), "answer", roles.contains("FNL"), "signoff", roles.contains("PRV")));
    }

    @Transactional
    public Map<String, Object> createClarification(Caller c, String bidRef, Map<String, Object> body) {
        gate.require(c, "DS-BID-13");
        gate.role(c, "BID");
        String lineRef = textOr(body.get("lineRef"), "General");
        String question = reqText(body, "question", "Enter the bank's clarification question.");
        boolean changesPromise = Boolean.TRUE.equals(body.get("changesPromise"));
        Map<String, Object> root = db();
        Map<String, Object> bid = ensureBid(root, bidRef);
        List<Map<String, Object>> list = new ArrayList<>(records(bid.get("clarifications")));
        Map<String, Object> item = map("id", "CLR-" + (list.size() + 1), "version", 1, "lineRef", lineRef,
                "question", question, "changesPromise", changesPromise, "answer", "",
                "status", "open", "loggedBy", c.displayName(), "loggedAt", now());
        list.add(0, item);
        bid.put("clarifications", list);
        save(c, root, "bid.clarification.logged", bidRef, Map.of("clarificationId", item.get("id")));
        return item;
    }

    @Transactional
    public Map<String, Object> answerClarification(Caller c, String bidRef, String cId, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-BID-13");
        gate.role(c, "FNL");
        String answer = reqText(body, "answer", "Write the clarification response.");
        Map<String, Object> root = db();
        Map<String, Object> bid = ensureBid(root, bidRef);
        List<Map<String, Object>> list = new ArrayList<>(records(bid.get("clarifications")));
        Map<String, Object> item = findById(list, cId, "Clarification not found.");
        gate.version(ifMatch, item);
        boolean changesPromise = Boolean.TRUE.equals(body.get("changesPromise")) || Boolean.TRUE.equals(item.get("changesPromise"));
        item.put("answer", answer);
        item.put("changesPromise", changesPromise);
        item.put("answeredBy", c.displayName());
        item.put("answeredAt", now());
        item.put("status", changesPromise ? "awaiting_signoff" : "answered");
        item.put("version", num(item.get("version"), 1) + 1);
        bid.put("clarifications", list);
        save(c, root, "bid.clarification.answered", bidRef, Map.of("clarificationId", cId));
        return item;
    }

    @Transactional
    public Map<String, Object> signoffClarification(Caller c, String bidRef, String cId, String ifMatch) {
        gate.require(c, "DS-BID-13");
        gate.role(c, "PRV");
        Map<String, Object> root = db();
        Map<String, Object> bid = ensureBid(root, bidRef);
        List<Map<String, Object>> list = new ArrayList<>(records(bid.get("clarifications")));
        Map<String, Object> item = findById(list, cId, "Clarification not found.");
        gate.version(ifMatch, item);
        if (!"awaiting_signoff".equals(item.get("status"))) {
            throw new ApiException(ErrorCode.LINE_STATE, "Only clarifications awaiting product sign-off can be signed off.");
        }
        item.put("status", "signed_off");
        item.put("signedOffBy", c.displayName());
        item.put("signedOffAt", now());
        item.put("version", num(item.get("version"), 1) + 1);
        bid.put("clarifications", list);
        save(c, root, "bid.clarification.signed_off", bidRef, Map.of("clarificationId", cId));
        return item;
    }

    // --------------------------------------------------------------------- Seed & helpers
    private Map<String, Object> db() {
        return store.read(DOC, () -> map("bids", new LinkedHashMap<>(Map.of("BID-2027-001", seedBid()))));
    }

    private Map<String, Object> bidDoc(String bidRef) {
        Map<String, Object> bids = obj(db().get("bids"));
        return bids.containsKey(bidRef) ? obj(bids.get(bidRef)) : seedBid();
    }

    private Map<String, Object> ensureBid(Map<String, Object> root, String bidRef) {
        Map<String, Object> bids = new LinkedHashMap<>(obj(root.get("bids")));
        Map<String, Object> bid = bids.containsKey(bidRef) ? new LinkedHashMap<>(obj(bids.get(bidRef))) : seedBid();
        bids.put(bidRef, bid);
        root.put("bids", bids);
        return bid;
    }

    private void save(Caller c, Map<String, Object> root, String action, String bidRef, Map<String, ?> detail) {
        store.save(DOC, root);
        store.changed(c, action, "BID", bidRef, detail);
    }

    private static Map<String, Object> seedBid() {
        return map(
                "sections", List.of(
                        map("code", "A", "name", "Client Onboarding & KYC", "owner", "Asha Rao", "totalLines", 12, "approvedLines", 11, "flaggedLines", 1),
                        map("code", "B", "name", "Discretionary Portfolio Management", "owner", "Asha Rao", "totalLines", 14, "approvedLines", 10, "flaggedLines", 2),
                        map("code", "C", "name", "Orders & Execution", "owner", "Asha Rao", "totalLines", 8, "approvedLines", 6, "flaggedLines", 1),
                        map("code", "D", "name", "Security, Residency & Cloud", "owner", "Li Wei", "totalLines", 10, "approvedLines", 9, "flaggedLines", 0)),
                "chases", List.of(
                        map("id", "CHS-1", "sectionCode", "B", "note", "Please confirm tax-lot rebalancing roadmap date before Friday sign-off.",
                                "sentBy", "Tom Hale", "sentAt", "2027-01-10T14:20:00Z")),
                "expertQueries", List.of(
                        map("id", "EXP-101", "version", 1, "lineRef", "B.09", "expertName", "Elena Novak (Product Library)",
                                "question", "Does R27.1 support automated CGT harvesting across joint accounts in the UK?",
                                "askedBy", "Asha Rao", "askedAt", "2027-01-10T10:15:00Z", "status", "open", "answer", "", "promoteToLibrary", false)),
                "technical", map("version", 1,
                        "architectureSummary", "Cloud-native microservices on Dedicated UK Cloud (London) with active-active Oracle HA and API gateway.",
                        "securityPosture", "ISO 27001, SOC 2 Type II, UK GDPR data residency locked to eu-west-2, TLS 1.3 + customer-managed KMS keys.",
                        "status", "draft", "updatedBy", "Li Wei", "updatedAt", "2027-01-10T11:00:00Z"),
                "sizing", map("version", 1, "concurrentUsers", 250, "peakTps", 120, "storageTb", 8,
                        "recommendedTier", "Dedicated UK Cloud HA", "estimatedMonthlyInfraGbp", 8080,
                        "status", "ready", "updatedBy", "Vikram Desai", "updatedAt", "2027-01-10T12:30:00Z"),
                "deviations", List.of(
                        map("id", "DEV-1", "clause", "MSA 14.2 — Liability Cap",
                                "position", "Propose capping indirect liability at 12 months' platform fees per Intellect standard UK template.",
                                "risk", "medium", "status", "logged", "author", "Nadia Al-Mansoor", "loggedAt", "2027-01-10T15:00:00Z")),
                "prebidQuestions", List.of(
                        map("id", "PBQ-1", "version", 1, "section", "Section 4 — Migration",
                                "question", "Will historical 7-year transaction ledgers be migrated in full or archived read-only?",
                                "raisedBy", "Asha Rao", "raisedAt", "2027-01-09T09:30:00Z", "status", "answered",
                                "bankAnswer", "Migrate 3 years live into operational tables; retain 4 prior years in read-only archive.",
                                "answeredAt", "2027-01-10T16:00:00Z")),
                "kitParts", List.of(
                        map("id", "KIT-1", "version", 1, "number", 1, "title", "Executive Summary & Cover Letter", "owner", "Sam Okafor", "status", "ready", "fileName", "01-Executive-Summary.pdf"),
                        map("id", "KIT-2", "version", 1, "number", 2, "title", "Functional Requirements Matrix", "owner", "Asha Rao", "status", "in_review", "fileName", "02-Functional-Matrix.xlsx"),
                        map("id", "KIT-3", "version", 1, "number", 3, "title", "Technical & Security Proposal", "owner", "Li Wei", "status", "ready", "fileName", "03-Technical-Architecture.pdf"),
                        map("id", "KIT-4", "version", 1, "number", 4, "title", "Infrastructure Sizing Workbook", "owner", "Vikram Desai", "status", "ready", "fileName", "04-Sizing-Workbook.xlsx"),
                        map("id", "KIT-5", "version", 1, "number", 5, "title", "Commercial & Pricing Schedule", "owner", "Sofia Costa", "status", "in_review", "fileName", "05-Commercial-Schedule.pdf"),
                        map("id", "KIT-6", "version", 1, "number", 6, "title", "Legal Deviations & MSA Markup", "owner", "Nadia Al-Mansoor", "status", "ready", "fileName", "06-Legal-Deviations.docx"),
                        map("id", "KIT-7", "version", 1, "number", 7, "title", "Corporate Annexures & CVs", "owner", "Tom Hale", "status", "ready", "fileName", "07-Corporate-Annexures.pdf"),
                        map("id", "KIT-8", "version", 1, "number", 8, "title", "Signed Compliance Declaration", "owner", "Tom Hale", "status", "pending", "fileName", "")),
                "clarifications", List.of(
                        map("id", "CLR-1", "version", 1, "lineRef", "A.19",
                                "question", "Please confirm whether joint trust accounts support 4+ beneficial owners without custom code.",
                                "changesPromise", true, "answer", "Confirmed: standard configuration supports up to 8 beneficial owners per trust account.",
                                "answeredBy", "Asha Rao", "answeredAt", "2027-01-11T08:00:00Z", "status", "awaiting_signoff",
                                "loggedBy", "Tom Hale", "loggedAt", "2027-01-10T17:45:00Z")));
    }

    private String now() { return clock.instant().toString(); }
    private static void requireRole(Caller c, Set<String> allowed, String msg) {
        if (c.roles().stream().noneMatch(allowed::contains)) throw new ApiException(ErrorCode.NO_PERMISSION, msg);
    }
    private static String reqText(Map<String, Object> b, String field, String msg) {
        String s = text(b.get(field)).trim();
        if (s.isEmpty()) throw new ApiException(ErrorCode.VAL_REQ, msg, field);
        return s;
    }
    private static int boundedInt(Object v, String field, int min, int max) {
        if (!(v instanceof Number n)) throw new ApiException(ErrorCode.VAL_RANGE, "Enter a valid number for " + field + ".", field);
        int i = n.intValue();
        if (i < min || i > max) throw new ApiException(ErrorCode.VAL_RANGE, field + " must be between " + min + " and " + max + ".", field);
        return i;
    }
    private static Map<String, Object> findById(List<Map<String, Object>> list, String id, String msg) {
        return list.stream().filter(x -> id.equals(x.get("id"))).findFirst()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, msg));
    }
    private static String text(Object o) { return o instanceof String s ? s : ""; }
    private static String textOr(Object o, String fallback) { String s = text(o).trim(); return s.isEmpty() ? fallback : s; }
    private static int num(Object o, int fallback) { return o instanceof Number n ? n.intValue() : fallback; }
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
