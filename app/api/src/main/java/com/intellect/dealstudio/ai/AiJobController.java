package com.intellect.dealstudio.ai;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

/**
 * Companion 03 AI Wave 1 REST endpoints (`/api/deal-studio/v1/ai`).
 * Every long-running AI request returns 202 Accepted immediately with a durable job ID.
 */
@RestController
@RequestMapping(WebConfig.API + "/ai")
public class AiJobController {

    private final AiJobService jobs;
    private final AiProvenanceService provenance;

    public AiJobController(AiJobService jobs, AiProvenanceService provenance) {
        this.jobs = jobs;
        this.provenance = provenance;
    }

    @PostMapping("/jobs")
    public ResponseEntity<Map<String, Object>> submit(
            Caller c,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestBody Map<String, Object> body) {
        Map<String, Object> created = jobs.submitJob(c, body, idempotencyKey);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(created);
    }

    @GetMapping("/jobs")
    public Map<String, Object> list(
            Caller c,
            @RequestParam(value = "scopeType", required = false) String scopeType,
            @RequestParam(value = "scopeRef", required = false) String scopeRef,
            @RequestParam(value = "status", required = false) String status,
            @RequestParam(value = "mineOnly", defaultValue = "false") boolean mineOnly) {
        return jobs.listJobs(c, scopeType, scopeRef, status, mineOnly);
    }

    @GetMapping("/jobs/{jobId}")
    public Map<String, Object> detail(Caller c, @PathVariable long jobId) {
        return jobs.getJob(c, jobId);
    }

    @PostMapping("/jobs/{jobId}/cancel")
    public Map<String, Object> cancel(Caller c, @PathVariable long jobId) {
        return jobs.cancelJob(c, jobId);
    }

    @PostMapping("/jobs/{jobId}/retry")
    public ResponseEntity<Map<String, Object>> retry(Caller c, @PathVariable long jobId) {
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(jobs.retryJob(c, jobId));
    }

    @GetMapping("/events")
    public Map<String, Object> events(
            Caller c,
            @RequestParam(value = "afterSeq", defaultValue = "0") long afterSeq) {
        return jobs.eventsSince(c, afterSeq);
    }

    @GetMapping("/connectors")
    public Map<String, Object> connectors(Caller c) {
        return provenance.connectorReadiness(c);
    }

    @GetMapping("/review-queue")
    public Map<String, Object> reviewQueue(
            Caller c,
            @RequestParam(value = "oppRef", required = false) String oppRef,
            @RequestParam(value = "status", required = false) String status) {
        return provenance.listReviewQueue(c, oppRef, status);
    }

    @PostMapping("/review-queue/{taskId}/decide")
    public Map<String, Object> decideReview(
            Caller c,
            @PathVariable long taskId,
            @RequestBody Map<String, Object> body) {
        return provenance.decideReviewTask(c, taskId, body);
    }

    @GetMapping("/facts/{factId}/evidence")
    public Map<String, Object> factEvidence(Caller c, @PathVariable long factId) {
        return provenance.evidenceForFact(c, factId);
    }
}
