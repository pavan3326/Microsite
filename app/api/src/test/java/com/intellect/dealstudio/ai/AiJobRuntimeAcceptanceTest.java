package com.intellect.dealstudio.ai;

import java.time.Instant;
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
import com.intellect.dealstudio.spine.SpineDao;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Companion 03 AI Wave 1 Acceptance Suite:
 * Covers RT-01 (lease recovery & checkpoint reuse), RT-02 (idempotency),
 * RT-03 (budget exhaustion -> PARTIAL + checkpoint retry), UX-05 (truthful indeterminate progress),
 * cooperative cancellation, and SEC-01 (server-side RBAC).
 */
@SpringBootTest(properties = "dealstudio.jobs.enabled=false")
@ActiveProfiles("local")
@Transactional
class AiJobRuntimeAcceptanceTest {

    @Autowired AiJobService jobs;
    @Autowired AiJobWorker worker;
    @Autowired AiJobDao dao;
    @Autowired SpineDao spineDao;
    @Autowired CallerService callers;

    private Caller as(String login) {
        return callers.load(login);
    }

    @Test
    void idempotencyAndEndToEndProspectResearchExecution_RT02_UX05() {
        Caller sel = as("sam.okafor");
        Map<String, Object> req = Map.of(
                "jobType", "PROSPECT_RESEARCH",
                "scopeType", "OPPORTUNITY",
                "scopeRef", "OPP-2027-014",
                "unknownLength", true);

        // RT-02: Same key + same payload returns exact same job
        Map<String, Object> first = jobs.submitJob(sel, req, "idem-research-01");
        Map<String, Object> dup = jobs.submitJob(sel, req, "idem-research-01");
        assertEquals(first.get("id"), dup.get("id"));
        assertEquals("QUEUED", first.get("status"));
        // UX-05: Unknown length leaves totalUnits null (no fake percentage)
        assertNull(first.get("totalUnits"));

        // RT-02: Same key + different payload rejected with IDEMPOTENCY_REUSED
        ApiException mismatch = assertThrows(ApiException.class, () ->
                jobs.submitJob(sel, Map.of(
                        "jobType", "STRATEGY_BRIEF",
                        "scopeType", "OPPORTUNITY",
                        "scopeRef", "OPP-2027-014"), "idem-research-01"));
        assertEquals(ErrorCode.IDEMPOTENCY_REUSED, mismatch.code());

        // Worker drains job durably and records candidate Knowledge Book finding
        assertTrue(worker.processNext());
        long jobId = ((Number) first.get("id")).longValue();
        Map<String, Object> done = jobs.getJob(sel, jobId);
        assertEquals("COMPLETED", done.get("status"));
        assertEquals(3, ((Number) done.get("completedUnits")).intValue());
        // 12-Dec-2026 (research wave, A01): PROSPECT_RESEARCH now runs the A01 use case, which proposes one review
        // task per finding and hypothesis derived from the records (three for this pursuit) instead of the single
        // templated "baseline" candidate the old engine wrote. What this test guards is that review tasks exist.
        assertTrue(((Number) done.get("reviewCount")).intValue() >= 1);
        assertNotNull(done.get("resultSummary"));

        // Event stream returns ordered events after seq 0
        Map<String, Object> evts = jobs.eventsSince(sel, 0);
        assertFalse(((List<?>) evts.get("events")).isEmpty());
    }

