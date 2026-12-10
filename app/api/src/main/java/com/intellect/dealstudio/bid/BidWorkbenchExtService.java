package com.intellect.dealstudio.bid;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.bid.BidWorkbenchExtDao.Bid;
import com.intellect.dealstudio.bid.BidWorkbenchExtDao.Clarification;
import com.intellect.dealstudio.bid.BidWorkbenchExtDao.ExpertQuery;
import com.intellect.dealstudio.bid.BidWorkbenchExtDao.KitPart;
import com.intellect.dealstudio.bid.BidWorkbenchExtDao.PersonRef;
import com.intellect.dealstudio.bid.BidWorkbenchExtDao.PrebidQuestion;
import com.intellect.dealstudio.bid.BidWorkbenchExtDao.Workbench;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

/**
 * Extended formal RFP bid workflows: Ask an expert (DS-BID-06), Bid cockpit (DS-BID-08),
 * Technical/sizing/deviations (DS-BID-09), Pre-bid questions (DS-BID-10), Kit assembly (DS-BID-12),
 * and Post-submission clarifications (DS-BID-13).
 *
 * 9 Dec 2026: we moved this area off the "bid-workbench-ext" JSON document and onto the DS_BIDX_ tables, through
 * {@link BidWorkbenchExtDao}. The answers are the same, field for field. One document per area made every write
 * wait on one row lock, and nothing in it could be referenced or reported. Each change now locks only its own
 * record and checks its version column; creates lock the bid's workbench row so numbers stay in sequence.
 * We still call WorkflowStore for audit and outbox ({@code store.changed}) with the same action names.
 * A bid ref that is not a bid now answers NOT-FOUND, because rows must belong to a real bid. Before, any ref
 * showed a copy of the demo bid.
 */
@Service
public class BidWorkbenchExtService {
    private final BidWorkbenchExtDao dao;
    private final WorkflowStore store;
    private final WorkflowGate gate;
    private final Clock clock;

    public BidWorkbenchExtService(BidWorkbenchExtDao dao, WorkflowStore store, WorkflowGate gate, Clock clock) {
        this.dao = dao;
        this.store = store;
        this.gate = gate;
        this.clock = clock;
    }

    // --------------------------------------------------------------------- DS-BID-06 Ask an expert
    public Map<String, Object> listExpertQueries(Caller c, String bidRef) {
        Set<String> roles = gate.require(c, "DS-BID-06");
        Bid bid = bid(bidRef);
        List<Map<String, Object>> items = new ArrayList<>();
        dao.expertQueries(bid.bidId()).forEach(q -> items.add(view(q)));
        return map("bidRef", bidRef, "items", items,
                "access", map("ask", roles.contains("FNL") || roles.contains("TEC"), "answer", roles.contains("CED")));
    }

    @Transactional
    public Map<String, Object> createExpertQuery(Caller c, String bidRef, Map<String, Object> body) {
        gate.require(c, "DS-BID-06");
        requireRole(c, Set.of("FNL", "TEC"), "Only functional or technical leads can route expert queries.");
        String lineRef = limit(reqText(body, "lineRef", "Enter the requirement line reference."), "lineRef", 400);
        String expert = limit(reqText(body, "expertName", "Choose the specialist to route this question to."), "expertName", 400);
        String question = reqText(body, "question", "Write the question for the specialist.");
        Bid bid = bid(bidRef);
        dao.lockWorkbench(bid.bidId(), c.login());
        long id = dao.addExpertQuery(bid.bidId(), lineRef, dao.person(expert), question, me(c), now(), c.login());
        ExpertQuery q = dao.expertQuery(id).orElseThrow();
        store.changed(c, "bid.expert_query.created", "BID", bidRef, Map.of("queryId", q.ref(), "lineRef", lineRef));
        return view(q);
    }

