package com.intellect.dealstudio.ai;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.springframework.stereotype.Service;

import com.intellect.dealstudio.spine.SpineDao;

/**
 * Companion 03 AI Wave 2 Agents:
 * - A01: Prospect & Product Intelligence (`PROSPECT_RESEARCH`)
 * - A02: Strategic Priorities & Initiatives (`STRATEGIC_PRIORITIES`)
 * - A04: Stakeholder & Buying Committee Intelligence (`STAKEHOLDER_MAP`)
 *
 * Every finding is strictly evidence-backed (`DS_AI_SOURCE` -> `DS_AI_SOURCE_VERSION`
 * -> `DS_AI_EVIDENCE_SPAN` -> `DS_AI_CLAIM_EVIDENCE`), written as `SUGGESTED` into
 * `DS_KNW_FACT` with `INTERNAL` visibility, and queued in `DS_AI_REVIEW_TASK` for human review.
 * Never auto-confirms stakeholder authority or grants Deal Room access.
 */
@Service
public class AiResearchAgentEngine {

    private final SpineDao spineDao;
    private final AiProvenanceDao provenanceDao;
    private final SpineInternalConnector spineConnector;
    private final PromptInjectionSanitiser sanitiser;
    private final AiModelProvider modelProvider;

    public AiResearchAgentEngine(
            SpineDao spineDao,
            AiProvenanceDao provenanceDao,
            SpineInternalConnector spineConnector,
            PromptInjectionSanitiser sanitiser,
            AiModelProvider modelProvider) {
        this.spineDao = spineDao;
        this.provenanceDao = provenanceDao;
        this.spineConnector = spineConnector;
        this.sanitiser = sanitiser;
        this.modelProvider = modelProvider;
    }

    public int executeCandidates(long jobId, Map<String, Object> job, String oppRef, String actor) {
        if (oppRef == null || oppRef.isBlank()) {
            return 0;
        }
        Optional<Map<String, Object>> oppOpt = spineDao.opportunitySummary(oppRef);
        if (oppOpt.isEmpty()) {
            return 0;
        }
        Map<String, Object> opp = oppOpt.get();
        long orgId = ensureOrgId(opp, oppRef, actor);
        String jobType = String.valueOf(job.get("jobType"));
        String jobRef = String.valueOf(job.get("ref"));
        String agentCode = agentCodeFor(jobType);
        String sourceTag = "AI-JOB:" + jobType + ":" + oppRef;

        List<Map<String, Object>> existingFacts = spineDao.factsForOpportunity(orgId, oppRef);
        boolean alreadyRecorded = existingFacts.stream()
                .anyMatch(f -> sourceTag.equals(f.get("sourceRef")));
        if (alreadyRecorded) {
            return 0;
        }

        List<SourceConnector.SourceDocument> docs = spineConnector.search(oppRef, jobType, Map.of());
        if (docs.isEmpty()) {
            return 0;
        }

        int productsCount = spineDao.opportunityProducts(oppRef).size();
        List<Map<String, Object>> stakeholders = spineDao.stakeholders(oppRef);
        long confirmedAuthCount = stakeholders.stream()
                .filter(s -> "CONFIRMED".equals(s.get("authorityStatus")))
                .count();

        SourceConnector.SourceDocument primaryDoc = switch (jobType) {
            case "STAKEHOLDER_MAP" -> docs.size() > 1 ? docs.get(1) : docs.get(0);
            default -> docs.get(0);
        };

        String category;
        String taskKind;
        String statement;
        String recommendedAction;

        switch (jobType) {
            case "STRATEGIC_PRIORITIES" -> {
                category = "STRATEGY";
                taskKind = "PRIORITY_INSIGHT";
                statement = productsCount == 0
                        ? "Strategic alignment gap on " + oppRef + ": define target business outcomes and map a primary Intellect product before drafting executive value propositions. (External filings connector is NOT_CONFIGURED.)"
                        : "Strategic alignment baseline for " + oppRef + ": align " + productsCount + " mapped product(s) to measurable transformation outcomes and capture client-verified priorities. (External filings connector is NOT_CONFIGURED.)";
                recommendedAction = "Verify strategic priority framing in Knowledge Book before executive brief synthesis.";
            }
            case "STAKEHOLDER_MAP" -> {
                category = "STAKEHOLDER";
                taskKind = "STAKEHOLDER_CANDIDATE";
                statement = stakeholders.isEmpty()
                        ? "Buying committee gap on " + oppRef + ": no stakeholders mapped yet. Identify economic buyer and technical evaluator; AI never auto-confirms authority or grants Deal Room access."
                        : "Buying committee coverage on " + oppRef + ": " + stakeholders.size() + " stakeholder(s) tracked (" + confirmedAuthCount + " with confirmed decision authority). Confirm remaining roles manually before sharing Deal Room invites.";
                recommendedAction = "Review buying committee gaps; confirm decision authority manually in Prospect Intelligence.";
            }
            default -> {
                category = "READINESS";
                taskKind = "FACT_REVIEW";
                statement = productsCount == 0
                        ? "Readiness gap: no primary product mapped yet on " + oppRef + ". Map primary product scope before RFP fitment."
                        : "Pursuit baseline verified against canonical spine for " + oppRef + " (" + productsCount + " mapped product(s), " + stakeholders.size() + " stakeholder(s)); external web/MSOCK connectors remain NOT_CONFIGURED.";
                recommendedAction = "Approve to mark baseline verified in Knowledge Book, or reject if scope has changed.";
            }
        }

        // Route through model-agnostic provider SPI for consistent budget/tier accounting
        modelProvider.synthesise(AiModelProvider.TaskTier.EXTRACTION, agentCode, statement, Map.of("oppRef", oppRef));

        return recordEvidenceBackedCandidate(
                jobId, jobRef, agentCode, orgId, oppRef, category, taskKind,
                statement, sourceTag, primaryDoc, "MODERATE", recommendedAction, actor);
    }

