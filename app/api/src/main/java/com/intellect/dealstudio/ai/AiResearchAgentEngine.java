package com.intellect.dealstudio.ai;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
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
 *
 * 12-Dec-2026 (AI use cases, research wave): A01 / A02 / A04 no longer run here. The templated statements this class
 * wrote ("Pursuit baseline verified against canonical spine ...", "Strategic alignment baseline ...", "Buying
 * committee coverage ...") are replaced by the use-case definitions A01, A02 and A04 (resources/ai/usecases/), which
 * AiJobWorker routes through UseCaseRunner. Their output handlers (ai.usecase.research) write to the same
 * DS_KNW_FACT + evidence chain + DS_AI_REVIEW_TASK queue, but from the opportunity's actual records and with one
 * evidence span per cited record. The org-creating fallback (ensureOrgId) is removed with it: an AI run must not
 * create canonical organisations (spec v0.2 section 01). What stays is the untrusted-source ingestion helper below
 * (SEC-02 / SEC-03), still used for externally sourced candidates.
 */
@Service
public class AiResearchAgentEngine {

    private final SpineDao spineDao;
    private final AiProvenanceDao provenanceDao;
    private final PromptInjectionSanitiser sanitiser;

    public AiResearchAgentEngine(
            SpineDao spineDao,
            AiProvenanceDao provenanceDao,
            PromptInjectionSanitiser sanitiser) {
        this.spineDao = spineDao;
        this.provenanceDao = provenanceDao;
        this.sanitiser = sanitiser;
    }

    /**
     * Removed 12-Dec-2026: PROSPECT_RESEARCH, STRATEGIC_PRIORITIES and STAKEHOLDER_MAP run through their use-case
     * definitions (A01, A02, A04). Reaching here means a definition failed to register: fail loudly, write nothing.
     */
    public int executeCandidates(long jobId, Map<String, Object> job, String oppRef, String actor) {
        throw new IllegalStateException(job.get("jobType")
                + " must run through its use-case definition (UseCaseRunner), not the legacy templated path.");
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