    @Transactional
    public Map<String, Object> answerExpertQuery(Caller c, String bidRef, String queryId, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-BID-06");
        gate.role(c, "CED");
        String answer = reqText(body, "answer", "Enter the specialist answer.");
        Bid bid = bid(bidRef);
        ExpertQuery q = dao.lockExpertQuery(bid.bidId(), queryId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Expert query not found."));
        gate.version(ifMatch, map("version", q.version()));
        dao.answerExpertQuery(q.queryId(), q.version(), answer, me(c), now(),
                Boolean.TRUE.equals(body.get("promoteToLibrary")), c.login());
        store.changed(c, "bid.expert_query.answered", "BID", bidRef, Map.of("queryId", queryId));
        return view(dao.expertQuery(q.queryId()).orElseThrow());
    }

    // --------------------------------------------------------------------- DS-BID-08 Bid cockpit
    public Map<String, Object> getCockpit(Caller c, String bidRef) {
        Set<String> roles = gate.require(c, "DS-BID-08");
        Bid bid = bid(bidRef);
        long b = bid.bidId();
        Workbench wb = dao.workbench(b).orElse(new Workbench(null, null));
        List<Map<String, Object>> sections = new ArrayList<>();
        int total = 0;
        int approved = 0;
        for (var s : dao.sections(b)) {
            total += s.totalLines();
            approved += s.approvedLines();
            sections.add(map("code", s.code(), "name", s.name(), "owner", s.owner(), "totalLines", s.totalLines(),
                    "approvedLines", s.approvedLines(), "flaggedLines", s.flaggedLines()));
        }
        int readinessPct = total == 0 ? 0 : Math.round((approved * 100f) / total);
        List<Map<String, Object>> chases = new ArrayList<>();
        dao.chases(b).forEach(ch -> chases.add(map("id", ch.ref(), "sectionCode", ch.sectionCode(), "note", ch.note(),
                "sentBy", ch.sentBy(), "sentAt", iso(ch.sentAt()))));
        List<KitPart> kit = dao.kitParts(b);
        long kitReady = kit.stream().filter(k -> "ready".equals(k.status())).count();
        // A bid whose workbench has no cockpit title or due date of its own shows the bid's.
        return map("bidRef", bidRef, "title", wb.cockpitTitle() != null ? wb.cockpitTitle() : bid.title(),
                "dueAt", iso(wb.dueAt() != null ? wb.dueAt() : bid.dueAt()), "readinessPct", readinessPct,
                "approvedLines", approved, "totalLines", total,
                "openExpertQueries", dao.openExpertQueries(b), "openPrebidQuestions", dao.openPrebidQuestions(b),
                "kitPartsReady", kitReady, "kitPartsTotal", kit.size(),
                "sections", sections, "chases", chases,
                "access", map("chase", roles.contains("BID")));
    }

    @Transactional
    public Map<String, Object> chaseSection(Caller c, String bidRef, Map<String, Object> body) {
        gate.require(c, "DS-BID-08");
        gate.role(c, "BID");
        String sectionCode = limit(reqText(body, "sectionCode", "Select a section to chase."), "sectionCode", 400);
        String note = reqText(body, "note", "Enter a short chase note.");
        Bid bid = bid(bidRef);
        dao.lockWorkbench(bid.bidId(), c.login());
        dao.addChase(bid.bidId(), sectionCode, note, me(c), now(), c.login());
        store.changed(c, "bid.cockpit.chased", "BID", bidRef, Map.of("sectionCode", sectionCode));
        return getCockpit(c, bidRef);
    }

    // --------------------------------------------------------------------- DS-BID-09 Technical, Sizing & Deviations
    public Map<String, Object> getDeliverables(Caller c, String bidRef) {
        Set<String> roles = gate.require(c, "DS-BID-09");
        Bid bid = bid(bidRef);
        long b = bid.bidId();
        Map<String, Object> technical = dao.technical(b, false).map(t -> map("version", t.version(),
                "architectureSummary", t.architectureSummary(), "securityPosture", t.securityPosture(),
                "status", t.status(), "updatedBy", t.updatedBy(), "updatedAt", iso(t.updatedAt())))
                // 10-Dec-2026 write sweep: a bid with no outline yet came back null and the page failed on any bid but
                // the sample one. It is the empty version 1 that updateTechnical already treats it as.
                .orElse(map("version", 1, "architectureSummary", "", "securityPosture", "", "status", "not started"));
        Map<String, Object> sizing = dao.sizing(b, false).map(s -> map("version", s.version(),
                "concurrentUsers", s.concurrentUsers(), "peakTps", s.peakTps(), "storageTb", s.storageTb(),
                "recommendedTier", s.recommendedTier(), "estimatedMonthlyInfraGbp", s.estimatedMonthlyInfraGbp(),
                "status", s.status(), "updatedBy", s.updatedBy(), "updatedAt", iso(s.updatedAt())))
                .orElse(map("version", 1, "concurrentUsers", null, "peakTps", null, "storageTb", null,
                        "recommendedTier", "Not sized yet", "estimatedMonthlyInfraGbp", null, "status", "not started"));
        List<Map<String, Object>> deviations = new ArrayList<>();
        dao.deviations(b).forEach(d -> deviations.add(map("id", d.ref(), "clause", d.clause(), "position", d.position(),
                "risk", d.risk(), "status", d.status(), "author", d.author(), "loggedAt", iso(d.loggedAt()))));
        return map("bidRef", bidRef,
                "technical", technical,
                "sizing", sizing,
                "deviations", deviations,
                "access", map("editTechnical", roles.contains("TEC"), "editSizing", roles.contains("SIZ"),
                        "editDeviations", roles.contains("LEG")));
    }

    @Transactional
    public Map<String, Object> updateTechnical(Caller c, String bidRef, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-BID-09");
        gate.role(c, "TEC");
        Bid bid = bid(bidRef);
        var current = dao.technical(bid.bidId(), true);
        // A bid with no technical proposal yet counts as version 1, as an empty record always did.
        gate.version(ifMatch, current.map(t -> map("version", t.version())).orElse(map()));
        String summary = reqText(body, "architectureSummary", "Enter the technical architecture summary.");
        String posture = reqText(body, "securityPosture", "Enter the security and residency posture.");
        String status = limit(textOr(body.get("status"), "draft"), "status", 60);
        dao.saveTechnical(bid.bidId(), current.map(t -> (long) t.version()).orElse(0L), summary, posture, status,
                me(c), now(), c.login());
        store.changed(c, "bid.technical.updated", "BID", bidRef, Map.of("status", status));
        return getDeliverables(c, bidRef);
    }

    @Transactional
    public Map<String, Object> updateSizing(Caller c, String bidRef, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-BID-09");
        gate.role(c, "SIZ");
        Bid bid = bid(bidRef);
        var current = dao.sizing(bid.bidId(), true);
        gate.version(ifMatch, current.map(s -> map("version", s.version())).orElse(map()));
        int users = boundedInt(body.get("concurrentUsers"), "concurrentUsers", 10, 50000);
        int tps = boundedInt(body.get("peakTps"), "peakTps", 1, 10000);
        int storageTb = boundedInt(body.get("storageTb"), "storageTb", 1, 500);
        String tier = users > 1000 || tps > 400 ? "Enterprise Active-Active HA" : "Dedicated UK Cloud HA";
        int monthly = 4200 + users * 4 + tps * 12 + storageTb * 180;
        String status = limit(textOr(body.get("status"), "ready"), "status", 60);
        dao.saveSizing(bid.bidId(), current.map(s -> (long) s.version()).orElse(0L), users, tps, storageTb, tier,
                monthly, status, me(c), now(), c.login());
        store.changed(c, "bid.sizing.updated", "BID", bidRef, Map.of("concurrentUsers", users, "peakTps", tps));
        return getDeliverables(c, bidRef);
    }

    @Transactional
    public Map<String, Object> addDeviation(Caller c, String bidRef, Map<String, Object> body) {
        gate.require(c, "DS-BID-09");
        gate.role(c, "LEG");
        String clause = limit(reqText(body, "clause", "Enter the RFP clause reference."), "clause", 400);
        String position = reqText(body, "position", "Enter Intellect's legal position or deviation.");
        String risk = limit(textOr(body.get("risk"), "medium"), "risk", 60);
        Bid bid = bid(bidRef);
        dao.lockWorkbench(bid.bidId(), c.login());
        dao.addDeviation(bid.bidId(), clause, position, risk, me(c), now(), c.login());
        store.changed(c, "bid.deviation.added", "BID", bidRef, Map.of("clause", clause));
        return getDeliverables(c, bidRef);
    }

    // --------------------------------------------------------------------- DS-BID-10 Pre-bid questions
    public Map<String, Object> listPrebidQuestions(Caller c, String bidRef) {
        Set<String> roles = gate.require(c, "DS-BID-10");
        Bid bid = bid(bidRef);
        List<Map<String, Object>> items = new ArrayList<>();
        dao.prebidQuestions(bid.bidId()).forEach(q -> items.add(view(q)));
        return map("bidRef", bidRef, "items", items,
                "access", map("suggest", roles.contains("BID") || roles.contains("FNL"), "logAnswer", roles.contains("BID")));
    }

    @Transactional
    public Map<String, Object> createPrebidQuestion(Caller c, String bidRef, Map<String, Object> body) {
        gate.require(c, "DS-BID-10");
        requireRole(c, Set.of("BID", "FNL"), "Only bid managers and functional leads can add pre-bid questions.");
        String section = limit(reqText(body, "section", "Enter the RFP section."), "section", 400);
        String question = reqText(body, "question", "Write the pre-bid question for the bank.");
        Bid bid = bid(bidRef);
        dao.lockWorkbench(bid.bidId(), c.login());
        long id = dao.addPrebidQuestion(bid.bidId(), section, question, me(c), now(), c.login());
        PrebidQuestion q = dao.prebidQuestion(id).orElseThrow();
        store.changed(c, "bid.prebid_question.created", "BID", bidRef, Map.of("questionId", q.ref()));
        return view(q);
    }

    @Transactional
    public Map<String, Object> logPrebidAnswer(Caller c, String bidRef, String qId, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-BID-10");
        gate.role(c, "BID");
        String answer = reqText(body, "bankAnswer", "Enter the bank's official response.");
        Bid bid = bid(bidRef);
        PrebidQuestion q = dao.lockPrebidQuestion(bid.bidId(), qId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Pre-bid question not found."));
        gate.version(ifMatch, map("version", q.version()));
        dao.answerPrebidQuestion(q.questionId(), q.version(), answer, now(), c.login());
        store.changed(c, "bid.prebid_question.answered", "BID", bidRef, Map.of("questionId", qId));
        return view(dao.prebidQuestion(q.questionId()).orElseThrow());
    }

    // --------------------------------------------------------------------- DS-BID-12 Kit assembly (8 parts)
    public Map<String, Object> getKit(Caller c, String bidRef) {
        Set<String> roles = gate.require(c, "DS-BID-12");
        Bid bid = bid(bidRef);
        List<Map<String, Object>> parts = new ArrayList<>();
        for (KitPart k : dao.kitParts(bid.bidId())) {
            Map<String, Object> m = map("id", k.ref(), "version", k.version(), "number", k.number(), "title", k.title(),
                    "owner", k.owner(), "status", k.status(), "fileName", nz(k.fileName()));
            if (k.updatedAt() != null) {
                m.put("updatedBy", k.updatedBy());
                m.put("updatedAt", iso(k.updatedAt()));
            }
            parts.add(m);
        }
        return map("bidRef", bidRef, "parts", parts,
                "access", map("assemble", roles.contains("BID")));
    }

    @Transactional
    public Map<String, Object> updateKitPart(Caller c, String bidRef, String partId, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-BID-12");
        gate.role(c, "BID");
        Bid bid = bid(bidRef);
        KitPart part = dao.lockKitPart(bid.bidId(), partId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Submission kit part not found."));
        gate.version(ifMatch, map("version", part.version()));
        String status = textOr(body.get("status"), "ready");
        if (!Set.of("pending", "in_review", "ready").contains(status)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Choose pending, in_review, or ready.", "status");
        }
        String fileName = body.containsKey("fileName") ? limit(text(body.get("fileName")).trim(), "fileName", 400)
                : part.fileName();
        dao.updateKitPart(part.partId(), part.version(), status, fileName, me(c), now(), c.login());
        store.changed(c, "bid.kit_part.updated", "BID", bidRef, Map.of("partId", partId, "status", status));
        return getKit(c, bidRef);
    }

    // --------------------------------------------------------------------- DS-BID-13 Post-submission clarifications
    public Map<String, Object> listClarifications(Caller c, String bidRef) {
        Set<String> roles = gate.require(c, "DS-BID-13");
        Bid bid = bid(bidRef);
        List<Map<String, Object>> items = new ArrayList<>();
        dao.clarifications(bid.bidId()).forEach(x -> items.add(view(x)));
        return map("bidRef", bidRef, "items", items,
                "access", map("log", roles.contains("BID"), "answer", roles.contains("FNL"), "signoff", roles.contains("PRV")));
    }

    @Transactional
    public Map<String, Object> createClarification(Caller c, String bidRef, Map<String, Object> body) {
        gate.require(c, "DS-BID-13");
        gate.role(c, "BID");
        String lineRef = limit(textOr(body.get("lineRef"), "General"), "lineRef", 400);
        String question = reqText(body, "question", "Enter the bank's clarification question.");
        boolean changesPromise = Boolean.TRUE.equals(body.get("changesPromise"));
        Bid bid = bid(bidRef);
        dao.lockWorkbench(bid.bidId(), c.login());
        long id = dao.addClarification(bid.bidId(), lineRef, question, changesPromise, me(c), now(), c.login());
        Clarification item = dao.clarification(id).orElseThrow();
        store.changed(c, "bid.clarification.logged", "BID", bidRef, Map.of("clarificationId", item.ref()));
        return view(item);
    }

    @Transactional
    public Map<String, Object> answerClarification(Caller c, String bidRef, String cId, String ifMatch, Map<String, Object> body) {
        gate.require(c, "DS-BID-13");
        gate.role(c, "FNL");
        String answer = reqText(body, "answer", "Write the clarification response.");
        Bid bid = bid(bidRef);
        Clarification item = dao.lockClarification(bid.bidId(), cId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Clarification not found."));
        gate.version(ifMatch, map("version", item.version()));
        boolean changesPromise = Boolean.TRUE.equals(body.get("changesPromise")) || item.changesPromise();
        dao.answerClarification(item.clarificationId(), item.version(), answer, changesPromise,
                changesPromise ? "awaiting_signoff" : "answered", me(c), now(), c.login());
        store.changed(c, "bid.clarification.answered", "BID", bidRef, Map.of("clarificationId", cId));
        return view(dao.clarification(item.clarificationId()).orElseThrow());
    }

    @Transactional
    public Map<String, Object> signoffClarification(Caller c, String bidRef, String cId, String ifMatch) {
        gate.require(c, "DS-BID-13");
        gate.role(c, "PRV");
        Bid bid = bid(bidRef);
        Clarification item = dao.lockClarification(bid.bidId(), cId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Clarification not found."));
        gate.version(ifMatch, map("version", item.version()));
        if (!"awaiting_signoff".equals(item.status())) {
            throw new ApiException(ErrorCode.LINE_STATE, "Only clarifications awaiting product sign-off can be signed off.");
        }
        dao.signOffClarification(item.clarificationId(), item.version(), me(c), now(), c.login());
        store.changed(c, "bid.clarification.signed_off", "BID", bidRef, Map.of("clarificationId", cId));
        return view(dao.clarification(item.clarificationId()).orElseThrow());
    }

    // --------------------------------------------------------------------- record views, keys in the order the screens have always had
    private static Map<String, Object> view(ExpertQuery q) {
        Map<String, Object> m = map("id", q.ref(), "version", q.version(), "lineRef", q.lineRef(),
                "expertName", q.expertName(), "question", q.question(), "askedBy", q.askedBy(),
                "askedAt", iso(q.askedAt()), "status", q.status(), "answer", nz(q.answer()),
                "promoteToLibrary", q.promoteToLibrary());
        if (q.answeredAt() != null) {
            m.put("answeredBy", q.answeredBy());
            m.put("answeredAt", iso(q.answeredAt()));
        }
        return m;
    }

    private static Map<String, Object> view(PrebidQuestion q) {
        Map<String, Object> m = map("id", q.ref(), "version", q.version(), "section", q.section(),
                "question", q.question(), "raisedBy", q.raisedBy(), "raisedAt", iso(q.raisedAt()),
                "status", q.status(), "bankAnswer", nz(q.bankAnswer()));
        if (q.answeredAt() != null) m.put("answeredAt", iso(q.answeredAt()));
        return m;
    }

    private static Map<String, Object> view(Clarification x) {
        Map<String, Object> m = map("id", x.ref(), "version", x.version(), "lineRef", x.lineRef(),
                "question", x.question(), "changesPromise", x.changesPromise(), "answer", nz(x.answer()));
        if (x.answeredAt() != null) {
            m.put("answeredBy", x.answeredBy());
            m.put("answeredAt", iso(x.answeredAt()));
        }
        m.put("status", x.status());
        m.put("loggedBy", x.loggedBy());
        m.put("loggedAt", iso(x.loggedAt()));
        if (x.signedOffAt() != null) {
            m.put("signedOffBy", x.signedOffBy());
            m.put("signedOffAt", iso(x.signedOffAt()));
        }
        return m;
    }

    // --------------------------------------------------------------------- helpers
    /** The bid by its public ref, resolved the way BidDao does. Rows can only belong to a real bid. */
    private Bid bid(String bidRef) {
        return dao.bid(bidRef).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no bid " + bidRef + "."));
    }

    private PersonRef me(Caller c) {
        return dao.caller(c.userId(), c.displayName());
    }

    /** To the microsecond, which is what a TIMESTAMP column keeps, so a saved time reads back as written. */
    private Instant now() { return clock.instant().truncatedTo(ChronoUnit.MICROS); }
    private static String iso(Instant i) { return i == null ? null : i.toString(); }
    private static String nz(String s) { return s == null ? "" : s; }
    private static String limit(String s, String field, int max) {
        if (s.length() > max) throw new ApiException(ErrorCode.VAL_RANGE, "Keep this under " + max + " characters.", field);
        return s;
    }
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
    private static String text(Object o) { return o instanceof String s ? s : ""; }
    private static String textOr(Object o, String fallback) { String s = text(o).trim(); return s.isEmpty() ? fallback : s; }
    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put(String.valueOf(kv[i]), kv[i + 1]);
        return m;
    }
}
