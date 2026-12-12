package com.intellect.dealstudio.ai.usecase.delivery;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Deterministic text matching shared by the delivery fixture strategies (A08, A09, A11, A12, A13, Concierge).
 * Branch feat/ai-usecases-delivery, 12-Dec-2026.
 *
 * Spec v0.2 7.2 "a reviewer must be able to reproduce each material claim": the fixtures rank evidence by a plain,
 * explainable term overlap, not by anything hidden. A term is a lower-case word of 4+ letters that is not a stop
 * word, cut to its first 6 letters as a crude stem ("rebalancing" and "rebalance" both become "rebala").
 * Pseudonym tokens such as [[ORG_1]] are ignored, so masked and unmasked text score the same.
 */
public final class TextMatch {

    private static final Set<String> STOP = Set.of(
            "that", "this", "with", "from", "have", "will", "shall", "must", "should", "would", "could", "their", "there",
            "they", "them", "then", "than", "into", "onto", "each", "every", "also", "such", "which", "what", "when",
            "where", "your", "yours", "ours", "able", "being", "been", "were", "does", "done", "make", "made", "only",
            "other", "more", "most", "very", "some", "many", "much", "over", "under", "about", "after", "before",
            "provide", "provides", "support", "supports", "supported", "system", "solution", "require", "required",
            "requirement", "requirements", "bank", "banks", "bidder", "vendor", "supplier", "please", "describe",
            "confirm", "ensure", "allow", "allows", "using", "used", "user", "users", "need", "needs", "includ",
            "within", "across", "between", "while", "these", "those", "same", "how", "whether", "any", "all");

    private TextMatch() {}

    /** Distinct stems of the text, in first-seen order. */
    public static Set<String> terms(String text) {
        Set<String> out = new LinkedHashSet<>();
        if (text == null) return out;
        String clean = text.replaceAll("\\[\\[[A-Z]+_\\d+]]", " ").toLowerCase(Locale.ROOT);
        for (String w : clean.split("[^a-z0-9]+")) {
            if (w.length() < 4 || STOP.contains(w) || w.chars().allMatch(Character::isDigit)) continue;
            String stem = w.length() > 6 ? w.substring(0, 6) : w;
            if (STOP.contains(stem)) continue;
            out.add(stem);
        }
        return out;
    }

    /** Share of the query's terms found in the candidate (0..1); 0 when the query has no terms. */
    public static double coverage(Set<String> query, Set<String> candidate) {
        if (query.isEmpty()) return 0;
        long hit = query.stream().filter(candidate::contains).count();
        return (double) hit / query.size();
    }

    /** The query's terms the candidate does not contain (the unmet part of a partial match). */
    public static List<String> missing(Set<String> query, Set<String> candidate) {
        List<String> out = new ArrayList<>();
        for (String t : query) if (!candidate.contains(t)) out.add(t);
        return out;
    }

    /** First sentence of a text (up to max characters), for quoting approved wording. */
    public static String firstSentence(String text, int max) {
        if (text == null) return "";
        String t = text.trim();
        int dot = t.indexOf(". ");
        String s = dot > 0 ? t.substring(0, dot + 1) : t;
        return s.length() <= max ? s : s.substring(0, max - 1).trim() + "…";
    }

    public static String clip(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max - 1) + "…";
    }
}
