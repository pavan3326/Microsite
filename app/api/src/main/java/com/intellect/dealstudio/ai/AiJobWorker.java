package com.intellect.dealstudio.ai;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.intellect.dealstudio.spine.SpineDao;

/**
 * Durable server-side AI job worker.
 *
 * Runs independently of browser tabs/sessions using lease acquisition, step checkpoints,
 * abandoned-lease recovery (RT-01), cooperative cancellation, and budget limits (RT-03).
 */
@Component
public class AiJobWorker {

    private static final Logger log = LoggerFactory.getLogger(AiJobWorker.class);
    private static final long LEASE_SECONDS = 120L;

    private final AiJobDao dao;
    private final SpineDao spineDao;
    private final String workerId = "worker-" + UUID.randomUUID().toString().substring(0, 8);

    public AiJobWorker(AiJobDao dao, SpineDao spineDao) {
        this.dao = dao;
        this.spineDao = spineDao;
    }

    /** Periodic lease recovery + queue drain. */
    @Scheduled(fixedDelay = 1500)
    public void poll() {
        recoverAbandonedLeases();
        processNext();
    }

    /** RT-01: Re-queue any RUNNING job whose lease expired after a worker crash/restart. */
    public int recoverAbandonedLeases() {
        List<Long> expired = dao.findExpiredLeases(Instant.now());
        int count = 0;
        for (Long jobId : expired) {
            if (dao.requeueExpiredJob(jobId) > 0) {
                dao.insertEvent(jobId, "LEASE_RECOVERED", "Recovered after worker restart",
                        "Lease expired; resuming from last completed step checkpoint.");
                count++;
            }
        }
        return count;
    }

    /** Claims and runs at most one queued job. Safe to invoke directly in deterministic tests. */
    public boolean processNext() {
        Optional<Long> next = dao.findNextQueuedJobId();
        if (next.isEmpty()) return false;
        long jobId = next.get();
        if (dao.claimLease(jobId, workerId, Instant.now().plusSeconds(LEASE_SECONDS)) == 0) {
            return false;
        }
        executeJob(jobId);
        return true;
    }

    private void executeJob(long jobId) {
        Map<String, Object> job = dao.findById(jobId).orElse(null);
        if (job == null) return;

        int budgetMax = ((Number) job.get("budgetMaxUnits")).intValue();
        int budgetUsed = ((Number) job.get("budgetUsedUnits")).intValue();
        int completedUnits = 0;
        int reviewCount = 0;
        String oppRef = (String) job.get("oppRef");
        String scopeRef = String.valueOf(job.get("scopeRef"));
        String actor = String.valueOf(job.get("createdBy"));

        dao.insertEvent(jobId, "JOB_STARTED", "Starting durable execution",
                "Worker " + workerId + " claimed job " + job.get("ref") + ".");

        List<Map<String, Object>> steps = dao.steps(jobId);
        for (Map<String, Object> step : steps) {
            long stepId = ((Number) step.get("id")).longValue();
            String stepKey = String.valueOf(step.get("stepKey"));
            String stepLabel = String.valueOf(step.get("stepLabel"));

            // Reuse already-completed step checkpoint (crash recovery / retry)
            if ("COMPLETED".equals(step.get("status"))) {
                completedUnits++;
                continue;
            }

            // Cooperative cancellation check before each step
            if (dao.isCancelRequested(jobId)) {
                dao.markStepCancelled(stepId);
                dao.finishJob(jobId, "CANCELLED", "Cancelled cleanly — partial checkpoints preserved",
                        completedUnits, budgetUsed, null,
                        "Task cancelled after " + completedUnits + " completed step(s).",
                        reviewCount, "CANCELLED", null,
                        "Retry from checkpoint if you want to finish remaining steps.");
                dao.insertEvent(jobId, "JOB_CANCELLED", "Cancelled cleanly", "Stopped cooperatively before " + stepKey + ".");
                return;
            }

            // RT-03: Budget ceiling check before starting next step
            if (budgetUsed >= budgetMax) {
                dao.finishJob(jobId, "PARTIAL", "Stopped — budget ceiling reached",
                        completedUnits, budgetUsed, oppRef != null ? oppRef : scopeRef,
                        "Completed " + completedUnits + " step(s) before reaching the configured unit budget (" + budgetMax + ").",
                        reviewCount, "BUDGET_EXHAUSTED",
                        "Task paused because it reached its configured budget ceiling (" + budgetMax + " units).",
                        "Review partial findings or retry with an increased budget.");
                dao.insertEvent(jobId, "JOB_PARTIAL", "Budget ceiling reached",
                        "Preserved partial progress (" + completedUnits + " steps completed).");
                return;
            }

            try {
                dao.markStepRunning(stepId);
                dao.renewLease(jobId, workerId, Instant.now().plusSeconds(LEASE_SECONDS),
                        stepLabel, completedUnits, budgetUsed);

                StepOutcome outcome = runStep(stepKey, job, oppRef, scopeRef, actor);
                budgetUsed += outcome.budgetCost();
                reviewCount += outcome.reviewDelta();
                completedUnits++;

                dao.markStepCompleted(stepId, outcome.checkpointJson());
                dao.insertEvent(jobId, "STEP_COMPLETED", stepLabel, outcome.summary());
            } catch (Exception e) {
                log.warn("AI job {} step {} failed: {}", jobId, stepKey, e.getMessage());
                dao.markStepFailed(stepId, "Step failed safely — inspect details or retry.");
                dao.finishJob(jobId, "FAILED", "Failed during: " + stepLabel,
                        completedUnits, budgetUsed, null,
                        "Completed " + completedUnits + " step(s) before failure.",
                        reviewCount, "STEP_FAILED",
                        "Could not complete step '" + stepLabel + "'. Your workspace data is unchanged.",
                        "Retry this task to resume from the last completed checkpoint.");
                dao.insertEvent(jobId, "JOB_FAILED", "Failed during " + stepLabel,
                        "Safe failure recorded; retry resumes from checkpoint.");
                return;
            }
        }

        String summary = "Completed " + completedUnits + " step(s) for " + scopeRef +
                (reviewCount > 0 ? " (" + reviewCount + " candidate finding(s) ready for review in Knowledge Book)."
                        : " (existing Knowledge Book coverage already up to date).");
        dao.finishJob(jobId, "COMPLETED", "Ready for review",
                completedUnits, budgetUsed, oppRef != null ? oppRef : scopeRef,
                summary, reviewCount, null, null,
                reviewCount > 0 ? "Open the opportunity Knowledge Book to verify or dismiss candidate findings."
                        : "Open the opportunity workspace to inspect current context.");
        dao.insertEvent(jobId, "JOB_COMPLETED", "Ready for review", summary);
    }

