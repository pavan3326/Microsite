package com.intellect.dealstudio.admin;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.jobs.StorageOrphanReconciliationJob;
import com.intellect.dealstudio.storage.DocumentObjectStorage;
import com.intellect.dealstudio.workflow.WorkflowGate;

/**
 * Admin maintenance endpoint for on-demand object storage orphan preview and reconciliation.
 */
@RestController
@RequestMapping(WebConfig.API + "/admin/storage")
public class StorageMaintenanceController {

    private final WorkflowGate gate;
    private final StorageOrphanReconciliationJob reconciliationJob;
    private final DocumentObjectStorage storage;

    public StorageMaintenanceController(WorkflowGate gate, StorageOrphanReconciliationJob reconciliationJob,
                                        DocumentObjectStorage storage) {
        this.gate = gate;
        this.reconciliationJob = reconciliationJob;
        this.storage = storage;
    }

    /** Dry-run preview of stored object counts by area before running deletion (Task #72). */
    @GetMapping("/preview-orphans")
    public Map<String, Object> previewOrphans(Caller c, @RequestParam(required = false) Long graceMinutes) {
        gate.require(c, "DS-ADM-01");
        gate.role(c, "ADM");
        Duration grace = graceMinutes == null ? reconciliationJob.configuredGraceWindow() : Duration.ofMinutes(Math.max(0, graceMinutes));
        int roomDocs = storage.list("room-docs/").size();
        int offline = storage.list("offline-artifacts/").size();
        int rfp = storage.list("rfp-imports/").size();
        Map<String, Object> byArea = new LinkedHashMap<>();
        byArea.put("roomDocuments", roomDocs);
        byArea.put("offlineArtifacts", offline);
        byArea.put("rfpImports", rfp);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("dryRun", true);
        out.put("graceMinutes", grace.toMinutes());
        out.put("totalStoredObjects", roomDocs + offline + rfp);
        out.put("countsByArea", byArea);
        return out;
    }

    @PostMapping("/actions/reconcile-orphans")
    public Map<String, Object> reconcileOrphans(Caller c,
                                                @RequestParam(required = false) Long graceMinutes) {
        gate.require(c, "DS-ADM-01");
        gate.role(c, "ADM");
        Duration grace;
        if (graceMinutes == null) {
            grace = reconciliationJob.configuredGraceWindow();
        } else {
            if (graceMinutes < 0) {
                throw new ApiException(ErrorCode.VAL_RANGE, "graceMinutes must be zero or greater.", "graceMinutes");
            }
            grace = Duration.ofMinutes(graceMinutes);
        }
        StorageOrphanReconciliationJob.ReconciliationResult result = reconciliationJob.reconcile(grace, c.login());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("scannedCount", result.scannedCount());
        out.put("activePreservedCount", result.activePreservedCount());
        out.put("recentPreservedCount", result.recentPreservedCount());
        out.put("purgedCount", result.purgedCount());
        out.put("reclaimedBytes", result.reclaimedBytes());
        out.put("graceMinutes", grace.toMinutes());
        return out;
    }
}
