package com.intellect.dealstudio.bidsetup;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.BooleanSupplier;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.bid.BidDao;
import com.intellect.dealstudio.bid.BidDao.BidRow;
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

/**
 * The checks every set-up request makes on an existing bid, in the bid module's order: the three access checks
 * (permission, scope, deal team), then the screen, then the field policy for what the request would change.
 */
@Component
public class BidGate {

    static final String SCREEN_SETUP = "DS-BID-01";
    static final String SCREEN_IMPORT = "DS-BID-02";
    static final String SCREEN_SCALE = "DS-BID-03";

    private final BidDao bids;
    private final IamDao iam;
    private final AccessService access;
    private final FieldPolicyService policy;

    public BidGate(BidDao bids, IamDao iam, AccessService access, FieldPolicyService policy) {
        this.bids = bids;
        this.iam = iam;
        this.access = access;
        this.policy = policy;
    }

    /** A bid opened for one person on one screen: the roles they act in on it. */
    public record Opened(BidRow bid, Set<String> roles) {
    }

    public Opened open(Caller c, String bidRef, String screen) {
        BidRow b = bids.bid(bidRef).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no bid " + bidRef + "."));
        ScopedRecord rec = scoped(b);
        BooleanSupplier team = onTeam(b, c);
        access.require(c, "BID_READ", rec, team);
        Set<String> roles = access.rolesOn(c, rec, team);
        policy.requireScreen(screen, roles);
        return new Opened(b, roles);
    }

    /** For a change: the bid must still be open, and the person must hold the permission on it. */
    public void requireChange(Caller c, Opened o, String permission) {
        access.require(c, permission, scoped(o.bid()), onTeam(o.bid(), c));
        String status = o.bid().status();
        if ("SUBMITTED".equals(status) || "LOCKED".equals(status)) {
            // DS-BID-11: once the final approver signs off, the response is locked. Set-up and import writes are refused
            // with the same code as the line writes, so one refusal means one thing everywhere.
            throw new ApiException(ErrorCode.BID_LOCKED,
                    "This bid is " + status.toLowerCase() + ". The response is locked and its set-up can no longer change.");
        }
        if (!"OPEN".equals(status)) {
            throw new ApiException(ErrorCode.BID_STATE,
                    "This bid is " + o.bid().status().toLowerCase() + ". Its set-up can no longer change.");
        }
    }

    public Map<String, FieldAccess> fields(String screen, String resource, Set<String> roles) {
        return FieldPolicyService.resolve(policy.rules(screen, resource), roles, RecordRelation.NONE);
    }

    /**
     * Refuses unless every policy field the request writes is editable for these roles. The refusal is audited after
     * the transaction rolls back.
     */
    public void requireEdit(Caller c, String screen, Map<String, FieldAccess> access, Collection<String> keys,
                            String entityType, String entityId, String bu, String productLine, Set<String> roles) {
        Refusal r = FieldPolicyService.firstRefusal(new TreeSet<>(keys), access);
        if (r != null) {
            String detail = r.code() == ErrorCode.FIELD_READ_ONLY
                    ? "You can see " + label(r.field()) + " but not change it."
                    : "You cannot change " + label(r.field()) + ".";
            throw new ApiException(r.code(), detail, r.field())
                    .audited(new AuditService.Entry(c.login(), "field.write.refused", entityType, entityId, bu,
                            "PRODUCT_LINE", productLine, Map.of("field", r.field(), "code", r.code().code(),
                            "screen", screen, "fields", new TreeSet<>(keys), "roles", roles)));
        }
    }

    static String label(String key) {
        return switch (key) {
            case "account" -> "the opportunity";
            case "dueAt" -> "the due date";
            case "trackerTemplate" -> "the tracker template";
            case "scale" -> "the response scale";
            case "sectionOwner" -> "section owners";
            case "productReviewer" -> "the product reviewer";
            case "commercialReviewer" -> "the commercial reviewer";
            case "finalApprover" -> "the final approver";
            case "rfpFile" -> "the RFP file";
            case "columnMapping" -> "the column mapping";
            case "mergeOrSplit" -> "the imported lines";
            case "bankCodeForEachOfOurFits" -> "the fit mapping";
            case "moneyRulePerCode" -> "the money rules";
            default -> key;
        };
    }

    public BooleanSupplier onTeam(BidRow b, Caller c) {
        Boolean[] memo = new Boolean[1];
        return () -> memo[0] != null ? memo[0] : (memo[0] = iam.onBidTeam(b.bidId(), c.userId()));
    }

    public static ScopedRecord scoped(BidRow b) {
        return new ScopedRecord(b.buCode(), b.productLine(), b.regionCode(), b.oppType(), null);
    }

    static List<String> sortedRoles(Set<String> roles) {
        return List.copyOf(new TreeSet<>(roles));
    }
}
