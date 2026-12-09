package com.intellect.dealstudio.bid;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BooleanSupplier;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.bid.BidDao.BidRow;
import com.intellect.dealstudio.bid.BidDao.LineRow;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.iam.AccessService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.IamDao;
import com.intellect.dealstudio.iam.ScopedRecord;
import com.intellect.dealstudio.jobs.OutboxService;

/**
 * Line actions the requirements workbench asked for on top of the single-line ones (slice 1, 8 Dec 2026):
 * <ul>
 * <li><b>Bulk approve</b>: the same approval rule, line by line, each in its own transaction, with a result per line.
 * One refused line never undoes another.</li>
 * <li><b>Reopen</b>: the person who approved a line takes the approval back while the bid is open. Audited, and raises
 * {@code line.approval.reset} as any lost approval does.</li>
 * </ul>
 * Additive: BidService keeps the rule; this class calls it and adds nothing to it.
 */
@Service
public class LineActionsService {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(LineActionsService.class);

    /** A bulk request names each line with the version the person saw, as a single approve does. */
    public record Item(String ref, Long version) {
    }

    static final int MAX_BULK = 500;

    private final BidService bids;
    private final BidDao dao;
    private final IamDao iam;
    private final AccessService access;
    private final FieldPolicyService policy;
    private final AuditService audit;
    private final OutboxService outbox;
    private final Clock clock;
    private final TransactionTemplate tx;

    public LineActionsService(BidService bids, BidDao dao, IamDao iam, AccessService access, FieldPolicyService policy,
                              AuditService audit, OutboxService outbox, Clock clock, TransactionTemplate tx) {
        this.tx = tx;
        this.bids = bids;
        this.dao = dao;
        this.iam = iam;
        this.access = access;
        this.policy = policy;
        this.audit = audit;
        this.outbox = outbox;
        this.clock = clock;
    }

    // ================================================================== bulk approve

    /**
     * Approves (or signs off) each line under the workbench's rule. Not one transaction on purpose: every line is
     * approved or refused on its own, as if the person had pressed Approve on each, and the answer says which.
     * A request the bid itself refuses (locked, no access) is refused whole.
     */
    public Map<String, Object> bulkApprove(Caller c, String bidRef, List<Item> items) {
        if (items == null || items.isEmpty()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Name at least one line to approve.", "lines");
        }
        if (items.size() > MAX_BULK) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Approve at most " + MAX_BULK + " lines at a time.", "lines");
        }
        Set<String> seen = new HashSet<>();
        for (Item i : items) {
            if (i == null || i.ref() == null || i.ref().isBlank()) {
                throw new ApiException(ErrorCode.VAL_REQ, "Each line needs its reference.", "lines");
            }
            if (i.version() == null) {
                throw new ApiException(ErrorCode.VAL_REQ, "Send the version of line " + i.ref().strip()
                        + " you read, so you act on what you saw.", "lines");
            }
            if (!seen.add(i.ref().strip())) {
                throw new ApiException(ErrorCode.VAL_RANGE, "Line " + i.ref().strip() + " is named twice.", "lines");
            }
        }
        BidRow b = openWorkbench(c, bidRef).bid();
        if (!"OPEN".equals(b.status())) {
            throw locked(b);
        }

