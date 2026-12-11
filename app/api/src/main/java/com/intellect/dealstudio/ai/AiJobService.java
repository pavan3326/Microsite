package com.intellect.dealstudio.ai;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.jobs.OutboxService;

/**
 * Companion 03 AI Wave 1: Durable AI Job Runtime service.
 *
 * Guarantees non-blocking 202 submission, idempotency (RT-02), server-side RBAC (SEC-01),
 * cooperative cancellation, checkpoint-reusing retries, and persisted status/events.
 */
@Service
public class AiJobService {

    private static final Set<String> VALID_TYPES = Set.of(
            "PROSPECT_RESEARCH", "STRATEGIC_PRIORITIES", "TECH_LANDSCAPE", "STAKEHOLDER_MAP",
            "REGULATORY_BRIEF", "COMPETITIVE_INTEL",
            "RFP_EXTRACTION", "PRODUCT_FITMENT", "RESPONSE_SYNTHESIS",
            "STRATEGY_BRIEF", "COLLATERAL_DRAFT",
            "ENGAGEMENT_SUMMARY", "ENGAGEMENT_ANALYSIS", "OUTCOME_LEARNING");
    private static final Set<String> VALID_SCOPES = Set.of("ORGANISATION", "OPPORTUNITY", "BID", "ROOM");
    private static final Set<String> WRITE_ROLES = Set.of("SEL", "FNL", "TCH", "BMG", "FAP", "ADM", "SOP", "PLA", "CED");
    private static final List<String> ALLOWED_SCREENS = List.of(
            "DS-STU-01", "DS-SEL-04", "DS-SEL-05", "DS-SEL-08", "DS-BID-01", "DS-BID-11", "DS-MTG-01");

    private final AiJobDao dao;
    private final FieldPolicyService policy;
    private final OutboxService outbox;
    private final ObjectMapper json;

    public AiJobService(AiJobDao dao, FieldPolicyService policy, OutboxService outbox, ObjectMapper json) {
        this.dao = dao;
        this.policy = policy;
        this.outbox = outbox;
        this.json = json;
    }

    @Transactional
    public Map<String, Object> submitJob(Caller c, Map<String, Object> body, String idempotencyHeader) {
        requireWrite(c);
        String jobType = required(body, "jobType", "Choose an AI task type.").toUpperCase(Locale.ROOT);
        if (!VALID_TYPES.contains(jobType)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Unsupported AI task type: " + jobType, "jobType");
        }
        String scopeType = required(body, "scopeType", "Provide a workspace scope.").toUpperCase(Locale.ROOT);
        if (!VALID_SCOPES.contains(scopeType)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Unsupported scope type: " + scopeType, "scopeType");
        }
        String scopeRef = required(body, "scopeRef", "Provide a scope reference.");
        String oppRef = blankNull(body.get("oppRef"));
        if (oppRef == null && "OPPORTUNITY".equals(scopeType)) oppRef = scopeRef;
        String productCode = blankNull(body.get("productCode"));
        Long orgId = body.get("orgId") instanceof Number n ? n.longValue() : null;
        int inputRevision = body.get("inputRevision") instanceof Number n ? n.intValue() : 1;
        int budgetMax = body.get("budgetMaxUnits") instanceof Number n ? Math.max(1, n.intValue()) : 10;
        boolean unknownLength = Boolean.TRUE.equals(body.get("unknownLength"));

        String title = blankNull(body.get("title"));
        if (title == null) {
            title = defaultTitle(jobType, scopeRef);
        }

        String rawKey = blankNull(idempotencyHeader);
        if (rawKey == null) rawKey = blankNull(body.get("idempotencyKey"));
        String idemKey = rawKey != null
                ? c.login() + ":" + rawKey
                : c.login() + ":" + UUID.randomUUID();

        String canonicalPayload = jobType + "|" + scopeType + "|" + scopeRef + "|" +
                (productCode == null ? "" : productCode) + "|" + inputRevision + "|" + budgetMax;
        String payloadHash = sha256(canonicalPayload);

        // RT-02: Idempotency check
        Optional<Map<String, Object>> existing = dao.findByIdempotencyKey(idemKey);
        if (existing.isPresent()) {
            Map<String, Object> ex = existing.get();
            if (!payloadHash.equals(ex.get("payloadHash"))) {
                throw new ApiException(ErrorCode.IDEMPOTENCY_REUSED,
                        "This Idempotency-Key was already used for a different AI task payload.");
            }
            return enrich(ex);
        }

        String inputJson;
        try {
            inputJson = json.writeValueAsString(body);
        } catch (Exception e) {
            inputJson = "{}";
        }

        String jobRef = "AIJ-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        String runId = "RUN-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        String resultRoute = defaultRoute(scopeType, scopeRef);
        Integer totalUnits = unknownLength ? null : 3;

        long jobId = dao.insertJob(
                jobRef, runId, null, jobType, title, scopeType, scopeRef,
                orgId, oppRef, productCode, idemKey, payloadHash, inputJson,
                inputRevision, totalUnits, resultRoute, budgetMax,
                c.login(), c.displayName());

        seedSteps(jobId, jobType);
        dao.insertEvent(jobId, "JOB_QUEUED", "Queued for execution", "Background AI task accepted and queued.");
        outbox.publish("AiJobQueued", scopeType, scopeRef, Map.of(
                "jobId", jobId, "jobRef", jobRef, "jobType", jobType, "actor", c.login()));

        return enrich(dao.findById(jobId).orElseThrow());
    }

