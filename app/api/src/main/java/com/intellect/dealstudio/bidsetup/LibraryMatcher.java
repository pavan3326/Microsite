package com.intellect.dealstudio.bidsetup;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Matches an imported RFP line to the answer library, so a new bid's lines arrive with a band (DS-BID-04/05).
 *
 * <p>Design (design/02_architecture.md principle 4, design/04_design_rationale.md, options_workbench B_triage):
 * <ul>
 * <li><b>Strong match</b>: "Matches an approved library answer for the current release." The line gets the answer as
 * written, origin LIBRARY, and the default fit (Standard), so bulk accept may offer it.</li>
 * <li><b>Check</b>: the library only partly covers the requirement, the answer is for another release, it is past
 * its review date, two answers are equally close, or the answer leaves much of the requirement unsaid. The line gets the answer to read; fit stays for a person.</li>
 * <li><b>No source</b>: nothing in the library supports an answer. The line stays blank on purpose.</li>
 * </ul>
 *
 * <p>The bands state their basis (an approved library answer), not a calibrated probability, as the design rationale
 * asks. The score is the share of a library question's own words found in the requirement; a strong match also needs
 * the answer to cover most of the requirement's words. Deterministic, the same on H2 and Oracle, and free to run.
 * Known limit: word overlap cannot tell which missing word matters ("corporate" in "individual, joint and corporate
 * clients"), so a strong match is a proposal a person still accepts, never an approval. Thresholds and the default fit are settings, not code (product rule 13).
 *
 * <p>10-Dec-2026: added. Before this, imported lines were all "No source", so bulk accept never offered anything on a
 * new bid; only seeded lines were strong.
 */
@Component
public class LibraryMatcher {

    /** An approved library answer that may be offered to a line. */
    public record Candidate(long answerId, String ref, String topic, String question, String answer, String sourceText,
                            String release, LocalDate reviewDue, Set<String> words, Set<String> covers) {
    }

    /** What the matcher proposes for a line. Band is STRONG or CHECK; NONE is an empty Optional. */
    public record Match(String band, String answerRef, String answer, String fit, String sourceWhere,
                        String sourceRelease, String sourcePassage, double score) {
    }

    /** Words that say nothing about a requirement's subject, in RFPs or in library questions. */
    private static final Set<String> STOP = Set.of(
            "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does", "for", "from", "has", "have", "how",
            "in", "into", "is", "it", "its", "of", "on", "or", "our", "shall", "should", "must", "will", "would",
            "that", "the", "their", "them", "there", "these", "this", "to", "we", "what", "when", "where", "which",
            "who", "with", "within", "you", "your", "any", "all", "each", "every", "also", "able", "ability",
            "system", "solution", "platform", "support", "provide", "allow", "enable", "including", "include",
            "bank", "vendor", "please", "describe", "confirm", "whether", "required", "requirement");

    private final JdbcClient jdbc;
    private final boolean enabled;
    private final double strong;
    private final double check;
    private final double margin;
    private final double cover;
    private final String defaultFit;

    public LibraryMatcher(JdbcClient jdbc,
                          @Value("${dealstudio.matcher.enabled:true}") boolean enabled,
                          @Value("${dealstudio.matcher.strong:0.8}") double strong,
                          @Value("${dealstudio.matcher.check:0.6}") double check,
                          @Value("${dealstudio.matcher.margin:0.1}") double margin,
                          @Value("${dealstudio.matcher.cover:0.75}") double cover,
                          @Value("${dealstudio.matcher.default-fit:STANDARD}") String defaultFit) {
        this.jdbc = jdbc;
        this.enabled = enabled;
        this.strong = strong;
        this.check = check;
        this.margin = margin;
        this.cover = cover;
        this.defaultFit = defaultFit == null || defaultFit.isBlank() ? null : defaultFit.strip().toUpperCase(Locale.ROOT);
    }

    /** Approved answers a bid in this business unit, product line and region may use. */
    public List<Candidate> candidates(String bu, String productLine, String region) {
        if (!enabled) {
            return List.of();
        }
        return jdbc.sql("""
                SELECT ANSWER_ID, ANSWER_REF, TOPIC, QUESTION, ANSWER_TEXT, SOURCE_TEXT, SOURCE_RELEASE, REVIEW_DUE
                  FROM DS_LIB_ANSWER
                 WHERE STATUS = 'APPROVED' AND BU_CODE = :bu AND PRODUCT_LINE = :pl
                   AND (REGION_CODE IS NULL OR REGION_CODE = :rg)
                 ORDER BY ANSWER_REF""")
                .param("bu", bu).param("pl", productLine).param("rg", region)
                .query((rs, n) -> {
                    java.sql.Date due = rs.getDate(8);
                    String q = rs.getString(4);
                    String a = rs.getString(5);
                    return new Candidate(rs.getLong(1), rs.getString(2), rs.getString(3), q, a, rs.getString(6),
                            rs.getString(7), due == null ? null : due.toLocalDate(), words(q),
                            words(rs.getString(3) + " " + q + " " + a));
                })
                .list();
    }

    /** The best library answer for one requirement, or empty when the library does not support one. */
    public Optional<Match> match(String requirement, List<Candidate> pool, String bidRelease, LocalDate today) {
        if (!enabled || pool.isEmpty() || requirement == null || requirement.isBlank()) {
            return Optional.empty();
        }
        Set<String> req = words(requirement);
        record Scored(Candidate c, double s) {
        }
        List<Scored> scored = new ArrayList<>();
        for (Candidate c : pool) {
            // A question of one or two words matches too much to be a basis for anything.
            if (c.words().size() < 3) {
                continue;
            }
            long hit = c.words().stream().filter(req::contains).count();
            scored.add(new Scored(c, (double) hit / c.words().size()));
        }
        scored.sort(Comparator.comparingDouble(Scored::s).reversed().thenComparing(x -> x.c().ref()));
        if (scored.isEmpty() || scored.get(0).s() < check) {
            return Optional.empty();
        }
        Scored best = scored.get(0);
        Candidate c = best.c();
        boolean clear = scored.size() < 2 || scored.get(1).s() <= best.s() - margin;
        boolean current = c.release() != null && c.release().equals(bidRelease);
        boolean reviewed = c.reviewDue() == null || today == null || !c.reviewDue().isBefore(today);
        // The answer must also speak to most of what the requirement asks, or the extra asks go unanswered.
        long said = req.stream().filter(c.covers()::contains).count();
        boolean covered = req.isEmpty() || (double) said / req.size() >= cover;
        boolean isStrong = best.s() >= strong && clear && current && reviewed && covered;
        String where = c.topic() + " · library answer " + c.ref();
        return Optional.of(new Match(isStrong ? "STRONG" : "CHECK", c.ref(), c.answer(), isStrong ? defaultFit : null,
                where, c.release(), c.sourceText(), best.s()));
    }

    /** Lower-cased content words with a light plural and tense fold, so "clients" meets "client". */
    static Set<String> words(String text) {
        Set<String> out = new LinkedHashSet<>();
        if (text == null) {
            return out;
        }
        for (String w : text.toLowerCase(Locale.ROOT).replace("'s", "").split("[^a-z0-9]+")) {
            if (w.length() < 3 || STOP.contains(w)) {
                continue;
            }
            String s = w;
            if (s.endsWith("ies") && s.length() > 4) {
                s = s.substring(0, s.length() - 3) + "y";
            } else if (s.endsWith("ing") && s.length() > 5) {
                s = s.substring(0, s.length() - 3);
            } else if (s.endsWith("ed") && s.length() > 4) {
                s = s.substring(0, s.length() - 2);
            } else if (s.endsWith("es") && s.length() > 4 && !s.endsWith("ses")) {
                s = s.substring(0, s.length() - 1);
            } else if (s.endsWith("s") && !s.endsWith("ss") && s.length() > 3) {
                s = s.substring(0, s.length() - 1);
            }
            if (!STOP.contains(s)) {
                out.add(s);
            }
        }
        return out;
    }
}