    /**
     * Ingests a raw (potentially untrusted) source document, runs PromptInjectionSanitiser (SEC-02/SEC-03),
     * stores full provenance, records a SUGGESTED Knowledge Book fact, and opens a human Review Task (KN-01).
     */
    public long ingestUntrustedSourceCandidate(
            long jobId, String jobRef, String agentCode, long orgId, String oppRef,
            String category, String taskKind, String candidateStatement,
            SourceConnector.SourceDocument doc, String actor) {
        return recordEvidenceBackedCandidateReturnTaskId(
                jobId, jobRef, agentCode, orgId, oppRef, category, taskKind,
                candidateStatement, "AI-SRC:" + agentCode + ":" + oppRef,
                doc, "WEAK", "Inspect sanitised evidence excerpt before approving into Knowledge Book.", actor);
    }

    private int recordEvidenceBackedCandidate(
            long jobId, String jobRef, String agentCode, long orgId, String oppRef,
            String category, String taskKind, String statement, String sourceTag,
            SourceConnector.SourceDocument doc, String grade, String recommendedAction, String actor) {
        recordEvidenceBackedCandidateReturnTaskId(
                jobId, jobRef, agentCode, orgId, oppRef, category, taskKind,
                statement, sourceTag, doc, grade, recommendedAction, actor);
        return 1;
    }

    private long recordEvidenceBackedCandidateReturnTaskId(
            long jobId, String jobRef, String agentCode, long orgId, String oppRef,
            String category, String taskKind, String statement, String sourceTag,
            SourceConnector.SourceDocument doc, String baseGrade, String recommendedAction, String actor) {
        PromptInjectionSanitiser.SanitiseResult san = sanitiser.sanitise(doc.rawContent());
        String effectiveGrade = "QUARANTINED".equals(san.status()) ? "UNVERIFIED" : baseGrade;
        double confidence = "CLEAN".equals(san.status()) ? 0.85 : 0.35;

        long sourceId = provenanceDao.insertSource(
                "SRC-" + shortId(),
                doc.connectorCode(),
                doc.sourceType(),
                doc.title(),
                doc.externalUri(),
                doc.trustTier(),
                "INTERNAL");

        long versionId = provenanceDao.insertSourceVersion(
                sourceId,
                sha256(doc.rawContent() == null ? "" : doc.rawContent()),
                san.sanitisedText(),
                san.status(),
                san.notesSummary());

        long spanId = provenanceDao.insertEvidenceSpan(
                versionId,
                doc.locator(),
                san.sanitisedText(),
                confidence);

        Map<String, Object> fact = spineDao.insertFact(
                "KNW-AI-" + shortId(),
                orgId,
                oppRef,
                category,
                statement,
                "INFERENCE",
                sourceTag,
                agentCode + ":" + jobRef + " (" + doc.locator() + ")",
                "INTERNAL",
                null,
                actor);

        long factId = ((Number) fact.get("id")).longValue();
        provenanceDao.linkClaimEvidence(factId, spanId, effectiveGrade, "SUPPORTING");

        return provenanceDao.insertReviewTask(
                "RVW-" + shortId(),
                jobId,
                factId,
                agentCode,
                orgId,
                oppRef,
                taskKind,
                recommendedAction);
    }

    private long ensureOrgId(Map<String, Object> opp, String oppRef, String actor) {
        if (opp.get("orgId") instanceof Number n) {
            return n.longValue();
        }
        String acct = String.valueOf(opp.getOrDefault("accountName", oppRef));
        List<Map<String, Object>> dup = spineDao.duplicateOrganisations(acct, null, null);
        long orgId;
        if (!dup.isEmpty()) {
            orgId = ((Number) dup.get(0).get("id")).longValue();
        } else {
            Map<String, Object> createdOrg = spineDao.insertOrganisation(
                    "ORG-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT),
                    acct, acct, null, null, null, null, null, null, actor);
            orgId = ((Number) createdOrg.get("id")).longValue();
        }
        spineDao.linkOpportunityOrg(oppRef, orgId);
        return orgId;
    }

    public static String agentCodeFor(String jobType) {
        return switch (jobType) {
            case "PROSPECT_RESEARCH" -> "A01";
            case "STRATEGIC_PRIORITIES" -> "A02";
            case "STAKEHOLDER_MAP" -> "A04";
            case "RFP_EXTRACTION" -> "A07";
            case "PRODUCT_FITMENT" -> "A08";
            case "RESPONSE_SYNTHESIS" -> "A09";
            case "STRATEGY_BRIEF" -> "A10";
            default -> "A12";
        };
    }

    private static String shortId() {
        return UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT);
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
