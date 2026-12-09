package com.intellect.dealstudio.engagement;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

@RestController
@RequestMapping(WebConfig.API + "/engagement")
public class EngagementController {
    private final EngagementService service;

    public EngagementController(EngagementService service) {
        this.service = service;
    }

    @GetMapping("/workspace")
    public Map<String, Object> workspace(Caller caller) {
        return service.workspace(caller);
    }

    @GetMapping("/prospects/{opportunityRef}")
    public Map<String, Object> prospect(Caller caller, @PathVariable String opportunityRef) {
        return service.prospect(caller, opportunityRef);
    }

    @GetMapping("/leadership/pipeline")
    public Map<String, Object> pipeline(Caller caller) {
        return service.pipeline(caller);
    }

    @GetMapping("/learning")
    public Map<String, Object> learning(Caller caller) {
        return service.learning(caller);
    }

    @PostMapping("/learning/{lessonId}/actions/record")
    public ResponseEntity<Map<String, Object>> recordLearningAction(
            Caller caller, @PathVariable String lessonId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestBody Map<String, Object> body) {
        Map<String, Object> updated = service.recordLearningAction(caller, lessonId, ifMatch, body);
        return ResponseEntity.ok().eTag(String.valueOf(updated.get("version"))).body(updated);
    }

    @GetMapping("/pilot-measures")
    public Map<String, Object> pilotMeasures(Caller caller) {
        return service.pilotMeasures(caller);
    }

    @org.springframework.web.bind.annotation.PutMapping("/pilot-measures/{measureId}")
    public ResponseEntity<Map<String, Object>> updatePilotMeasure(
            Caller caller, @PathVariable String measureId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestBody Map<String, Object> body) {
        Map<String, Object> updated = service.updatePilotMeasure(caller, measureId, ifMatch, body);
        return ResponseEntity.ok().eTag(String.valueOf(updated.get("version"))).body(updated);
    }
}
