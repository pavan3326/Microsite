package com.intellect.dealstudio.submission;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.BooleanSupplier;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.bid.BidDao;
import com.intellect.dealstudio.bid.BidDao.BidRow;
import com.intellect.dealstudio.bid.BidDao.LineRow;
import com.intellect.dealstudio.bid.BidDao.ScaleCode;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldAccess;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.config.FieldPolicyService.Refusal;
import com.intellect.dealstudio.config.RecordRelation;
import com.intellect.dealstudio.iam.AccessService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.IamDao;
import com.intellect.dealstudio.iam.ScopedRecord;
import com.intellect.dealstudio.jobs.OutboxService;

/**
 * DS-BID-11, the submission check and read as the bank (SC-D21), and the export and lock (SC-D23).
 *
 * <p>Who does what (screen policy): the bid manager runs the check, reads as the bank and exports; the final approver
 * gives the final sign-off (Approve or Return with a note); the seller reads what still blocks submission. Each
 * request passes the three access checks for the bid, then the screen check for DS-BID-11, then the field policy.
 *
 * <p>Approve locks every line (state Locked), marks the bid submitted and raises {@code bid.submission_checked} and
 * {@code bid.submitted}, in one transaction. From then on every write to the bid's lines is refused with BID-LOCKED.
 */
@Service
public class SubmissionService {

    static final String SCREEN = "DS-BID-11";
    static final String SCREEN_WORKBENCH = "DS-BID-04";
    static final String SCREEN_GRID = "DS-BID-07";
    static final String FIELD_BLOCKERS = "blockingLinesByHolder";
    static final String FIELD_SIGNOFF = "finalSignOff";

    private final BidDao bids;
    private final SubmissionDao dao;
    private final IamDao iam;
    private final AccessService access;
    private final FieldPolicyService policy;
    private final AuditService audit;
    private final OutboxService outbox;
    private final ObjectMapper json;
    private final Clock clock;

    public SubmissionService(BidDao bids, SubmissionDao dao, IamDao iam, AccessService access, FieldPolicyService policy,
                             AuditService audit, OutboxService outbox, ObjectMapper json, Clock clock) {
        this.bids = bids;
        this.dao = dao;
        this.iam = iam;
        this.access = access;
        this.policy = policy;
        this.audit = audit;
        this.outbox = outbox;
        this.json = json;
        this.clock = clock;
    }

    /** A bid opened on DS-BID-11 for one person. */
    record Opened(BidRow bid, Set<String> roles, ScopedRecord rec, BooleanSupplier team, Map<String, FieldAccess> fa) {
    }

    // ================================================================== the check

    @Transactional(readOnly = true)
    public Map<String, Object> summary(Caller c, String bidRef) {
        return summaryOf(c, open(c, bidRef));
    }

