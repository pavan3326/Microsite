package com.intellect.dealstudio.ai.usecase.research;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.ai.AiProvenanceDao;
import com.intellect.dealstudio.ai.PromptInjectionSanitiser;
import com.intellect.dealstudio.ai.usecase.OutputHandler.RunContext;
import com.intellect.dealstudio.ai.usecase.context.ContextItem;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * Writes research findings as Knowledge Book CANDIDATES (A01, A02, A04; research wave, 12-Dec-2026).
 *
 * Same destination the templated AiResearchAgentEngine used, so the existing Review Queue and Knowledge Book screens
 * show the results unchanged: a SUGGESTED, INTERNAL DS_KNW_FACT, its evidence chain (DS_AI_SOURCE ->
 * DS_AI_SOURCE_VERSION -> DS_AI_EVIDENCE_SPAN -> DS_AI_CLAIM_EVIDENCE) and a PENDING DS_AI_REVIEW_TASK.
 * The difference is that the evidence is now the actual context items the claim cites, not a generic spine document.
 *
 * Rules (spec v0.2):
 *   - section 01 / BR-04: nothing is VERIFIED here. Approving the review task is the only way into the Knowledge Book.
 *   - BR-03 / section 02 "evidence[] (source_id, version, locator ...)": one evidence span per cited context item,
 *     with the item's TABLE:ID in the source URI and its human locator; the excerpt is the item's own data.
 *   - BR-02: the excerpt goes through PromptInjectionSanitiser; a QUARANTINED excerpt makes the grade UNVERIFIED.
 *   - spec 6.2 "Partial failure visible": FACT_KIND says how strong the claim is (OBSERVED = restates a confirmed
 *     record, INFERENCE = derived from internal records, HYPOTHESIS = no direct evidence).
 *   - The execution mode (LIVE_MODEL / DETERMINISTIC_FIXTURE) is written into SOURCE_REF and SOURCE_LOCATOR so the
 *     review queue can label simulated AI without a schema change (no migration needed for this wave).
 * One source row per cited item per run (cached), so ten claims citing the same record share one source.
 */
@Component
public class ResearchFactWriter {

    private final SpineDao spine;
    private final AiProvenanceDao provenance;
    private final PromptInjectionSanitiser sanitiser;
    private final ResearchContextDao dao;
    private final ObjectMapper json;

    public ResearchFactWriter(SpineDao spine, AiProvenanceDao provenance, PromptInjectionSanitiser sanitiser,
                              ResearchContextDao dao, ObjectMapper json) {
        this.spine = spine;
        this.provenance = provenance;
        this.sanitiser = sanitiser;
        this.dao = dao;
        this.json = json;
    }

    /** One run's writing session: holds the per-run source cache. */
    public Session open(RunContext ctx, String legacyJobType) {
        if (ctx.scope().orgId() == null) {
            throw new IllegalStateException(ctx.definition().code() + ": no organisation in scope; facts need an ORG_ID.");
        }
        int superseded = dao.supersedeOpenFacts(ctx.definition().code(), legacyJobType, ctx.scope().orgId(),
                ctx.scope().oppRef(), ctx.actor());
        return new Session(ctx, superseded);
    }

    /** Claim strength, mapped onto DS_KNW_FACT.FACT_KIND and the evidence grade. */
    public enum Strength {
        CONFIRMED("OBSERVED", "STRONG"), INFERRED("INFERENCE", "MODERATE"), HYPOTHESIS("HYPOTHESIS", "WEAK");

        final String factKind;
        final String grade;

        Strength(String factKind, String grade) {
            this.factKind = factKind;
            this.grade = grade;
        }

        public static Strength of(String claimStatus) {
            if (claimStatus == null) return HYPOTHESIS;
            return switch (claimStatus.toUpperCase(Locale.ROOT)) {
                case "CONFIRMED", "VERIFIED_INTERNAL", "USER_CONFIRMED", "EVIDENCED" -> CONFIRMED;
                case "INFERRED", "UNCONFIRMED" -> INFERRED;
                default -> HYPOTHESIS;
            };
        }
    }