    private StepOutcome runStep(String stepKey, Map<String, Object> job, String oppRef, String scopeRef, String actor) {
        if ("plan_scope".equals(stepKey)) {
            int prodCount = oppRef == null ? 0 : spineDao.opportunityProducts(oppRef).size();
            int stkCount = oppRef == null ? 0 : spineDao.stakeholders(oppRef).size();
            return new StepOutcome(1, 0,
                    "{\"products\":" + prodCount + ",\"stakeholders\":" + stkCount + "}",
                    "Resolved pursuit scope (" + prodCount + " mapped product(s), " + stkCount + " stakeholder(s)).");
        }
        if ("gather_context".equals(stepKey)) {
            // Honest disclosure: external live web/MSOCK connectors are not yet configured in Wave 1;
            // analyse canonical internal spine context without fabricating external claims.
            return new StepOutcome(1, 0,
                    "{\"externalConnectors\":\"NOT_CONFIGURED\",\"internalSpine\":\"AVAILABLE\"}",
                    "Evaluated canonical pursuit context; external live search connectors marked NOT_CONFIGURED (no fabricated claims).");
        }
        if ("record_candidates".equals(stepKey) && oppRef != null) {
            Optional<Map<String, Object>> oppOpt = spineDao.opportunitySummary(oppRef);
            if (oppOpt.isPresent()) {
                Map<String, Object> opp = oppOpt.get();
                Long orgId = opp.get("orgId") instanceof Number n ? n.longValue() : null;
                if (orgId == null) {
                    String acct = String.valueOf(opp.getOrDefault("accountName", oppRef));
                    List<Map<String, Object>> dup = spineDao.duplicateOrganisations(acct, null, null);
                    if (!dup.isEmpty()) {
                        orgId = ((Number) dup.get(0).get("id")).longValue();
                    } else {
                        Map<String, Object> createdOrg = spineDao.insertOrganisation(
                                "ORG-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(),
                                acct, acct, null, null, null, null, null, null, actor);
                        orgId = ((Number) createdOrg.get("id")).longValue();
                    }
                    spineDao.linkOpportunityOrg(oppRef, orgId);
                }
                List<Map<String, Object>> existingFacts = spineDao.factsForOpportunity(orgId, oppRef);
                String sourceTag = "AI-JOB:" + job.get("jobType") + ":" + oppRef;
                boolean alreadyRecorded = existingFacts.stream()
                        .anyMatch(f -> sourceTag.equals(f.get("sourceRef")));
                if (!alreadyRecorded) {
                    int prodCount = spineDao.opportunityProducts(oppRef).size();
                    String stmt = prodCount == 0
                            ? "Readiness gap: no primary product mapped yet on " + oppRef + ". Map primary product scope before RFP fitment."
                            : "Pursuit baseline checked for " + oppRef + " (" + prodCount + " mapped product(s)); external web/MSOCK connectors not yet configured.";
                    spineDao.insertFact(
                            "KNW-AI-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(),
                            orgId, oppRef, "READINESS", stmt,
                            "INFERENCE", sourceTag, "AiJobWorker:" + job.get("ref"),
                            "INTERNAL", null, actor);
                    return new StepOutcome(1, 1,
                            "{\"candidateFactsCreated\":1}",
                            "Recorded 1 candidate readiness finding in Knowledge Book for human review.");
                }
            }
        }
        return new StepOutcome(1, 0, "{\"candidateFactsCreated\":0}", "No duplicate findings needed.");
    }

    private record StepOutcome(int budgetCost, int reviewDelta, String checkpointJson, String summary) {}
}