        List<Map<String, Object>> results = new ArrayList<>();
        int approved = 0;
        try {
            for (Item i : items) {
                String ref = i.ref().strip();
                try {
                    // Bulk accept covers only the caller's own lines (slice 1 review, 9 Dec 2026): approving a colleague's
                    // standard line in a batch is how a line gets accepted without its owner reading it. A line someone
                    // else owns is refused on its own, and can still be approved one by one where the rule allows.
                    LineRow owned = dao.line(b.bidId(), ref).orElse(null);
                    if (owned != null && (owned.owner() == null || !c.login().equalsIgnoreCase(owned.owner().login()))) {
                        throw new ApiException(ErrorCode.ACTION_NOT_ALLOWED, "Line " + ref + " is "
                                + (owned.owner() == null ? "not owned by anyone" : owned.owner().name() + "'s")
                                + ". Accepting lines together covers only your own lines.", "lines");
                    }
                    Map<String, Object> line = bids.approve(c, bidRef, ref, i.version());
                    results.add(LineView.map("ref", ref, "ok", true, "status", line.get("status"), "line", line));
                    approved++;
                } catch (ApiException e) {
                    if (e.audit() != null) {
                        // A single approve has its refusal audited by the problem handler; here we answer 200, so we write it.
                        audit.recordRefusal(e.audit());
                    }
                    results.add(LineView.map("ref", ref, "ok", false, "code", e.code().code(), "reason", e.getMessage()));
                } catch (RuntimeException e) {
                    // A fault on one line (a lock timeout, a database error) rolled back that line only. Earlier lines
                    // stay approved, so the answer still says which went and which did not.
                    log.warn("Bulk approve on {} line {} failed", b.bidRef(), ref, e);
                    results.add(LineView.map("ref", ref, "ok", false, "code", ErrorCode.UNEXPECTED.code(),
                            "reason", "This line could not be approved just now. Try it again."));
                }
            }
        } finally {
            Map<String, Object> detail = new LinkedHashMap<>();
            detail.put("asked", items.size());
            detail.put("approved", approved);
            detail.put("refused", results.size() - approved);
            detail.put("answered", results.size());
            // Each line wrote its own audit entry; this one records the request as a whole, in a transaction of its own.
            tx.executeWithoutResult(s -> audit.record(new AuditService.Entry(c.login(), "line.bulk_approve", "bid", b.bidRef(),
                    b.buCode(), "PRODUCT_LINE", b.productLine(), detail)));
        }
        return LineView.map("items", results, "total", items.size(), "approved", approved, "refused", items.size() - approved);
    }

    // ================================================================== reopen

    /**
     * Takes back an approval. Only the person who approved the line, only while the bid is open, and only on the
     * version they read. The line goes back to its owner in edit; the note, if any, is kept in the audit trail.
     */
    @Transactional
    public Map<String, Object> reopen(Caller c, String bidRef, String lineRef, Long ifMatch, String note) {
        Workbench w = openWorkbench(c, bidRef);
        BidRow b = w.bid();
        if (!"OPEN".equals(b.status())) {
            throw locked(b);
        }
        LineRow l = dao.line(b.bidId(), lineRef).orElseThrow(() ->
                new ApiException(ErrorCode.NOT_FOUND, "Bid " + b.bidRef() + " has no line " + lineRef + "."));
        if (ifMatch == null) {
            throw new ApiException(ErrorCode.VAL_REQ,
                    "Send If-Match with the version of the line you read, so you act on what you saw.", "version");
        }
        // Who may reopen comes before the version: a refusal the person can never get past is not a reload.
        Map<String, Object> action = LineView.reopenAction(l, c.userId(), true, LineView.reviewer(b, c.userId(), w.approver()));
        if (!Boolean.TRUE.equals(action.get("ok"))) {
            ErrorCode code = "APPROVED".equals(l.status()) ? ErrorCode.ACTION_NOT_ALLOWED : ErrorCode.LINE_STATE;
            throw new ApiException(code, (String) action.get("reason"));
        }
        if (l.version() != ifMatch) {
            throw stale();
        }
        String why = text(note);

        Map<String, Object> cols = new LinkedHashMap<>();
        Timestamp now = Timestamp.from(clock.instant());
        cols.put("STATUS", "IN_EDIT");
        cols.put("STATE_SINCE", now);
        cols.put("APPROVED_BY", null);
        cols.put("APPROVED_AT", null);
        cols.put("APPROVED_ON_LABEL", null);
        cols.put("WAITING_FOR_ID", null);
        cols.put("SIGNED_KINDS", null);
        if (dao.updateLine(l.lineId(), ifMatch, cols, c.login()) == 0) {
            throw stale();
        }
        String id = b.bidRef() + "/" + l.ref();
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("status", Map.of("from", "approved", "to", "in_edit"));
        if (why != null) {
            detail.put("note", why);
        }
        audit.record(new AuditService.Entry(c.login(), "line.reopened", "bid_line", id, b.buCode(), "PRODUCT_LINE",
                b.productLine(), detail));
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("bid", b.bidRef());
        payload.put("line", l.ref());
        payload.put("by", c.login());
        payload.put("version", ifMatch + 1);
        payload.put("reason", "reopened");
        payload.putAll(detail);
        outbox.publish("line.approval.reset", "bid_line", id, payload);
        return bids.getLine(c, bidRef, lineRef);
    }

    // ================================================================== plumbing

    /** The bid opened on the workbench, and whether this person holds the approve permission on it. */
    record Workbench(BidRow bid, boolean approver) {
    }

    /** The three access checks, then the workbench screen: the same gate a single line action passes. */
    private Workbench openWorkbench(Caller c, String bidRef) {
        BidRow b = dao.bid(bidRef).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no bid " + bidRef + "."));
        ScopedRecord rec = new ScopedRecord(b.buCode(), b.productLine(), b.regionCode(), b.oppType(), null);
        Boolean[] memo = new Boolean[1];
        BooleanSupplier team = () -> memo[0] != null ? memo[0] : (memo[0] = iam.onBidTeam(b.bidId(), c.userId()));
        access.require(c, "BID_READ", rec, team);
        policy.requireAnyScreen(List.of(BidService.SCREEN_WORKBENCH), access.rolesOn(c, rec, team));
        return new Workbench(b, access.decide(c, "BID_LINE_APPROVE", rec, team).allowed());
    }

    private static ApiException locked(BidRow b) {
        return new ApiException(ErrorCode.BID_LOCKED, "This bid is " + b.status().toLowerCase()
                + ". Its lines can no longer change.");
    }

    private static ApiException stale() {
        return new ApiException(ErrorCode.VERSION_STALE,
                "Someone changed this line since you opened it. Reload it to see their change.", "version");
    }

    private static String text(String s) {
        if (s == null) {
            return null;
        }
        String t = s.strip();
        if (t.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 1000) {
            throw new ApiException(ErrorCode.VAL_RANGE, "The note is too long. Shorten it and try again.", "note");
        }
        return t.isEmpty() ? null : t;
    }
}
