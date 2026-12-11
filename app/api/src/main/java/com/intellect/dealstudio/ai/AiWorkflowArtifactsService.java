package com.intellect.dealstudio.ai;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.jobs.OutboxService;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * Companion 03 AI Waves 3, 4, and 5 orchestration & governance service:
 * - Wave 3: Agents A07 (RFP extraction), A08 (multi-product fitment with explicit UNKNOWN),
 *   A09 (cited response synthesis), and KN-02 dependency stale propagation.
 * - Wave 4: Agents A03/A05/A06/A10/A11 versioned derived artifacts + strict PUB-01 publication gate.
 * - Wave 5: Agents A12/A13 engagement & outcome learning, usage ledger, and Admin AI Ops console.
 */
@Service
public class AiWorkflowArtifactsService {

    private static final Set<String> WRITE_ROLES = Set.of("SEL", "FNL", "TCH", "BMG", "FAP", "ADM", "SOP", "PLA", "CED");
    private static final List<String> ALLOWED_SCREENS = List.of(
            "DS-STU-01", "DS-SEL-04", "DS-SEL-05", "DS-SEL-08", "DS-BID-01", "DS-BID-11", "DS-MTG-01");

    private final AiWorkflowArtifactsDao dao;
    private final AiProvenanceService provenanceService;
    private final SpineDao spineDao;
    private final AiModelProvider modelProvider;
    private final FieldPolicyService policy;
    private final OutboxService outbox;

    public AiWorkflowArtifactsService(
            AiWorkflowArtifactsDao dao,
            AiProvenanceService provenanceService,
            SpineDao spineDao,
            AiModelProvider modelProvider,
            FieldPolicyService policy,
            OutboxService outbox) {
        this.dao = dao;
        this.provenanceService = provenanceService;
        this.spineDao = spineDao;
        this.modelProvider = modelProvider;
        this.policy = policy;
        this.outbox = outbox;
    }