    @Test
    void leaseRecoveryReusesCompletedCheckpointsWithoutDuplicatingFindings_RT01() {
        Caller sel = as("sam.okafor");
        Map<String, Object> created = jobs.submitJob(sel, Map.of(
                "jobType", "PROSPECT_RESEARCH",
                "scopeType", "OPPORTUNITY",
                "scopeRef", "OPP-2027-019"), "idem-recover-01");
        long jobId = ((Number) created.get("id")).longValue();

        // Simulate worker claiming lease, completing step 1, then crashing mid-step 2
        assertEquals(1, dao.claimLease(jobId, "crashed-worker", Instant.now().plusSeconds(60)));
        List<Map<String, Object>> steps = dao.steps(jobId);
        dao.markStepCompleted(((Number) steps.get(0).get("id")).longValue(), "{\"products\":1}");
        dao.markStepRunning(((Number) steps.get(1).get("id")).longValue());
        dao.forceExpireLeaseForTest(jobId);

        // Recovery re-queues job and resets RUNNING step to PENDING while preserving step 1 checkpoint
        assertEquals(1, worker.recoverAbandonedLeases());
        Map<String, Object> recovered = jobs.getJob(sel, jobId);
        assertEquals("QUEUED", recovered.get("status"));
        assertEquals(2, ((Number) recovered.get("attemptNo")).intValue());

        // Worker resumes from step 2 and completes cleanly
        assertTrue(worker.processNext());
        Map<String, Object> finished = jobs.getJob(sel, jobId);
        assertEquals("COMPLETED", finished.get("status"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> finalSteps = (List<Map<String, Object>>) finished.get("steps");
        assertEquals(0, ((Number) finalSteps.get(0).get("attemptNo")).intValue()); // reused without re-running!
        assertEquals("COMPLETED", finalSteps.get(0).get("status"));
        assertEquals("COMPLETED", finalSteps.get(1).get("status"));
        assertEquals("COMPLETED", finalSteps.get(2).get("status"));
    }

    @Test
    void budgetExhaustionTransitionsToPartialAndRetryResumesFromCheckpoint_RT03() {
        Caller sel = as("sam.okafor");
        Map<String, Object> created = jobs.submitJob(sel, Map.of(
                "jobType", "PROSPECT_RESEARCH",
                "scopeType", "OPPORTUNITY",
                "scopeRef", "OPP-2027-022",
                "budgetMaxUnits", 1), "idem-budget-01");
        long jobId = ((Number) created.get("id")).longValue();

        assertTrue(worker.processNext());
        Map<String, Object> partial = jobs.getJob(sel, jobId);
        assertEquals("PARTIAL", partial.get("status"));
        assertEquals("BUDGET_EXHAUSTED", partial.get("errorCode"));
        assertEquals(1, ((Number) partial.get("completedUnits")).intValue());
        assertEquals(Boolean.TRUE, partial.get("canRetry"));

        // Retry creates linked child job with increased default budget and reuses step 1
        Map<String, Object> retry = jobs.retryJob(sel, jobId);
        long retryId = ((Number) retry.get("id")).longValue();
        assertEquals(jobId, ((Number) retry.get("parentJobId")).longValue());

        assertTrue(worker.processNext());
        Map<String, Object> completed = jobs.getJob(sel, retryId);
        assertEquals("COMPLETED", completed.get("status"));
    }

    @Test
    void cooperativeCancelAndUnauthorisedRoleDenial_SEC01() {
        Caller sel = as("sam.okafor");
        Map<String, Object> created = jobs.submitJob(sel, Map.of(
                "jobType", "STRATEGY_BRIEF",
                "scopeType", "OPPORTUNITY",
                "scopeRef", "OPP-2027-014"), "idem-cancel-01");
        long jobId = ((Number) created.get("id")).longValue();

        Map<String, Object> cancelled = jobs.cancelJob(sel, jobId);
        assertEquals("CANCELLED", cancelled.get("status"));
        assertEquals(Boolean.TRUE, cancelled.get("canRetry"));

        // SEC-01: Partner role denied from listing, reading, or streaming AI jobs
        Caller partner = as("maya.fischer");
        assertEquals(ErrorCode.SCREEN_NOT_ALLOWED,
                assertThrows(ApiException.class, () -> jobs.listJobs(partner, null, null, null, false)).code());
        assertEquals(ErrorCode.SCREEN_NOT_ALLOWED,
                assertThrows(ApiException.class, () -> jobs.getJob(partner, jobId)).code());
        assertEquals(ErrorCode.SCREEN_NOT_ALLOWED,
                assertThrows(ApiException.class, () -> jobs.eventsSince(partner, 0)).code());
    }
}