    public Map<String, Object> listJobs(Caller c, String scopeType, String scopeRef, String status, boolean mineOnly) {
        requireRead(c);
        String st = blankNull(scopeType) == null ? null : scopeType.trim().toUpperCase(Locale.ROOT);
        String sr = blankNull(scopeRef);
        String statusNorm = blankNull(status) == null ? null : status.trim().toUpperCase(Locale.ROOT);
        String owner = mineOnly ? c.login() : null;

        List<Map<String, Object>> items = dao.list(st, sr, statusNorm, owner).stream()
                .map(this::enrichSummary)
                .toList();

        long activeCount = items.stream()
                .filter(j -> Set.of("QUEUED", "RUNNING", "WAITING_INPUT").contains(j.get("status")))
                .count();
        int reviewCount = items.stream()
                .mapToInt(j -> ((Number) j.getOrDefault("reviewCount", 0)).intValue())
                .sum();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", items);
        out.put("activeCount", activeCount);
        out.put("reviewCount", reviewCount);
        out.put("latestEventSeq", dao.latestEventSeq());
        return out;
    }

    public Map<String, Object> getJob(Caller c, long jobId) {
        requireRead(c);
        Map<String, Object> job = dao.findById(jobId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "AI task not found."));
        return enrich(job);
    }

    @Transactional
    public Map<String, Object> cancelJob(Caller c, long jobId) {
        requireWrite(c);
        Map<String, Object> job = dao.findById(jobId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "AI task not found."));
        String status = String.valueOf(job.get("status"));
        if (Set.of("COMPLETED", "FAILED", "CANCELLED").contains(status)) {
            return enrich(job);
        }
        dao.requestCancel(jobId);
        if ("QUEUED".equals(status) || "WAITING_INPUT".equals(status)) {
            for (Map<String, Object> s : dao.steps(jobId)) {
                dao.markStepCancelled(((Number) s.get("id")).longValue());
            }
            dao.finishJob(jobId, "CANCELLED", "Cancelled by user before execution",
                    ((Number) job.get("completedUnits")).intValue(),
                    ((Number) job.get("budgetUsedUnits")).intValue(),
                    null, "Cancelled before execution started.", 0,
                    "CANCELLED", null, "You can retry this task whenever you are ready.");
            dao.insertEvent(jobId, "JOB_CANCELLED", "Cancelled by user", "Task cancelled before execution.");
        } else {
            dao.insertEvent(jobId, "CANCEL_REQUESTED", "Cancellation requested",
                    "Worker will stop cleanly after the current step and preserve saved partial results.");
        }
        return enrich(dao.findById(jobId).orElseThrow());
    }

    @Transactional
    public Map<String, Object> retryJob(Caller c, long jobId) {
        requireWrite(c);
        Map<String, Object> prev = dao.findById(jobId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "AI task not found."));
        String prevStatus = String.valueOf(prev.get("status"));
        if (Set.of("QUEUED", "RUNNING").contains(prevStatus)) {
            throw new ApiException(ErrorCode.LIFECYCLE_STATE, "This AI task is already running.");
        }

        String jobType = String.valueOf(prev.get("jobType"));
        String scopeType = String.valueOf(prev.get("scopeType"));
        String scopeRef = String.valueOf(prev.get("scopeRef"));
        String jobRef = "AIJ-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        String runId = "RUN-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        String idemKey = c.login() + ":retry:" + jobId + ":" + UUID.randomUUID();
        String payloadHash = String.valueOf(prev.get("payloadHash"));
        Integer totalUnits = prev.get("totalUnits") instanceof Number n ? n.intValue() : null;

        long newJobId = dao.insertJob(
                jobRef, runId, jobId, jobType, String.valueOf(prev.get("title")),
                scopeType, scopeRef,
                prev.get("orgId") instanceof Number n ? n.longValue() : null,
                (String) prev.get("oppRef"), (String) prev.get("productCode"),
                idemKey, payloadHash, (String) prev.get("inputJson"),
                ((Number) prev.get("inputRevision")).intValue(),
                totalUnits, (String) prev.get("resultRoute"),
                Math.max(10, ((Number) prev.get("budgetMaxUnits")).intValue()),
                c.login(), c.displayName());

        // Reuse completed step checkpoints from parent job so completed work is never duplicated
        List<Map<String, Object>> prevSteps = dao.steps(jobId);
        for (Map<String, Object> ps : prevSteps) {
            boolean done = "COMPLETED".equals(ps.get("status"));
            dao.insertStep(
                    newJobId,
                    ((Number) ps.get("stepOrder")).intValue(),
                    String.valueOf(ps.get("stepKey")),
                    String.valueOf(ps.get("stepLabel")),
                    done ? "COMPLETED" : "PENDING",
                    done ? (String) ps.get("checkpointJson") : null);
        }
        dao.insertEvent(newJobId, "JOB_QUEUED", "Queued retry from checkpoint",
                "Retrying from last completed step of " + prev.get("ref") + ".");
        outbox.publish("AiJobQueued", scopeType, scopeRef, Map.of(
                "jobId", newJobId, "parentJobId", jobId, "jobRef", jobRef, "jobType", jobType));

        return enrich(dao.findById(newJobId).orElseThrow());
    }

    public Map<String, Object> eventsSince(Caller c, long afterSeq) {
        requireRead(c);
        List<Map<String, Object>> events = dao.eventsAfter(afterSeq, 50);
        long latest = events.isEmpty() ? Math.max(afterSeq, dao.latestEventSeq())
                : ((Number) events.get(events.size() - 1).get("eventSeq")).longValue();
        return Map.of("events", events, "latestEventSeq", latest);
    }

    private void seedSteps(long jobId, String jobType) {
        switch (jobType) {
            case "PROSPECT_RESEARCH" -> {
                dao.insertStep(jobId, 1, "plan_scope", "A01: Inspecting canonical pursuit context & existing Knowledge Book", "PENDING", null);
                dao.insertStep(jobId, 2, "gather_context", "A01: Checking configured connectors & sanitising source evidence", "PENDING", null);
                dao.insertStep(jobId, 3, "record_candidates", "A01: Recording evidence-backed candidate facts for human review", "PENDING", null);
            }
            case "STRATEGIC_PRIORITIES" -> {
                dao.insertStep(jobId, 1, "plan_scope", "A02: Resolving product scope & account transformation context", "PENDING", null);
                dao.insertStep(jobId, 2, "gather_context", "A02: Evaluating strategic priority signals & connector readiness", "PENDING", null);
                dao.insertStep(jobId, 3, "record_candidates", "A02: Queueing strategic priority insights with citations for review", "PENDING", null);
            }
            case "STAKEHOLDER_MAP" -> {
                dao.insertStep(jobId, 1, "plan_scope", "A04: Inspecting buying committee & authority coverage", "PENDING", null);
                dao.insertStep(jobId, 2, "gather_context", "A04: Auditing stakeholder evidence without auto-confirming authority", "PENDING", null);
                dao.insertStep(jobId, 3, "record_candidates", "A04: Queueing stakeholder coverage findings for human review", "PENDING", null);
            }
            default -> {
                dao.insertStep(jobId, 1, "plan_scope", "Resolving pursuit context & input snapshot", "PENDING", null);
                dao.insertStep(jobId, 2, "gather_context", "Executing bounded analysis", "PENDING", null);
                dao.insertStep(jobId, 3, "record_candidates", "Saving reviewable output", "PENDING", null);
            }
        }
    }

    private Map<String, Object> enrich(Map<String, Object> job) {
        Map<String, Object> out = enrichSummary(job);
        long id = ((Number) job.get("id")).longValue();
        out.put("steps", dao.steps(id));
        return out;
    }

    private Map<String, Object> enrichSummary(Map<String, Object> job) {
        Map<String, Object> out = new LinkedHashMap<>(job);
        String status = String.valueOf(job.get("status"));
        out.put("canCancel", Set.of("QUEUED", "RUNNING", "WAITING_INPUT").contains(status));
        out.put("canRetry", Set.of("FAILED", "PARTIAL", "CANCELLED").contains(status));
        return out;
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
            throw new ApiException(ErrorCode.NO_PERMISSION, "Your role has read-only access to AI tasks.");
        }
    }

    private static String defaultTitle(String jobType, String scopeRef) {
        return switch (jobType) {
            case "PROSPECT_RESEARCH" -> "A01 Prospect & product intelligence — " + scopeRef;
            case "STRATEGIC_PRIORITIES" -> "A02 Strategic priorities & initiatives — " + scopeRef;
            case "TECH_LANDSCAPE" -> "A03 Technical & architecture landscape — " + scopeRef;
            case "STAKEHOLDER_MAP" -> "A04 Stakeholder & buying committee — " + scopeRef;
            case "REGULATORY_BRIEF" -> "A05 Regulatory & compliance brief — " + scopeRef;
            case "COMPETITIVE_INTEL" -> "A06 Competitive battlecard — " + scopeRef;
            case "RFP_EXTRACTION" -> "A07 RFP requirement extraction — " + scopeRef;
            case "PRODUCT_FITMENT" -> "A08 Multi-product capability fitment — " + scopeRef;
            case "RESPONSE_SYNTHESIS" -> "A09 Cited response synthesis — " + scopeRef;
            case "STRATEGY_BRIEF" -> "A10 Win strategy & executive brief — " + scopeRef;
            case "COLLATERAL_DRAFT" -> "A11 Client collateral draft — " + scopeRef;
            case "ENGAGEMENT_SUMMARY" -> "A12 Permitted engagement intelligence — " + scopeRef;
            case "OUTCOME_LEARNING" -> "A13 Outcome learning & handover lessons — " + scopeRef;
            default -> "AI intelligence task — " + scopeRef;
        };
    }

    private static String defaultRoute(String scopeType, String scopeRef) {
        return switch (scopeType) {
            case "OPPORTUNITY", "ORGANISATION" -> "/sales/ds-sel-04";
            case "BID" -> "/presales/ds-bid-04";
            case "ROOM" -> "/sales/ds-sel-01";
            default -> "/sales/ds-sel-04";
        };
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

    private static String sha256(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