    /** Executed by AiJobWorker for Wave 3, 4, and 5 job types. Returns count of reviewable outputs created. */
    @Transactional
    public int executeWorkflowAgent(long jobId, Map<String, Object> job, String oppRef, String actor) {
        String jobType = String.valueOf(job.get("jobType"));
        String agentCode = agentCodeFor(jobType);
        String effectiveOpp = (oppRef == null || oppRef.isBlank()) ? String.valueOf(job.get("scopeRef")) : oppRef;
        int inputRev = job.get("inputRevision") instanceof Number n ? n.intValue() : 1;

        List<Map<String, Object>> products = spineDao.opportunityProducts(effectiveOpp);
        List<Map<String, Object>> stakeholders = spineDao.stakeholders(effectiveOpp);
        Long firstFactId = firstFactId(effectiveOpp);

        int created = 0;

        switch (jobType) {
            case "RFP_EXTRACTION" -> {
                // A07: Extract baseline requirement items and link to RFP_REVISION for amendment diffing
                String prodCode = products.isEmpty() ? "UNMAPPED_PRODUCT" : String.valueOf(products.get(0).get("productCode"));
                long fitId = dao.insertFitment(
                        "FIT-" + shortId(), jobId, effectiveOpp, prodCode,
                        "REQ-SEC-01",
                        "Client RFP requirement extracted (Rev " + inputRev + "): multi-entity auditability and regional data residency.",
                        "UNKNOWN",
                        "Extracted by A07 from RFP Rev " + inputRev + ". Capability verdict set to UNKNOWN until verified against MSOCK/Sherlock or functional lead review.",
                        firstFactId, inputRev);
                dao.insertDependency(effectiveOpp, "RFP_REVISION", effectiveOpp + ":rev:" + inputRev, "FITMENT", fitId);
                if (firstFactId != null) {
                    dao.insertDependency(effectiveOpp, "FACT", String.valueOf(firstFactId), "FITMENT", fitId);
                }
                created = 1;
            }
            case "PRODUCT_FITMENT" -> {
                // A08: Multi-product capability fitment — explicitly emits UNKNOWN when MSOCK/Sherlock is NOT_CONFIGURED
                if (products.isEmpty()) {
                    long fitId = dao.insertFitment(
                            "FIT-" + shortId(), jobId, effectiveOpp, "UNMAPPED_PRODUCT",
                            "REQ-FIT-01",
                            "Core platform capability fitment check.",
                            "UNKNOWN",
                            "No Intellect product mapped on " + effectiveOpp + " yet and MSOCK/Sherlock connector is NOT_CONFIGURED. Explicit UNKNOWN emitted (no fabricated FIT).",
                            firstFactId, inputRev);
                    dao.insertDependency(effectiveOpp, "PRODUCT_SCOPE", effectiveOpp, "FITMENT", fitId);
                    created = 1;
                } else {
                    int idx = 1;
                    for (Map<String, Object> prod : products) {
                        String pCode = String.valueOf(prod.get("productCode"));
                        String pName = String.valueOf(prod.get("productName"));
                        long fitId = dao.insertFitment(
                                "FIT-" + shortId(), jobId, effectiveOpp, pCode,
                                "REQ-CAP-0" + idx++,
                                pName + " capability alignment for " + effectiveOpp + " (" + prod.get("assocRole") + ").",
                                "UNKNOWN",
                                "MSOCK/Sherlock connector is NOT_CONFIGURED; A08 explicitly marks unverified capability fitment as UNKNOWN for functional lead sign-off.",
                                firstFactId, inputRev);
                        dao.insertDependency(effectiveOpp, "PRODUCT_SCOPE", effectiveOpp, "FITMENT", fitId);
                        if (firstFactId != null) {
                            dao.insertDependency(effectiveOpp, "FACT", String.valueOf(firstFactId), "FITMENT", fitId);
                        }
                        created++;
                    }
                }
            }
            case "RESPONSE_SYNTHESIS" -> {
                created = createVersionedArtifact(jobId, "A09", effectiveOpp, "RESPONSE_DRAFT",
                        "Cited RFP Response Draft — " + effectiveOpp,
                        "## Executive Response Draft (" + effectiveOpp + ")\n\n"
                                + "- Mapped products: " + products.size() + "\n"
                                + "- Citations: " + (firstFactId != null ? "DS_KNW_FACT #" + firstFactId : "Pending verified Knowledge Book facts") + "\n"
                                + "- Governance: Internal draft only (`PUB-01`). Requires human approval before Deal Room publication.\n",
                        firstFactId, actor);
            }
            case "TECH_LANDSCAPE" -> {
                created = createVersionedArtifact(jobId, "A03", effectiveOpp, "TECH_LANDSCAPE",
                        "A03 Technical & Architecture Landscape — " + effectiveOpp,
                        "## Technical & Architecture Landscape (" + effectiveOpp + ")\n\n"
                                + "- Mapped Intellect products: " + products.size() + "\n"
                                + "- Integration & residency notes: Pending client architecture pack upload; external connectors NOT_CONFIGURED.\n",
                        firstFactId, actor);
            }
            case "REGULATORY_BRIEF" -> {
                created = createVersionedArtifact(jobId, "A05", effectiveOpp, "REGULATORY_BRIEF",
                        "A05 Regulatory & Compliance Brief — " + effectiveOpp,
                        "## Regulatory & Compliance Brief (" + effectiveOpp + ")\n\n"
                                + "- Scope: Internal compliance checklist for " + effectiveOpp + ".\n"
                                + "- Status: Draft requires legal/risk sign-off before client sharing (`PUB-01`).\n",
                        firstFactId, actor);
            }
            case "COMPETITIVE_INTEL" -> {
                created = createVersionedArtifact(jobId, "A06", effectiveOpp, "COMPETITIVE_BATTLECARD",
                        "A06 Competitive Battlecard — " + effectiveOpp,
                        "## Competitive Battlecard (" + effectiveOpp + ")\n\n"
                                + "- Strictly INTERNAL visibility — never auto-published to Deal Room.\n"
                                + "- Differentiators anchored to canonical spine (" + products.size() + " product(s), " + stakeholders.size() + " stakeholder(s)).\n",
                        firstFactId, actor);
            }
            case "STRATEGY_BRIEF" -> {
                created = createVersionedArtifact(jobId, "A10", effectiveOpp, "WIN_STRATEGY",
                        "A10 Win Strategy & Executive Brief — " + effectiveOpp,
                        "## Win Strategy Brief (" + effectiveOpp + ")\n\n"
                                + "- Buying committee coverage: " + stakeholders.size() + " stakeholder(s).\n"
                                + "- Recommended next move: Verify Knowledge Book gaps and confirm decision authority before Deal Room sharing.\n",
                        firstFactId, actor);
            }
            case "COLLATERAL_DRAFT" -> {
                created = createVersionedArtifact(jobId, "A11", effectiveOpp, "COLLATERAL_DRAFT",
                        "A11 Client Collateral Draft — " + effectiveOpp,
                        "## Client Value Story & Collateral Draft (" + effectiveOpp + ")\n\n"
                                + "- Drafted for internal review (`APPROVAL_STATUS=DRAFT`).\n"
                                + "- Publication Gate (`PUB-01`): Must be approved by an authorised Deal Studio user before publishing to Deal Room.\n",
                        firstFactId, actor);
            }
            case "ENGAGEMENT_SUMMARY" -> {
                created = createVersionedArtifact(jobId, "A12", effectiveOpp, "ENGAGEMENT_SUMMARY",
                        "A12 Permitted Engagement Intelligence Digest — " + effectiveOpp,
                        "## Engagement Intelligence Digest (" + effectiveOpp + ")\n\n"
                                + "- Summarises permitted Deal Room engagement signals and buying committee coverage (" + stakeholders.size() + " stakeholder(s)).\n"
                                + "- Cadence: Weekly refresh policy (`ENGAGEMENT_WEEKLY_7D`).\n",
                        firstFactId, actor);
            }
            case "OUTCOME_LEARNING" -> {
                created = createVersionedArtifact(jobId, "A13", effectiveOpp, "OUTCOME_LESSON",
                        "A13 Outcome Learning & Handover Lessons — " + effectiveOpp,
                        "## Outcome Learning Candidate (" + effectiveOpp + ")\n\n"
                                + "- Captures reusable lessons from pursuit decisions, baselines, and handover commitments for internal Knowledge Library curation.\n",
                        firstFactId, actor);
            }
            default -> created = 0;
        }

        AiModelProvider.ModelSynthesisResult syn = modelProvider.synthesise(
                AiModelProvider.TaskTier.SYNTHESIS, agentCode, jobType + " for " + effectiveOpp, Map.of("oppRef", effectiveOpp));
        dao.insertUsage(jobId, agentCode, effectiveOpp, syn.providerCode(), syn.modelLabel(), syn.estimatedUnits(),
                syn.fixtureMode() ? 0.0 : syn.estimatedUnits() * 0.002);

        return created;
    }

