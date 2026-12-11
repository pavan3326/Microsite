package com.intellect.dealstudio.library;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldAccess;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.config.FieldPolicyService.Refusal;
import com.intellect.dealstudio.config.RecordRelation;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.Grant;
import com.intellect.dealstudio.iam.ScopedRecord;

/**
 * The checks every library request makes, in the house order: role permission, then scope, then the screen, then the
 * field policy. There is no deal-team check: a library record belongs to a product line, not to a deal, so the owner
 * group and the people who answer bids on that line reach it through their grant's scope alone.
 *
 * <p>Scope differs from a bid in one way. A library record with no region applies to every region of its product
 * line, so a grant held at one region (a seller in the UK) still reaches it.</p>
 */
@Component
public class LibraryAccess {

    static final String SCREEN_ANSWERS = "DS-KNW-06";
    static final String SCREEN_PROMOTE = "DS-KNW-13";
    static final String SCREEN_PROOF = "DS-KNW-07";
    static final String SCREEN_UPLOAD = "DS-KNW-02";
    /** The workbench line: its owners find library answers from the source panel. */
    static final String SCREEN_WORKBENCH = "DS-BID-04";

    private final FieldPolicyService policy;

    public LibraryAccess(FieldPolicyService policy) {
        this.policy = policy;
    }

    /** True when the grant contains the record; a record with no region is in every region of its line. */
    static boolean contains(Grant g, String bu, String productLine, String region) {
        // A library record has no opportunity type or room, so a grant held on one deal or one opportunity type still
        // reaches its product line (code review 9 Dec 2026: such grants were refused everywhere in the library).
        return g.contains(new ScopedRecord(bu, productLine, region == null ? g.regionCode() : region, g.oppType(), g.roomId()));
    }

    /** The roles a person acts in on one library record. */
    static Set<String> rolesOn(Caller c, String bu, String productLine, String region) {
        Set<String> roles = new TreeSet<>();
        c.grants().stream().filter(g -> contains(g, bu, productLine, region)).forEach(g -> roles.add(g.roleCode()));
        return roles;
    }

    /** True when some grant carries the permission and contains the record. */
    static boolean may(Caller c, String permission, String bu, String productLine, String region) {
        return c.grants().stream().anyMatch(g -> g.permissions().contains(permission) && contains(g, bu, productLine, region));
    }

    /** True when some grant carries the permission, wherever it is held. */
    static boolean holds(Caller c, String permission) {
        return c.grants().stream().anyMatch(g -> g.permissions().contains(permission));
    }

    /** The first two access checks on a record, with the house's refusal codes and words. */
    static void require(Caller c, String permission, String bu, String productLine, String region) {
        List<Grant> with = c.grants().stream().filter(g -> g.permissions().contains(permission)).toList();
        if (with.isEmpty()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "None of your roles allows this.");
        }
        if (with.stream().noneMatch(g -> contains(g, bu, productLine, region))) {
            throw new ApiException(ErrorCode.OUT_OF_SCOPE,
                    "This record is outside the business unit, product line or region your roles cover.");
        }
    }

    /** A permission with no record yet (lists, creates): held anywhere. */
    static void requireHeld(Caller c, String permission) {
        if (!holds(c, permission)) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "None of your roles allows this.");
        }
    }

    public void requireScreen(String screen, Set<String> roles) {
        policy.requireScreen(screen, roles);
    }

    public void requireAnyScreen(Collection<String> screens, Set<String> roles) {
        policy.requireAnyScreen(screens, roles);
    }

    public Map<String, FieldAccess> fields(String screen, String resource, Set<String> roles, boolean owner) {
        return FieldPolicyService.resolve(policy.rules(screen, resource), roles, new RecordRelation(owner, false));
    }

    /** Refuses unless every field the request writes is editable. The refusal is audited after the rollback. */
    static void requireEdit(Caller c, String screen, Map<String, FieldAccess> access, Collection<String> keys,
                            String entityType, String entityId, String bu, String productLine) {
        Refusal r = FieldPolicyService.firstRefusal(new TreeSet<>(keys), access);
        if (r != null) {
            String detail = r.code() == ErrorCode.FIELD_READ_ONLY
                    ? "You can see " + label(r.field()) + " but not change it."
                    : "You cannot change " + label(r.field()) + ".";
            throw new ApiException(r.code(), detail, r.field())
                    .audited(new AuditService.Entry(c.login(), "field.write.refused", entityType, entityId, bu,
                            "PRODUCT_LINE", productLine, Map.of("field", r.field(), "code", r.code().code(),
                            "screen", screen, "fields", new TreeSet<>(keys))));
        }
    }

    static String label(String key) {
        return switch (key) {
            case "topic" -> "the topic";
            case "question" -> "the question";
            case "answerText" -> "the answer";
            case "kind" -> "the kind";
            case "region" -> "the region";
            case "owner" -> "the owner";
            case "source" -> "the source";
            case "reviewDate" -> "the review date";
            case "approvalNote" -> "the approval note";
            case "wording" -> "the library wording";
            case "title" -> "the title";
            case "summary" -> "the summary";
            case "client" -> "the client";
            case "clientLabel" -> "how we describe the client";
            case "consent" -> "the consent";
            case "useUntil" -> "the use-until date";
            case "segment" -> "the segment";
            case "legalNote" -> "the legal note";
            case "knowledgeFile" -> "the knowledge file";
            case "rejectedRows" -> "the rejected rows";
            default -> key;
        };
    }
}
