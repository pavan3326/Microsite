package com.intellect.dealstudio.submission;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;

import com.intellect.dealstudio.bid.BidDao.LineRow;
import com.intellect.dealstudio.bid.BidDao.Person;
import com.intellect.dealstudio.bid.BidDao.ScaleCode;

/**
 * The submission check (DS-BID-11), pure: no database, no clock. Source: the workbench prototype's submission check
 * (checkHtml, blockers, metrics) and the brief's five checks.
 *
 * <ol>
 * <li>every line of the RFP is loaded;</li>
 * <li>every line is answered and approved;</li>
 * <li>no other client's name and no claim beyond the source is left;</li>
 * <li>every dated line names a release;</li>
 * <li>every priced line has its days;</li>
 * <li>every partner line has the partner's cost.</li>
 * </ol>
 * The bid is ready when all pass. Lines that block are grouped by who holds them, oldest first.
 */
public final class SubmissionCheck {

    private SubmissionCheck() {
    }

    static final Set<String> DONE = Set.of("APPROVED", "LOCKED");

    /** One check: whether it passes, how many lines fail it and which (oldest first). */
    public record Check(String code, boolean ok, int count, List<String> lines) {
    }

    /** A line that still blocks submission, with the first reason it does. */
    public record Blocker(LineRow line, String why) {
    }

    /** Everything the check found. {@code notLoaded} counts RFP lines not in the bid yet. */
    public record Result(List<Check> checks, boolean ready, int total, int loaded, int notLoaded, int approved,
                         int signoff, int returned, int inWork, List<Blocker> blockers) {
    }

    public static Result run(List<LineRow> lines, Integer totalLines) {
        int loaded = lines.size();
        int total = totalLines == null ? loaded : Math.max(totalLines, loaded);
        int notLoaded = total - loaded;
        List<LineRow> byAge = new ArrayList<>(lines);
        byAge.sort(OLDEST_FIRST);

        List<Check> checks = new ArrayList<>();
        checks.add(new Check("allLoaded", notLoaded == 0, notLoaded, List.of()));
        checks.add(check("answeredApproved", byAge, l -> !DONE.contains(l.status())));
        checks.add(check("noNameOrClaim", byAge, l -> l.flags().contains("NAME") || l.flags().contains("CLAIM")));
        checks.add(check("datedHaveRelease", byAge, l -> l.flags().contains("DATED") && blank(l.promiseRelease())));
        checks.add(check("pricedHaveDays", byAge, l -> l.flags().contains("COSTED")
                && (l.costDays() == null || l.costDays().signum() <= 0)));
        checks.add(check("partnerHaveCost", byAge, l -> l.flags().contains("PARTNER") && l.partnerCost() == null));

        int approved = 0;
        int signoff = 0;
        int returned = 0;
        List<Blocker> blockers = new ArrayList<>();
        for (LineRow l : byAge) {
            if (DONE.contains(l.status())) {
                approved++;
                continue;
            }
            if ("SIGNOFF".equals(l.status())) {
                signoff++;
            } else if ("RETURNED".equals(l.status())) {
                returned++;
            }
            blockers.add(new Blocker(l, why(l)));
        }
        int inWork = loaded - approved - signoff - returned;
        boolean ready = checks.stream().allMatch(Check::ok);
        return new Result(checks, ready, total, loaded, notLoaded, approved, signoff, returned, inWork, blockers);
    }

    /** The first thing that keeps a line from being approved, in the approval rule's order; then where it sits. */
    static String why(LineRow l) {
        if (blank(l.answer())) {
            return "no_answer";
        }
        if (l.flags().contains("NAME")) {
            return "name";
        }
        if (l.flags().contains("CLAIM")) {
            return "claim";
        }
        if (l.fit() == null) {
            return "no_fit";
        }
        if (l.flags().contains("COSTED") && (l.costDays() == null || l.costDays().signum() <= 0)) {
            return "no_days";
        }
        if (l.flags().contains("DATED") && blank(l.promiseRelease())) {
            return "no_release";
        }
        return switch (l.status()) {
            case "SIGNOFF" -> "signoff";
            case "RETURNED" -> "returned";
            case "CHANGED" -> "changed";
            default -> "to_approve";
        };
    }

    /** Who holds a line: the reviewer it waits on, else its owner. */
    static Person holder(LineRow l) {
        return l.waitingFor() != null ? l.waitingFor() : l.owner();
    }

