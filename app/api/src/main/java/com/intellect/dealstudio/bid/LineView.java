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
