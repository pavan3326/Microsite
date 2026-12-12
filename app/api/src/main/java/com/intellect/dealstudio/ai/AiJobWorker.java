package com.intellect.dealstudio.ai;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition;
import com.intellect.dealstudio.ai.usecase.UseCaseRegistry;
import com.intellect.dealstudio.ai.usecase.UseCaseRunResult;
import com.intellect.dealstudio.ai.usecase.UseCaseRunner;
import com.intellect.dealstudio.ai.usecase.UseCaseScopeResolver;
import com.intellect.dealstudio.engagement.EngagementIntelService;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * Durable server-side AI job worker.
 *
 * Runs independently of browser tabs/sessions using lease acquisition, step checkpoints,
 * abandoned-lease recovery (RT-01), cooperative cancellation, and budget limits (RT-03).
 *
 * 11-Dec-2026 (AI use-case framework): a job type that has a registered use-case definition
 * (resources/ai/usecases/<CODE>.json, see UseCaseRegistry) runs its "record_candidates" step through
 * UseCaseRunner (context pack -> masking -> provider -> schema validation -> output handler). Job types without
 * a definition keep the legacy path below unchanged, so the remaining agents can migrate one by one.
 * A failed use-case run fails the job with the run's typed error code (spec v0.2 6.2) instead of STEP_FAILED.
 */
@Component
public class AiJobWorker {

    private static final Logger log = LoggerFactory.getLogger(AiJobWorker.class);
    private static final long LEASE_SECONDS = 120L;

    private final AiJobDao dao;
    private final SpineDao spineDao;
    private final AiResearchAgentEngine agentEngine;
    private final AiWorkflowArtifactsService workflowArtifacts;
    private final EngagementIntelService engagementIntel;
    private final UseCaseRegistry useCases;
    private final UseCaseRunner useCaseRunner;
    private final UseCaseScopeResolver scopeResolver;
    private final ObjectMapper json;
    private final String workerId = "worker-" + UUID.randomUUID().toString().substring(0, 8);