    private int createVersionedArtifact(long jobId, String agentCode, String oppRef, String kind,
                                        String title, String contentMd, Long factId, String actor) {
        int nextVer = dao.nextArtifactVersion(oppRef, kind);
        String citations = factId == null ? "[]" : "[{\"factId\":" + factId + "}]";
        long artId = dao.insertArtifact(
                "ART-" + shortId(), jobId, agentCode, oppRef, kind, title, nextVer, contentMd, citations, actor);
        if (factId != null) {
            dao.insertDependency(oppRef, "FACT", String.valueOf(factId), "DERIVED_ARTIFACT", artId);
        }
        dao.insertDependency(oppRef, "PRODUCT_SCOPE", oppRef, "DERIVED_ARTIFACT", artId);
        return 1;
    }

    // ------------------------------------------------------------------ REST Endpoints

    public Map<String, Object> listFitment(Caller c, String oppRef) {
        requireRead(c);
        List<Map<String, Object>> items = dao.listFitment(blankNull(oppRef));
        long staleCount = items.stream().filter(i -> Boolean.TRUE.equals(i.get("stale"))).count();
        long unknownCount = items.stream().filter(i -> "UNKNOWN".equals(i.get("fitStatus"))).count();
        return Map.of("items", items, "staleCount", staleCount, "unknownCount", unknownCount);
    }