    public final class Session {
        private final RunContext ctx;
        private final int superseded;
        private final Map<String, Long> spanByKey = new HashMap<>();
        private final List<Long> factIds = new ArrayList<>();

        private Session(RunContext ctx, int superseded) {
            this.ctx = ctx;
            this.superseded = superseded;
        }

        public int superseded() {
            return superseded;
        }

        public List<Long> factIds() {
            return factIds;
        }

        /**
         * Writes one SUGGESTED fact, links its evidence and opens a PENDING review task.
         *
         * @param category    DS_KNW_FACT.CATEGORY (e.g. STRATEGY, STAKEHOLDER, OPPORTUNITY_HYPOTHESIS)
         * @param statement   the claim (clipped to the 2000-character column)
         * @param strength    claim strength
         * @param evidenceKeys context item keys the claim cites (unknown keys are skipped; the runner already
         *                     rejects outputs that cite keys outside the pack)
         * @param taskKind    FACT_REVIEW | STAKEHOLDER_CANDIDATE | PRIORITY_INSIGHT (V241 check constraint)
         * @param action      recommended reviewer action
         * @return the new fact id
         */
        public long write(String category, String statement, Strength strength, List<String> evidenceKeys,
                          String taskKind, String action) {
            List<ContextItem> cited = new ArrayList<>();
            for (String k : evidenceKeys) ctx.pack().byKey(k).ifPresent(cited::add);
            String locators = String.join("; ", cited.stream().map(ContextItem::locator).distinct().toList());
            String sourceRef = "AI-UC:" + ctx.definition().code() + ":" + ctx.runRef() + ":" + ctx.mode().name();
            String locator = ResearchText.clip((locators.isBlank() ? "no context item" : locators) + " [" + ctx.mode().name() + "]", 300);
            Map<String, Object> fact = spine.insertFact(
                    "KNW-AI-" + shortId(), ctx.scope().orgId(), ctx.scope().oppRef(), category,
                    ResearchText.clip(statement, 2000), strength.factKind, sourceRef, locator, "INTERNAL", null, ctx.actor());
            long factId = ((Number) fact.get("id")).longValue();
            for (ContextItem item : cited) {
                long spanId = spanFor(item);
                String grade = quarantined.getOrDefault(item.key(), false) ? "UNVERIFIED" : strength.grade;
                provenance.linkClaimEvidence(factId, spanId, grade, "SUPPORTING");
            }
            provenance.insertReviewTask("RVW-" + shortId(), ctx.scope().jobId(), factId, ctx.definition().code(),
                    ctx.scope().orgId(), ctx.scope().oppRef(), taskKind, action);
            factIds.add(factId);
            return factId;
        }

        private final Map<String, Boolean> quarantined = new HashMap<>();

        private long spanFor(ContextItem item) {
            Long cachedSpan = spanByKey.get(item.key());
            if (cachedSpan != null) return cachedSpan;
            String raw;
            try {
                raw = json.writeValueAsString(item.data());
            } catch (Exception e) {
                raw = String.valueOf(item.data());
            }
            PromptInjectionSanitiser.SanitiseResult san = sanitiser.sanitise(raw);
            quarantined.put(item.key(), "QUARANTINED".equals(san.status()));
            long sourceId = provenance.insertSource("SRC-" + shortId(), "SPINE_INTERNAL",
                    ResearchText.clip(item.table(), 40), ResearchText.clip(item.locator(), 230),
                    "spine:" + item.ref(), "INTERNAL_CANONICAL", "INTERNAL");
            long versionId = provenance.insertSourceVersion(sourceId, sha256(raw), san.sanitisedText(), san.status(),
                    san.notesSummary());
            long spanId = provenance.insertEvidenceSpan(versionId, item.locator(), san.sanitisedText(),
                    "QUARANTINED".equals(san.status()) ? 0.35 : 0.85);
            spanByKey.put(item.key(), spanId);
            return spanId;
        }
    }

    private static String shortId() {
        return UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
    }

    private static String sha256(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