    public AiJobWorker(AiJobDao dao, SpineDao spineDao, AiResearchAgentEngine agentEngine,
                       AiWorkflowArtifactsService workflowArtifacts,
                       @Lazy EngagementIntelService engagementIntel,
                       UseCaseRegistry useCases,
                       @Lazy UseCaseRunner useCaseRunner,
                       UseCaseScopeResolver scopeResolver,
                       ObjectMapper json) {
        this.dao = dao;
        this.spineDao = spineDao;
        this.agentEngine = agentEngine;
        this.workflowArtifacts = workflowArtifacts;
        this.engagementIntel = engagementIntel;
        this.useCases = useCases;
        this.useCaseRunner = useCaseRunner;
        this.scopeResolver = scopeResolver;
        this.json = json;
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
            } catch (UseCaseFailedException e) {
                // AI use-case framework: a typed, already-recorded run failure (SOURCE_UNAVAILABLE, SCHEMA_INVALID,
                // ...). Surface its code and message on the job; nothing was written to business tables.
                UseCaseRunResult r = e.result;
                dao.markStepFailed(stepId, "Use case " + r.useCaseCode() + " run " + r.runRef() + " failed: " + r.errorCode());
                dao.finishJob(jobId, "FAILED", "Failed during: " + stepLabel,
                        completedUnits, budgetUsed, null,
                        "Completed " + completedUnits + " step(s) before failure.",
                        reviewCount, r.errorCode(),
                        clip(r.errorMessage() == null ? "Use case " + r.useCaseCode() + " failed." : r.errorMessage(), 480),
                        "SOURCE_UNAVAILABLE".equals(r.errorCode())
                                ? "Provide the missing input (for A07: upload and map the RFP), then retry."
                                : "Open the AI review queue for run " + r.runRef() + ", then retry.");
                dao.insertEvent(jobId, "JOB_FAILED", "Failed during " + stepLabel,
                        r.useCaseCode() + " " + r.errorCode() + " (run " + r.runRef() + ").");
                return;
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
        if ("record_candidates".equals(stepKey)) {
            long jobId = ((Number) job.get("id")).longValue();
            String jobType = String.valueOf(job.get("jobType"));
            // AI use-case framework (11-Dec-2026): definition-driven path first.
            UseCaseDefinition def = useCases.forJobType(jobType).orElse(null);
            if (def != null) {
                UseCaseRunResult r = useCaseRunner.run(def, scopeResolver.fromJob(job), actor);
                if (r.failed()) throw new UseCaseFailedException(r);
                return new StepOutcome(1, r.created(),
                        "{\"useCase\":\"" + r.useCaseCode() + "\",\"runRef\":\"" + r.runRef()
                                + "\",\"status\":\"" + r.status() + "\",\"mode\":\"" + r.mode()
                                + "\",\"created\":" + r.created() + "}",
                        clip(r.summary() + " [" + r.mode() + (r.warnings().isEmpty() ? "" : "; " + r.warnings().size() + " warning(s)") + "]", 480));
            }
            boolean isResearchAgent = "PROSPECT_RESEARCH".equals(jobType)
                    || "STRATEGIC_PRIORITIES".equals(jobType)
                    || "STAKEHOLDER_MAP".equals(jobType);
            if (isResearchAgent && oppRef != null) {
                int created = agentEngine.executeCandidates(jobId, job, oppRef, actor);
                workflowArtifacts.recordUsage(jobId, AiResearchAgentEngine.agentCodeFor(jobType), oppRef, 1);
                if (created > 0) {
                    return new StepOutcome(1, created,
                            "{\"candidateFactsCreated\":" + created + "}",
                            "Recorded " + created + " evidence-backed candidate finding(s) in Knowledge Book & Review Queue.");
                }
            } else if ("ENGAGEMENT_ANALYSIS".equals(jobType)) {
                Long engId = extractEngagementId((String) job.get("inputJson"));
                if (engId != null) {
                    int created = engagementIntel.runAsyncTranscriptAnalysis(jobId, String.valueOf(job.get("ref")), engId, actor);
                    workflowArtifacts.recordUsage(jobId, "A12", oppRef, 1);
                    return new StepOutcome(1, created,
                            "{\"engagementFindingsCreated\":" + created + "}",
                            created > 0
                                    ? "Extracted evidence-backed findings from engagement notes into Knowledge Book Review Queue."
                                    : "Engagement already analysed; no duplicate findings created.");
                }
            } else if (!isResearchAgent) {
                int created = workflowArtifacts.executeWorkflowAgent(jobId, job, oppRef, actor);
                if (created > 0) {
                    return new StepOutcome(1, created,
                            "{\"workflowArtifactsCreated\":" + created + "}",
                            "Generated " + created + " reviewable AI fitment / draft artifact(s) ready for human verification.");
                }
            }
        }
        return new StepOutcome(1, 0, "{\"candidateFactsCreated\":0}", "No duplicate findings needed.");
    }

    private Long extractEngagementId(String inputJson) {
        if (inputJson == null || inputJson.isBlank()) return null;
        try {
            Map<?, ?> m = json.readValue(inputJson, Map.class);
            Object v = m.get("engagementId");
            return v instanceof Number n ? n.longValue() : null;
        } catch (Exception e) {
            return null;
        }
    }

    private record StepOutcome(int budgetCost, int reviewDelta, String checkpointJson, String summary) {}

    /** DS_AI_JOB.ERROR_MESSAGE and DS_AI_JOB_EVENT.MESSAGE are VARCHAR2(500). */
    private static String clip(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max - 1) + "…";
    }

    /** A use-case run returned FAILED; carries the recorded result to the job-level failure handling. */
    private static final class UseCaseFailedException extends RuntimeException {
        private final transient UseCaseRunResult result;

        UseCaseFailedException(UseCaseRunResult result) {
            super(result.errorCode() + ": " + result.errorMessage());
            this.result = result;
        }
    }
}