    @Transactional
    public Map<String, Object> propagateStale(Caller c, Map<String, Object> body) {
        requireWrite(c);
        String sourceType = required(body, "sourceType", "Provide sourceType (FACT, RFP_REVISION, or PRODUCT_SCOPE).")
                .toUpperCase(Locale.ROOT);
        if (!Set.of("FACT", "RFP_REVISION", "PRODUCT_SCOPE").contains(sourceType)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Unsupported dependency sourceType: " + sourceType, "sourceType");
        }
        String sourceId = required(body, "sourceId", "Provide sourceId.");
        String reason = blankNull(body.get("reason"));
        if (reason == null) {
            reason = "Upstream " + sourceType + " (" + sourceId + ") changed — refresh AI outputs before approval or publication.";
        }
        int affected = dao.markDependentsStale(sourceType, sourceId, reason);
        outbox.publish("AiDependentsMarkedStale", sourceType, sourceId, Map.of(
                "affected", affected, "reason", reason, "actor", c.login()));
        return Map.of("sourceType", sourceType, "sourceId", sourceId, "affectedCount", affected, "reason", reason);
    }

    public Map<String, Object> listArtifacts(Caller c, String oppRef) {
        requireRead(c);
        List<Map<String, Object>> items = dao.listArtifacts(blankNull(oppRef));
        return Map.of("items", items);
    }