    /**
     * Blockers grouped by holder. Groups by their oldest line, oldest first (a holder with no date goes last), then by
     * name; lines within a group oldest first, then by reference.
     */
    static List<Map<String, Object>> byHolder(List<Blocker> blockers) {
        Map<String, List<Blocker>> groups = new LinkedHashMap<>();
        for (Blocker b : blockers) {
            Person h = holder(b.line());
            groups.computeIfAbsent(h == null ? "" : h.login(), k -> new ArrayList<>()).add(b);
        }
        List<Map<String, Object>> out = new ArrayList<>();
        groups.forEach((login, bs) -> {
            bs.sort(Comparator.comparing((Blocker b) -> b.line(), OLDEST_FIRST));
            Person h = holder(bs.get(0).line());
            Instant oldest = bs.get(0).line().stateSince();
            List<Map<String, Object>> lines = new ArrayList<>();
            for (Blocker b : bs) {
                LineRow l = b.line();
                lines.add(map("ref", l.ref(), "section", l.sectionCode(), "sectionName", l.sectionName(), "status", l.status().toLowerCase(),
                        "since", l.stateSince() == null ? null : l.stateSince().toString(), "why", b.why()));
            }
            out.add(map("holder", h == null ? null : map("login", h.login(), "name", h.name()), "count", bs.size(),
                    "oldestSince", oldest == null ? null : oldest.toString(), "lines", lines));
        });
        // On the instant, not its text: Instant.toString drops zero fractions, so text order is not time order.
        out.sort(Comparator.comparing((Map<String, Object> g) -> g.get("oldestSince") == null ? null
                                : Instant.parse((String) g.get("oldestSince")),
                        Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(g -> g.get("holder") == null ? "￿" : (String) ((Map<?, ?>) g.get("holder")).get("name")));
        return out;
    }

    /**
     * The bank's score: the average over approved lines with a code that scores, and the average if every line with a
     * fit went as drafted. Absent (not zero) when no line counts.
     */
    static Map<String, Object> score(List<LineRow> lines, Map<String, String> fitToCode, Map<String, ScaleCode> codes) {
        BigDecimal now = BigDecimal.ZERO;
        int scored = 0;
        BigDecimal proj = BigDecimal.ZERO;
        int projected = 0;
        for (LineRow l : lines) {
            ScaleCode c = l.fit() == null ? null : codes.get(fitToCode.get(l.fit()));
            if (c == null || c.score() == null) {
                continue;
            }
            proj = proj.add(c.score());
            projected++;
            if (DONE.contains(l.status())) {
                now = now.add(c.score());
                scored++;
            }
        }
        BigDecimal max = codes.values().stream().map(ScaleCode::score).filter(s -> s != null).max(Comparator.naturalOrder())
                .orElse(null);
        return map("current", scored == 0 ? null : avg(now, scored), "scored", scored,
                "projected", projected == 0 ? null : avg(proj, projected), "withFit", projected,
                "outOf", max == null ? null : max.stripTrailingZeros().toPlainString());
    }

    /** Days and money the response commits us to: priced, dated and partner lines. A missing value is not a zero. */
    static Map<String, Object> exposure(List<LineRow> lines, BigDecimal dayRate, String ccy) {
        int priced = 0;
        int pricedNoDays = 0;
        int dated = 0;
        int partner = 0;
        int partnerNoCost = 0;
        BigDecimal days = BigDecimal.ZERO;
        BigDecimal partnerCost = BigDecimal.ZERO;
        for (LineRow l : lines) {
            if (l.flags().contains("COSTED")) {
                priced++;
                if (l.costDays() == null || l.costDays().signum() <= 0) {
                    pricedNoDays++;
                } else {
                    days = days.add(l.costDays());
                }
            }
            if (l.flags().contains("DATED")) {
                dated++;
            }
            if (l.flags().contains("PARTNER")) {
                partner++;
                if (l.partnerCost() == null) {
                    partnerNoCost++;
                } else {
                    partnerCost = partnerCost.add(l.partnerCost());
                }
            }
        }
        boolean anyDays = priced > pricedNoDays;
        boolean anyPartner = partner > partnerNoCost;
        return map("pricedLines", priced, "pricedWithoutDays", pricedNoDays,
                "days", anyDays ? days.stripTrailingZeros().toPlainString() : null,
                "cost", anyDays && dayRate != null ? money(days.multiply(dayRate), ccy) : null,
                "datedLines", dated, "partnerLines", partner, "partnerWithoutCost", partnerNoCost,
                "partnerCost", anyPartner ? money(partnerCost, ccy) : null);
    }

    // ------------------------------------------------------------------ helpers

    /** Oldest in their state first; a line with no date last; then by reference. */
    static final Comparator<LineRow> OLDEST_FIRST = Comparator
            .comparing(LineRow::stateSince, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(LineRow::ref);

    private static Check check(String code, List<LineRow> byAge, Predicate<LineRow> fails) {
        List<String> refs = byAge.stream().filter(fails).map(LineRow::ref).toList();
        return new Check(code, refs.isEmpty(), refs.size(), refs);
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }

    private static String avg(BigDecimal sum, int n) {
        return sum.divide(BigDecimal.valueOf(n), 2, RoundingMode.HALF_UP).toPlainString();
    }

    static Map<String, Object> money(BigDecimal amount, String ccy) {
        return map("amount", amount.setScale(2, RoundingMode.HALF_UP).toPlainString(), "currency", ccy);
    }

    /** A map that skips null values, so absent facts are absent keys. */
    static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            if (kv[i + 1] != null) {
                m.put((String) kv[i], kv[i + 1]);
            }
        }
        return m;
    }
}
