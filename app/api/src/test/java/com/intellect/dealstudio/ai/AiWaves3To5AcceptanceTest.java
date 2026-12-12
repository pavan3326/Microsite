package com.intellect.dealstudio.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;

/**
 * Companion 03 AI Waves 3, 4 & 5 Acceptance Suite:
 * - Wave 3 (KN-02): A08 multi-product fitment (use-case run, A09 runs after it); A09 response draft + dependency stale propagation.
 * - Wave 4 (PUB-01): Versioned derived artifacts (A06/A11); blocks direct DRAFT publish; blocks internal-only battlecard publish.
 * - Wave 5: A12/A13 execution, usage ledger, Admin AI Ops overview, and freshness policy toggle.
 */
@SpringBootTest(properties = "dealstudio.jobs.enabled=false")
@ActiveProfiles("local")
@Transactional
class AiWaves3To5AcceptanceTest {

    @Autowired AiJobService jobs;
    @Autowired AiJobWorker worker;
    @Autowired AiWorkflowArtifactsService workflow;
    @Autowired CallerService callers;

    private Caller as(String login) {
        return callers.load(login);
    }

    private void drainWorker() {
        while (worker.processNext()) { /* drain */ }
    }

    @Test
    void wave3_kn02_fitmentEmitsExplicitUnknownAndStalePropagatesOnUpstreamChange() {
        Caller sel = as("sam.okafor");

        jobs.submitJob(sel, Map.of(
                "jobType", "PRODUCT_FITMENT",
                "scopeType", "OPPORTUNITY",
                "scopeRef", "OPP-2027-014",
                "oppRef", "OPP-2027-014"), "w3-a08-fit");

        jobs.submitJob(sel, Map.of(
                "jobType", "RESPONSE_SYNTHESIS",
                "scopeType", "OPPORTUNITY",
                "scopeRef", "OPP-2027-014",
                "oppRef", "OPP-2027-014"), "w3-a09-resp");

        drainWorker();

        Map<String, Object> fitRes = workflow.listFitment(sel, "OPP-2027-014");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> fitItems = (List<Map<String, Object>>) fitRes.get("items");
        assertThat(fitItems).isNotEmpty();
        // 12-Dec-2026 (feat/ai-usecases-delivery): A08 now classifies each committed requirement line against approved
        // answers (FIT / PARTIAL / GAP / UNKNOWN), so "all UNKNOWN" no longer holds. Every row must come from a use-case
        // run, carry a valid status and a source requirement line, and start PROPOSED for human review.
        assertThat(fitItems).allSatisfy(f -> {
            assertThat(f.get("fitStatus")).isIn("FIT", "PARTIAL", "GAP", "UNKNOWN");
            assertThat(f.get("runId")).isNotNull();
            assertThat(f.get("sourceTable")).isEqualTo("DS_BID_REQUIREMENT_LINE");
            assertThat(f.get("reviewStatus")).isEqualTo("PROPOSED");
        });

        // Propagate staleness on PRODUCT_SCOPE change (KN-02)
        Map<String, Object> staleRes = workflow.propagateStale(sel, Map.of(
                "sourceType", "PRODUCT_SCOPE",
                "sourceId", "OPP-2027-014",
                "reason", "RFP Amendment 2 added new regulatory residency requirement"));
        assertThat(((Number) staleRes.get("affectedCount")).intValue()).isGreaterThanOrEqualTo(2);

        Map<String, Object> afterFit = workflow.listFitment(sel, "OPP-2027-014");
        assertThat(((Number) afterFit.get("staleCount")).longValue()).isGreaterThanOrEqualTo(1L);

        Map<String, Object> afterArt = workflow.listArtifacts(sel, "OPP-2027-014");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> arts = (List<Map<String, Object>>) afterArt.get("items");
        assertThat(arts).anySatisfy(a -> {
            assertThat(a.get("artifactKind")).isEqualTo("RESPONSE_DRAFT");
            assertThat(a.get("stale")).isEqualTo(true);
        });
    }