    @Transactional
    public Map<String, Object> approveArtifact(Caller c, long artifactId) {
        requireWrite(c);
        Map<String, Object> art = dao.findArtifact(artifactId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "AI derived artifact not found."));
        if (Boolean.TRUE.equals(art.get("stale"))) {
            throw new ApiException(ErrorCode.LIFECYCLE_STATE,
                    "This draft is marked STALE due to an upstream change. Re-run the agent before approving.");
        }
        dao.approveArtifact(artifactId, c.login());
        outbox.publish("AiArtifactApproved", "OPPORTUNITY", String.valueOf(art.get("oppRef")),
                Map.of("artifactId", artifactId, "ref", art.get("ref"), "actor", c.login()));
        return dao.findArtifact(artifactId).orElseThrow();
    }

    /** PUB-01: Strict Deal Room publication boundary — blocks unapproved DRAFTs or STALE artifacts. */
    @Transactional
    public Map<String, Object> publishArtifact(Caller c, long artifactId) {
        requireWrite(c);
        Map<String, Object> art = dao.findArtifact(artifactId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "AI derived artifact not found."));
        if (Boolean.TRUE.equals(art.get("stale"))) {
            throw new ApiException(ErrorCode.LIFECYCLE_STATE,
                    "Cannot publish a STALE AI artifact to Deal Room. Refresh and re-approve first (PUB-01).");
        }
        String status = String.valueOf(art.get("approvalStatus"));
        if (!"APPROVED_INTERNAL".equals(status)) {
            throw new ApiException(ErrorCode.LIFECYCLE_STATE,
                    "AI drafts cannot be published directly to Deal Room. Complete explicit human approval first (PUB-01).");
        }
        if ("COMPETITIVE_BATTLECARD".equals(art.get("artifactKind"))) {
            throw new ApiException(ErrorCode.NO_PERMISSION,
                    "Competitive battlecards are strictly internal and cannot be published to a client Deal Room (PUB-01).");
        }
        dao.publishArtifact(artifactId, c.login());
        outbox.publish("AiArtifactPublishedToRoom", "OPPORTUNITY", String.valueOf(art.get("oppRef")),
                Map.of("artifactId", artifactId, "ref", art.get("ref"), "actor", c.login()));
        return dao.findArtifact(artifactId).orElseThrow();
    }

    public Map<String, Object> opsOverview(Caller c) {
        requireRead(c);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("metrics", dao.opsMetrics());
        out.put("policies", dao.listPolicies());
        out.put("readiness", provenanceService.connectorReadiness(c));
        return out;
    }

    @Transactional
    public Map<String, Object> togglePolicy(Caller c, String policyCode, boolean enabled) {
        requireWrite(c);
        int updated = dao.togglePolicy(policyCode, enabled, c.login());
        if (updated == 0) {
            throw new ApiException(ErrorCode.NOT_FOUND, "Refresh policy not found: " + policyCode);
        }
        return Map.of("policyCode", policyCode, "enabled", enabled, "policies", dao.listPolicies());
    }

    public void recordUsage(long jobId, String agentCode, String oppRef, int units) {
        dao.insertUsage(jobId, agentCode, oppRef, modelProvider.providerCode(),
                modelProvider.isLiveModelConfigured() ? "enterprise-llm" : "local-deterministic-adapter",
                units, modelProvider.isLiveModelConfigured() ? units * 0.002 : 0.0);
    }

    private Long firstFactId(String oppRef) {
        return spineDao.opportunitySummary(oppRef)
                .map(opp -> opp.get("orgId") instanceof Number n ? n.longValue() : null)
                .map(orgId -> spineDao.factsForOpportunity(orgId, oppRef))
                .filter(list -> !list.isEmpty())
                .map(list -> ((Number) list.get(0).get("id")).longValue())
                .orElse(null);
    }

    public static String agentCodeFor(String jobType) {
        return switch (jobType) {
            case "PROSPECT_RESEARCH" -> "A01";
            case "STRATEGIC_PRIORITIES" -> "A02";
            case "TECH_LANDSCAPE" -> "A03";
            case "STAKEHOLDER_MAP" -> "A04";
            case "REGULATORY_BRIEF" -> "A05";
            case "COMPETITIVE_INTEL" -> "A06";
            case "RFP_EXTRACTION" -> "A07";
            case "PRODUCT_FITMENT" -> "A08";
            case "RESPONSE_SYNTHESIS" -> "A09";
            case "STRATEGY_BRIEF" -> "A10";
            case "COLLATERAL_DRAFT" -> "A11";
            case "ENGAGEMENT_SUMMARY" -> "A12";
            case "OUTCOME_LEARNING" -> "A13";
            default -> "A01";
        };
    }

    private void requireRead(Caller c) {
        if (c == null || c.roles().isEmpty()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Sign in with an authorised Deal Studio role.");
        }
        policy.requireAnyScreen(ALLOWED_SCREENS, c.roles());
    }

    private void requireWrite(Caller c) {
        requireRead(c);
        boolean allowed = c.roles().stream().anyMatch(WRITE_ROLES::contains);
        if (!allowed) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Your role has read-only access to AI workflow actions.");
        }
    }

    private static String required(Map<String, Object> body, String field, String detail) {
        String v = body == null ? null : blankNull(body.get(field));
        if (v == null) throw new ApiException(ErrorCode.VAL_REQ, detail, field);
        return v;
    }

    private static String blankNull(Object v) {
        if (v == null) return null;
        String s = String.valueOf(v).trim();
        return s.isEmpty() ? null : s;
    }

    private static String shortId() {
        return UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT);
    }
}