    private Map<String, Object> summaryOf(Caller c, Opened o) {
        BidRow b = o.bid();
        List<LineRow> lines = bids.lines(b.bidId());
        SubmissionCheck.Result r = SubmissionCheck.run(lines, b.totalLines());
        Map<String, String> fitToCode = bids.scaleFits(b.scaleId());
        Map<String, ScaleCode> codes = codes(b);

        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ref", b.bidRef());
        m.put("title", b.title());
        m.put("status", b.status().toLowerCase());
        m.put("version", b.version());
        if (b.dueAt() != null) {
            m.put("dueAt", b.dueAt().toString());
        }
        m.put("ready", r.ready());
        m.put("progress", SubmissionCheck.map("total", r.total(), "loaded", r.loaded(), "notLoaded", r.notLoaded(),
                "approved", r.approved(), "signoff", r.signoff(), "returned", r.returned(), "inWork", r.inWork()));
        // The bank's score comes from our fits, which only roles that read our answers see.
        if (readsAnswers(o.roles())) {
            m.put("score", SubmissionCheck.score(lines, fitToCode, codes));
        }
        List<Map<String, Object>> checks = new ArrayList<>();
        for (SubmissionCheck.Check ch : r.checks()) {
            checks.add(SubmissionCheck.map("code", ch.code(), "ok", ch.ok(), "count", ch.count(), "lines", ch.lines()));
        }
        m.put("checks", checks);
        if (o.fa().containsKey(FIELD_BLOCKERS)) {
            m.put(FIELD_BLOCKERS, SubmissionCheck.byHolder(r.blockers()));
        }
        Map<String, FieldAccess> grid = FieldPolicyService.resolve(policy.rules(SCREEN_GRID, "totals"), o.roles(),
                RecordRelation.NONE);
        if (grid.containsKey("daysAndMoneyByFit")) {
            m.put("exposure", SubmissionCheck.exposure(lines, b.dayRate(), b.dayRateCcy()));
        }
        if (o.fa().containsKey(FIELD_SIGNOFF)) {
            List<Map<String, Object>> history = dao.decisions(b.bidId()).stream().map(SubmissionService::decisionView)
                    .toList();
            m.put(FIELD_SIGNOFF, SubmissionCheck.map("finalApprover", b.finalApprover() == null ? null
                    : SubmissionCheck.map("login", b.finalApprover().login(), "name", b.finalApprover().name()),
                    "latest", history.isEmpty() ? null : history.get(0), "history", history));
        }
        m.put("actions", actions(c, o, r));
        Map<String, String> accessOut = new LinkedHashMap<>();
        o.fa().forEach((k, a) -> accessOut.put(k, a.name().toLowerCase()));
        m.put("access", accessOut);
        return m;
    }

    private Map<String, Object> actions(Caller c, Opened o, SubmissionCheck.Result r) {
        BidRow b = o.bid();
        String decide = whyNotDecide(c, o);
        String approveWhy = decide != null ? decide : r.ready() ? null : notReady(r);
        boolean submitter = access.decide(c, "BID_SUBMIT", o.rec(), o.team()).allowed()
                || access.decide(c, "BID_FINAL_SIGNOFF", o.rec(), o.team()).allowed();
        String exportWhy = !submitted(b)
                ? "We export the response once the final approver signs it off."
                : submitter ? null : "The bid manager or the final approver exports the response.";
        String bankWhy = readsAnswers(o.roles()) ? null : "Reading as the bank shows our answers, which your role does not see.";
        return SubmissionCheck.map(
                "approve", SubmissionCheck.map("ok", approveWhy == null, "reason", approveWhy),
                "return", SubmissionCheck.map("ok", decide == null, "reason", decide),
                "export", SubmissionCheck.map("ok", exportWhy == null, "reason", exportWhy),
                "bankView", SubmissionCheck.map("ok", bankWhy == null, "reason", bankWhy));
    }

    /** Why this person may not give the final sign-off now; null when they may. */
    private String whyNotDecide(Caller c, Opened o) {
        BidRow b = o.bid();
        if (o.fa().get(FIELD_SIGNOFF) != FieldAccess.EDIT
                || !access.decide(c, "BID_FINAL_SIGNOFF", o.rec(), o.team()).allowed()) {
            return "The final approver signs off the response.";
        }
        if (b.finalApprover() != null && b.finalApprover().userId() != c.userId()) {
            return "Only " + b.finalApprover().name() + ", the final approver on this bid, signs off the response.";
        }
        if (!"OPEN".equals(b.status())) {
            return "The response is " + b.status().toLowerCase() + ". There is nothing left to sign off.";
        }
        return null;
    }

    private static String notReady(SubmissionCheck.Result r) {
        int open = r.loaded() - r.approved();
        if (open > 0) {
            return open == 1 ? "1 line is not approved yet." : open + " lines are not approved yet.";
        }
        if (r.notLoaded() > 0) {
            return r.notLoaded() == 1 ? "1 line of the RFP is not loaded yet." : r.notLoaded() + " lines of the RFP are not loaded yet.";
        }
        return ALL_CHECKS;
    }

    private static final String ALL_CHECKS = "Every check must pass before the final sign-off.";

    // ================================================================== read as the bank

