package com.intellect.dealstudio.bid;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import com.intellect.dealstudio.bid.BidDao.BidRow;
import com.intellect.dealstudio.bid.BidDao.LineRow;
import com.intellect.dealstudio.bid.BidDao.Person;
import com.intellect.dealstudio.bid.BidDao.ScaleCode;

/**
 * Builds the full line resource. The field policy then removes what the reader may not see, so every key here
 * is either structural (always sent) or a field key the policy names.
 */
final class LineView {

    /** Sent to everyone who may open the line: identity, state, version and what they can do next. */
    static final Set<String> STRUCTURAL = Set.of("ref", "version", "status", "approvedBy", "actions", "access");

    private LineView() {
    }

    static Map<String, Object> full(LineRow l, BidRow b, Map<String, String> fitToCode, Map<String, ScaleCode> codes) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ref", l.ref());
        m.put("version", l.version());
        m.put("status", l.status().toLowerCase());
        m.put("section", Map.of("code", l.sectionCode(), "name", l.sectionName()));
        put(m, "priority", l.priority());
        m.put("requirement", l.requirement());
        put(m, "answer", l.answer());
        put(m, "fit", Fit.labelOf(l.fit()));
        String bankCode = l.fit() == null ? null : fitToCode.get(l.fit());
        put(m, "bankCode", bankCode);
        if (bankCode != null && codes.containsKey(bankCode)) {
            m.put("score", codes.get(bankCode).score());
        }
        if (l.downgradeFrom() != null) {
            m.put("downgradeReason", map("from", Fit.labelOf(l.downgradeFrom()), "reason", l.downgradeReason()));
        }
        if (l.sourceWhere() != null || l.sourcePassage() != null) {
            m.put("source", map("where", l.sourceWhere(), "release", l.sourceRelease(), "passage", l.sourcePassage()));
        }
        m.put("band", l.band().toLowerCase());
        m.put("origin", l.origin().toLowerCase());
        put(m, "costDays", l.costDays());
        put(m, "costNote", l.costNote());
        if (l.costDays() != null && b.dayRate() != null) {
            m.put("cost", money(l.costDays().multiply(b.dayRate()), b.dayRateCcy()));
        }
        if (l.promiseRelease() != null) {
            m.put("promise", map("release", l.promiseRelease(), "date", l.promiseDate()));
        }
        if (l.partnerCost() != null) {
            Map<String, Object> pc = new LinkedHashMap<>(money(l.partnerCost(), b.dayRateCcy()));
            put(pc, "per", l.partnerCostPer());
            put(pc, "note", l.partnerCostNote());
            m.put("partnerCost", pc);
        }
        // Sorted, so the same line answers with its flags in the same order every time (the set has no order).
        m.put("flags", l.flags().stream().map(String::toLowerCase).sorted().toList());
        if (l.claimSays() != null) {
            m.put("claim", map("says", l.claimSays(), "source", l.claimSource(), "fix", l.claimFix()));
        }
        if (l.returnNote() != null) {
            m.put("returnNote", map("text", l.returnNote(), "by", person(l.returnNoteBy())));
        }
        Person holder = l.waitingFor() != null ? l.waitingFor() : l.owner();
        put(m, "holder", person(holder));
        put(m, "since", l.stateSince() == null ? null : l.stateSince().toString());
        put(m, "owner", person(l.owner()));
        if (l.approvedBy() != null) {
            m.put("approvedBy", map("login", l.approvedBy().login(), "name", l.approvedBy().name(),
                    "on", l.approvedAt() != null ? l.approvedAt().toString() : l.approvedOnLabel()));
        }
        return m;
    }

    /**
     * The approve action as the workbench reads it. {@code fourEyes} is true when segregation of duties (D1) moved the
     * sign-off away from this person; {@code signer} is the name of the person the step concerns: who a line is sent
     * to before "Send for sign-off", who it waits on, or the reviewer signing it. The screen no longer reads either
     * from the reason text.
     */
    static Map<String, Object> approveAction(ApprovalRule.Verdict v) {
        return map("ok", v.ok(), "label", v.label(), "outcome", v.outcome() == null ? null : v.outcome().name().toLowerCase(),
                "reason", v.reason(), "fourEyes", v.fourEyes(), "signer", v.signer() == null ? null : v.signer().name());
    }

    /**
     * Reopen (un-approve): the person who approved a line may take the approval back while the bid is open, as long
     * as they are still a reviewer on the bid ({@code reviewer}: they hold the approve permission or are one of the
     * bid's named signers). Audited; the line goes back to its owner in edit.
     */
    static Map<String, Object> reopenAction(LineRow l, long callerId, boolean bidOpen, boolean reviewer) {
        String reason;
        if (!bidOpen) {
            reason = "The response was submitted. Its lines can no longer change.";
        } else if (!"APPROVED".equals(l.status())) {
            reason = "Only an approved line can be reopened.";
        } else if (l.approvedBy() == null || l.approvedBy().userId() != callerId) {
            reason = l.approvedBy() == null ? "Only the person who approved this line can reopen it."
                    : "Only " + l.approvedBy().name() + ", who approved this line, can reopen it.";
        } else if (!reviewer) {
            reason = "Only a reviewer on this bid can reopen a line.";
        } else {
            reason = null;
        }
        return map("ok", reason == null, "reason", reason);
    }

    /** Still a reviewer on this bid: holds the approve permission, or is one of the bid's named signers. */
    static boolean reviewer(BidDao.BidRow b, long userId, boolean approver) {
        return approver || isUser(b.commercialSigner(), userId) || isUser(b.productSigner(), userId)
                || isUser(b.finalApprover(), userId);
    }

    private static boolean isUser(BidDao.Person p, long userId) {
        return p != null && p.userId() == userId;
    }

    /**
     * Facts derived from fields the person may see. {@code nameFound}, the other client's name the check found, goes
     * with the name flag, so it follows the access of {@code flags}.
     */
    static void addDerived(Map<String, Object> visible, LineRow l) {
        if (visible.containsKey("flags") && l.flags().contains("NAME") && l.nameFound() != null) {
            visible.put("nameFound", l.nameFound());
        }
    }

    static Map<String, Object> person(Person p) {
        return p == null ? null : map("login", p.login(), "name", p.name());
    }

    static Map<String, Object> money(BigDecimal amount, String ccy) {
        return map("amount", amount.setScale(2, RoundingMode.HALF_UP).toPlainString(), "currency", ccy);
    }

    /** A map that skips null values, so absent facts are absent keys. */
    static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            put(m, (String) kv[i], kv[i + 1]);
        }
        return m;
    }

    private static void put(Map<String, Object> m, String k, Object v) {
        if (v != null) {
            m.put(k, v);
        }
    }
}
