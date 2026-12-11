package com.intellect.dealstudio.ai;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.jobs.OutboxService;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * Companion 03 AI Wave 2 service: Connector readiness, evidence provenance lookup,
 * and optimistic-locked human Review Queue decisions (KN-01, SEC-01, SEC-02).
 */
@Service
public class AiProvenanceService {

    private static final Set<String> WRITE_ROLES = Set.of("SEL", "FNL", "TCH", "BMG", "FAP", "ADM", "SOP", "PLA", "CED");
    private static final List<String> ALLOWED_SCREENS = List.of(
            "DS-STU-01", "DS-SEL-04", "DS-SEL-05", "DS-SEL-08", "DS-BID-01", "DS-BID-11", "DS-MTG-01");

    private final AiProvenanceDao provenanceDao;
    private final SpineDao spineDao;
    private final AiModelProvider modelProvider;
    private final FieldPolicyService policy;
    private final OutboxService outbox;

    public AiProvenanceService(
            AiProvenanceDao provenanceDao,
            SpineDao spineDao,
            AiModelProvider modelProvider,
            FieldPolicyService policy,
            OutboxService outbox) {
        this.provenanceDao = provenanceDao;
        this.spineDao = spineDao;
        this.modelProvider = modelProvider;
        this.policy = policy;
        this.outbox = outbox;
    }

    public Map<String, Object> connectorReadiness(Caller c) {
        requireRead(c);
        List<Map<String, Object>> connectors = provenanceDao.listConnectors();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("connectors", connectors);
        out.put("modelProvider", Map.of(
                "code", modelProvider.providerCode(),
                "liveModelConfigured", modelProvider.isLiveModelConfigured(),
                "status", modelProvider.isLiveModelConfigured() ? "AVAILABLE" : "FIXTURE_ONLY",
                "detail", modelProvider.isLiveModelConfigured()
                        ? "Live enterprise LLM router configured."
                        : "Live LLM provider not configured yet; using deterministic local adapter with zero fabricated external claims."));
        return out;
    }

    public Map<String, Object> listReviewQueue(Caller c, String oppRef, String status) {
        requireRead(c);
        String opp = blankNull(oppRef);
        String st = blankNull(status) == null ? null : status.trim().toUpperCase(Locale.ROOT);
        List<Map<String, Object>> rows = provenanceDao.listReviewTasks(opp, st);
        for (Map<String, Object> row : rows) {
            long factId = ((Number) row.get("factId")).longValue();
            row.put("evidence", provenanceDao.evidenceForFact(factId));
        }
        int pendingCount = provenanceDao.countPendingReviewTasks(opp);
        return Map.of(
                "items", rows,
                "pendingCount", pendingCount);
    }

    public Map<String, Object> evidenceForFact(Caller c, long factId) {
        requireRead(c);
        Map<String, Object> fact = spineDao.fact(factId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Knowledge Book fact not found."));
        return Map.of(
                "fact", fact,
                "evidence", provenanceDao.evidenceForFact(factId));
    }

    /**
     * KN-01: Human review decision with optimistic concurrency check (`expectedVersion`).
     * APPROVE promotes DS_KNW_FACT to VERIFIED; REJECT marks DS_KNW_FACT DISPUTED;
     * SUPERSEDE marks DS_KNW_FACT SUPERSEDED.
     */
    @Transactional
    public Map<String, Object> decideReviewTask(Caller c, long taskId, Map<String, Object> body) {
        requireWrite(c);
        Map<String, Object> task = provenanceDao.findReviewTask(taskId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "AI review task not found."));

        String decision = body == null || body.get("decision") == null
                ? null
                : String.valueOf(body.get("decision")).trim().toUpperCase(Locale.ROOT);
        if (decision == null || !Set.of("APPROVE", "REJECT", "SUPERSEDE").contains(decision)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Decision must be APPROVE, REJECT, or SUPERSEDE.", "decision");
        }
        if (!(body.get("expectedVersion") instanceof Number evNum)) {
            throw new ApiException(ErrorCode.VAL_REQ, "Provide expectedVersion for optimistic concurrency.", "expectedVersion");
        }
        long expectedVersion = evNum.longValue();
        String notes = blankNull(body.get("notes"));

        String nextTaskStatus = switch (decision) {
            case "APPROVE" -> "APPROVED";
            case "REJECT" -> "REJECTED";
            default -> "SUPERSEDED";
        };
        String nextFactStatus = switch (decision) {
            case "APPROVE" -> "VERIFIED";
            case "REJECT" -> "DISPUTED";
            default -> "SUPERSEDED";
        };

        int updated = provenanceDao.decideReviewTask(taskId, expectedVersion, nextTaskStatus, notes, c.login());
        if (updated == 0) {
            throw new ApiException(ErrorCode.VERSION_STALE,
                    "This review task was updated by someone else. Refresh and review the latest version.");
        }

        long factId = ((Number) task.get("factId")).longValue();
        long factVersion = ((Number) task.get("factVersion")).longValue();
        String visibility = String.valueOf(task.getOrDefault("visibility", "INTERNAL"));
        int factUpdated = spineDao.updateFactStatus(factId, factVersion, nextFactStatus, visibility, c.login());
        if (factUpdated == 0) {
            throw new ApiException(ErrorCode.VERSION_STALE,
                    "The underlying Knowledge Book fact was modified concurrently. Refresh and retry.");
        }

        outbox.publish("AiReviewTaskDecided", "OPPORTUNITY",
                String.valueOf(task.getOrDefault("oppRef", "ORG")),
                Map.of("taskId", taskId, "factId", factId, "decision", decision, "actor", c.login()));

        Map<String, Object> refreshed = provenanceDao.findReviewTask(taskId).orElseThrow();
        refreshed.put("evidence", provenanceDao.evidenceForFact(factId));
        return refreshed;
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
            throw new ApiException(ErrorCode.NO_PERMISSION, "Your role has read-only access to AI review decisions.");
        }
    }

    private static String blankNull(Object v) {
        if (v == null) return null;
        String s = String.valueOf(v).trim();
        return s.isEmpty() ? null : s;
    }
}