    @Test
    void wave4_pub01_publicationBoundaryBlocksDraftsAndInternalBattlecards() {
        Caller sel = as("sam.okafor");

        jobs.submitJob(sel, Map.of(
                "jobType", "COLLATERAL_DRAFT",
                "scopeType", "OPPORTUNITY",
                "scopeRef", "OPP-2027-014",
                "oppRef", "OPP-2027-014"), "w4-a11-col");

        jobs.submitJob(sel, Map.of(
                "jobType", "COMPETITIVE_INTEL",
                "scopeType", "OPPORTUNITY",
                "scopeRef", "OPP-2027-014",
                "oppRef", "OPP-2027-014"), "w4-a06-comp");

        drainWorker();

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> arts = (List<Map<String, Object>>) workflow.listArtifacts(sel, "OPP-2027-014").get("items");

        Map<String, Object> collateral = arts.stream()
                .filter(a -> "COLLATERAL_DRAFT".equals(a.get("artifactKind")))
                .findFirst().orElseThrow();
        long colId = ((Number) collateral.get("id")).longValue();

        // PUB-01: Direct publish from DRAFT must fail
        assertThatThrownBy(() -> workflow.publishArtifact(sel, colId))
                .isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).code())
                .isEqualTo(ErrorCode.LIFECYCLE_STATE);

        // Explicit human approval -> APPROVED_INTERNAL -> then publish -> PUBLISHED_TO_ROOM
        Map<String, Object> approved = workflow.approveArtifact(sel, colId);
        assertThat(approved.get("approvalStatus")).isEqualTo("APPROVED_INTERNAL");

        Map<String, Object> published = workflow.publishArtifact(sel, colId);
        assertThat(published.get("approvalStatus")).isEqualTo("PUBLISHED_TO_ROOM");
        assertThat(published.get("visibility")).isEqualTo("CLIENT_READY");

        // PUB-01: Competitive battlecard is strictly internal even after approval
        Map<String, Object> battlecard = arts.stream()
                .filter(a -> "COMPETITIVE_BATTLECARD".equals(a.get("artifactKind")))
                .findFirst().orElseThrow();
        long bcId = ((Number) battlecard.get("id")).longValue();
        workflow.approveArtifact(sel, bcId);

        assertThatThrownBy(() -> workflow.publishArtifact(sel, bcId))
                .isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).code())
                .isEqualTo(ErrorCode.NO_PERMISSION);
    }

    @Test
    void wave5_opsOverviewTracksUsageAndFreshnessPoliciesToggleCleanly() {
        Caller sel = as("sam.okafor");

        jobs.submitJob(sel, Map.of(
                "jobType", "ENGAGEMENT_SUMMARY",
                "scopeType", "OPPORTUNITY",
                "scopeRef", "OPP-2027-014",
                "oppRef", "OPP-2027-014"), "w5-a12-eng");

        jobs.submitJob(sel, Map.of(
                "jobType", "OUTCOME_LEARNING",
                "scopeType", "OPPORTUNITY",
                "scopeRef", "OPP-2027-014",
                "oppRef", "OPP-2027-014"), "w5-a13-learn");

        drainWorker();

        Map<String, Object> ops = workflow.opsOverview(sel);
        @SuppressWarnings("unchecked")
        Map<String, Object> metrics = (Map<String, Object>) ops.get("metrics");
        assertThat(((Number) metrics.get("totalJobs")).intValue()).isGreaterThanOrEqualTo(2);
        assertThat(((Number) metrics.get("totalUnitsUsed")).intValue()).isGreaterThanOrEqualTo(2);

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> policies = (List<Map<String, Object>>) ops.get("policies");
        assertThat(policies).hasSizeGreaterThanOrEqualTo(4);

        Map<String, Object> toggled = workflow.togglePolicy(sel, "ENGAGEMENT_WEEKLY_7D", false);
        assertThat(toggled.get("enabled")).isEqualTo(false);
    }
}