    /**
     * Our answers in the bank's own codes and scores, section by section, exactly what the bank receives. No owners,
     * costs, confidence or notes. Only people who read our answers on the workbench may open it.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> bankView(Caller c, String bidRef) {
        Opened o = open(c, bidRef);
        if (!readsAnswers(o.roles())) {
            throw new ApiException(ErrorCode.SCREEN_NOT_ALLOWED,
                    "Reading as the bank shows our answers, which your role does not see.");
        }
        BidRow b = o.bid();
        Map<String, String> fitToCode = bids.scaleFits(b.scaleId());
        Map<String, ScaleCode> codes = codes(b);
        List<LineRow> lines = bids.lines(b.bidId());
        Map<String, List<Map<String, Object>>> bySection = new LinkedHashMap<>();
        int approved = 0;
        for (LineRow l : lines) {
            boolean done = SubmissionCheck.DONE.contains(l.status());
            if (done) {
                approved++;
            }
            String code = l.fit() == null ? null : fitToCode.get(l.fit());
            ScaleCode sc = code == null ? null : codes.get(code);
            String warn = l.flags().contains("NAME") ? "name" : l.flags().contains("CLAIM") ? "claim" : null;
            String mark = "name".equals(warn) ? l.nameFound() : "claim".equals(warn) ? l.claimSays() : null;
            bySection.computeIfAbsent(l.sectionCode(), k -> new ArrayList<>()).add(SubmissionCheck.map(
                    "ref", l.ref(), "priority", l.priority(), "requirement", l.requirement(), "bankCode", code,
                    "codeLabel", sc == null ? null : sc.label(), "score", sc == null ? null : sc.score(),
                    "answer", l.answer(), "approved", done, "warning", warn, "mark", mark));
        }
        List<Map<String, Object>> sections = new ArrayList<>();
        for (BidDao.SectionRow s : bids.sections(b.bidId())) {
            List<Map<String, Object>> ls = bySection.getOrDefault(s.code(), List.of());
            sections.add(SubmissionCheck.map("code", s.code(), "name", s.name(), "totalLines", s.totalLines(),
                    "lines", ls));
        }
        List<Map<String, Object>> scale = new ArrayList<>();
        codes.values().forEach(sc -> scale.add(SubmissionCheck.map("code", sc.bankCode(), "label", sc.label(),
                "score", sc.score())));
        return SubmissionCheck.map("ref", b.bidRef(), "bank", b.accountName(), "scale", b.scaleName(),
                "status", b.status().toLowerCase(), "loaded", lines.size(), "approved", approved,
                "totalLines", b.totalLines(), "codes", scale, "sections", sections);
    }

    // ================================================================== the final sign-off

    /**
     * Approve: every check must pass. Locks every line, marks the bid submitted and raises bid.submission_checked and
     * bid.submitted. Return: a note is required; the bid stays open and the bid manager sees the note.
     */
    @Transactional
    public Map<String, Object> decide(Caller c, String bidRef, String decision, String noteRaw) {
        Opened o = open(c, bidRef);
        BidRow b = o.bid();
        Refusal refusal = FieldPolicyService.firstRefusal(List.of(FIELD_SIGNOFF), o.fa());
        if (refusal != null) {
            throw new ApiException(refusal.code(), "The final approver signs off the response.", FIELD_SIGNOFF)
                    .audited(new AuditService.Entry(c.login(), "field.write.refused", "bid", b.bidRef(), b.buCode(),
                            "PRODUCT_LINE", b.productLine(), Map.of("field", FIELD_SIGNOFF, "code", refusal.code().code(),
                                    "screen", SCREEN, "roles", new TreeSet<>(o.roles()))));
        }
        access.require(c, "BID_FINAL_SIGNOFF", o.rec(), o.team());
        if (b.finalApprover() != null && b.finalApprover().userId() != c.userId()) {
            throw new ApiException(ErrorCode.SUBMISSION_APPROVER,
                    "Only " + b.finalApprover().name() + ", the final approver on this bid, signs off the response.");
        }
        if (!"OPEN".equals(b.status())) {
            throw locked(b);
        }
        String note = text(noteRaw);
        boolean approve = "APPROVE".equals(decision);
        if (!approve && note == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Add a short note so the bid manager knows what to fix.", "note");
        }

        // Hold the bid row: two final decisions cannot cross, and the check below reads what we lock.
        if (!"OPEN".equals(dao.lockBidRow(b.bidId()))) {
            throw locked(b);
        }
        List<LineRow> lines = bids.lines(b.bidId());
        SubmissionCheck.Result r = SubmissionCheck.run(lines, b.totalLines());
        Instant now = clock.instant();
        Map<String, Object> summary = checkSummary(r);
        String id = b.bidRef();
        Integer locked = null;
        if (approve) {
            if (!r.ready()) {
                String why = notReady(r);
                throw new ApiException(ErrorCode.SUBMISSION_NOT_READY,
                        why.equals(ALL_CHECKS) ? why : why + " " + ALL_CHECKS);
            }
            locked = dao.lockLines(b.bidId(), now, c.login());
            if (locked != r.loaded()) {
                // A line changed between the check and the lock. Roll everything back; the approver runs it again.
                throw new ApiException(ErrorCode.SUBMISSION_NOT_READY,
                        "A line changed while we were locking the response. Open the check again.");
            }
            if (dao.markSubmitted(b.bidId(), b.version(), c.login()) == 0) {
                throw new ApiException(ErrorCode.VERSION_STALE,
                        "Someone changed this bid since you opened it. Open the check again.", "version");
            }
        } else {
            dao.bumpBidVersion(b.bidId(), c.login());
        }
        dao.insertDecision(b.bidId(), decision, note, c.userId(), now, locked, write(summary), b.buCode(),
                b.productLine(), c.login());

        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("decision", decision.toLowerCase());
        if (note != null) {
            detail.put("note", note);
        }
        detail.put("check", summary);
        if (locked != null) {
            detail.put("linesLocked", locked);
            detail.put("status", Map.of("from", "open", "to", "submitted"));
        }
        audit.record(new AuditService.Entry(c.login(), approve ? "bid.submitted" : "bid.submission.returned", "bid", id,
                b.buCode(), "PRODUCT_LINE", b.productLine(), detail));
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("bid", id);
        payload.put("by", c.login());
        payload.putAll(detail);
        outbox.publish("bid.submission_checked", "bid", id, payload);
        if (approve) {
            outbox.publish("bid.submitted", "bid", id, payload);
        }
        return summaryOf(c, open(c, bidRef));
    }

    // ================================================================== export

    /** The exported file and its name. */
    public record Export(byte[] bytes, String fileName, boolean bankLayout) {
    }

    /**
     * The response in the bank's own spreadsheet layout. Only once the final approver has signed off (the lines are
     * locked), so what leaves is exactly what was signed. Audited as bid.exported.
     */
    @Transactional
    public Export export(Caller c, String bidRef) {
        Opened o = open(c, bidRef);
        BidRow b = o.bid();
        if (!access.decide(c, "BID_SUBMIT", o.rec(), o.team()).allowed()
                && !access.decide(c, "BID_FINAL_SIGNOFF", o.rec(), o.team()).allowed()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "The bid manager or the final approver exports the response.");
        }
        if (!submitted(b)) {
            throw new ApiException(ErrorCode.SUBMISSION_NOT_READY,
                    "We export the response once the final approver signs it off. Until then, read it as the bank.");
        }
        Map<String, String> fitToCode = bids.scaleFits(b.scaleId());
        Map<String, ScaleCode> codes = codes(b);
        List<ResponseWorkbook.Answer> answers = new ArrayList<>();
        for (LineRow l : bids.lines(b.bidId())) {
            String code = l.fit() == null ? null : fitToCode.get(l.fit());
            ScaleCode sc = code == null ? null : codes.get(code);
            BigDecimal score = sc == null ? null : sc.score();
            answers.add(new ResponseWorkbook.Answer(l.ref(), l.sectionName(), l.priority(), l.requirement(), code, score,
                    l.answer()));
        }
        SubmissionDao.SourceFile src = dao.committedImport(b.bidId()).orElse(null);
        ResponseWorkbook.Result wb = ResponseWorkbook.write(src, src == null ? List.of() : dao.committedRows(b.bidId()),
                answers);
        audit.record(new AuditService.Entry(c.login(), "bid.exported", "bid", b.bidRef(), b.buCode(), "PRODUCT_LINE",
                b.productLine(), Map.of("lines", answers.size(), "bankLayout", wb.bankLayout(), "bytes", wb.bytes().length)));
        String base = src != null && wb.bankLayout() ? stripExt(src.fileName()) + " - our response" : b.bidRef() + " response";
        return new Export(wb.bytes(), safeName(base) + ext(src, wb), wb.bankLayout());
    }

    // ================================================================== plumbing

    private Opened open(Caller c, String bidRef) {
        BidRow b = bids.bid(bidRef).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no bid " + bidRef + "."));
        ScopedRecord rec = new ScopedRecord(b.buCode(), b.productLine(), b.regionCode(), b.oppType(), null);
        Boolean[] memo = new Boolean[1];
        BooleanSupplier team = () -> memo[0] != null ? memo[0] : (memo[0] = iam.onBidTeam(b.bidId(), c.userId()));
        access.require(c, "BID_READ", rec, team);
        Set<String> roles = access.rolesOn(c, rec, team);
        policy.requireScreen(SCREEN, roles);
        Map<String, FieldAccess> fa = FieldPolicyService.resolve(policy.rules(SCREEN, "check"), roles, RecordRelation.NONE);
        return new Opened(b, roles, rec, team, fa);
    }

    /** True when one of the roles opens the workbench, where our answers are read. */
    private boolean readsAnswers(Set<String> roles) {
        try {
            policy.requireAnyScreen(List.of(SCREEN_WORKBENCH), roles);
            return true;
        } catch (ApiException e) {
            return false;
        }
    }

    private Map<String, ScaleCode> codes(BidRow b) {
        return bids.scaleCodes(b.scaleId()).stream()
                .collect(Collectors.toMap(ScaleCode::bankCode, s -> s, (x, y) -> x, LinkedHashMap::new));
    }

    private static Map<String, Object> decisionView(SubmissionDao.Decision d) {
        return SubmissionCheck.map("decision", d.decision().toLowerCase(), "note", d.note(),
                "by", SubmissionCheck.map("login", d.byLogin(), "name", d.byName()), "at", d.at().toString(),
                "linesLocked", d.linesLocked());
    }

    private static Map<String, Object> checkSummary(SubmissionCheck.Result r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ready", r.ready());
        m.put("loaded", r.loaded());
        m.put("approved", r.approved());
        m.put("notLoaded", r.notLoaded());
        Map<String, Integer> failing = new LinkedHashMap<>();
        r.checks().stream().filter(ch -> !ch.ok()).forEach(ch -> failing.put(ch.code(), ch.count()));
        m.put("failing", failing);
        return m;
    }

    private String write(Object o) {
        try {
            return json.writeValueAsString(o);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Signed off: the only states in which the response may leave. */
    private static boolean submitted(BidRow b) {
        return "SUBMITTED".equals(b.status()) || "LOCKED".equals(b.status());
    }

    private static ApiException locked(BidRow b) {
        return new ApiException(ErrorCode.BID_LOCKED,
                "This bid is " + b.status().toLowerCase() + ". The response is locked and can no longer change.");
    }

    private static String text(String s) {
        if (s == null) {
            return null;
        }
        String t = s.strip();
        if (t.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 2000) {
            throw new ApiException(ErrorCode.VAL_RANGE, "The note is too long. Shorten it and try again.", "note");
        }
        return t.isEmpty() ? null : t;
    }

    /** The bank's file kept its own format: an .xls stays .xls. */
    private static String ext(SubmissionDao.SourceFile src, ResponseWorkbook.Result wb) {
        return wb.bankLayout() && src != null && "XLS".equals(src.kind()) ? ".xls" : ".xlsx";
    }

    private static String stripExt(String name) {
        int dot = name.lastIndexOf('.');
        return dot > 0 ? name.substring(0, dot) : name;
    }

    private static String safeName(String s) {
        String t = s.replaceAll("[\\\\/:*?\"<>|\\r\\n]+", " ").strip();
        return t.isEmpty() ? "response" : t.length() > 120 ? t.substring(0, 120) : t;
    }
}
