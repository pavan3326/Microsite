package com.intellect.dealstudio.engagement;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

/**
 * Companion 04: Engagement & Relationship Intelligence REST API (`/api/deal-studio/v1/engagements`).
 */
@RestController
@RequestMapping(WebConfig.API + "/engagements")
public class EngagementIntelController {

    private final EngagementIntelService service;

    public EngagementIntelController(EngagementIntelService service) {
        this.service = service;
    }

    @GetMapping("/types")
    public List<Map<String, Object>> types(Caller c) {
        return service.listTypes(c);
    }

    @GetMapping("/timeline")
    public Map<String, Object> timeline(
            Caller c,
            @RequestParam(value = "oppRef", required = false) String oppRef,
            @RequestParam(value = "orgId", required = false) Long orgId,
            @RequestParam(value = "contactId", required = false) Long contactId,
            @RequestParam(value = "typeCode", required = false) String typeCode,
            @RequestParam(value = "team", required = false) String team,
            @RequestParam(value = "status", required = false) String status,
            @RequestParam(value = "q", required = false) String search) {
        return service.timeline(c, oppRef, orgId, contactId, typeCode, team, status, search);
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createEngagement(c, body));
    }

    @GetMapping("/{engId}")
    public Map<String, Object> detail(Caller c, @PathVariable long engId) {
        return service.getEngagement(c, engId);
    }

    @PostMapping("/{engId}/reschedule")
    public Map<String, Object> reschedule(
            Caller c, @PathVariable long engId, @RequestBody Map<String, Object> body) {
        return service.rescheduleEngagement(c, engId, body);
    }

    @PostMapping("/{engId}/outcomes")
    public Map<String, Object> addOutcome(
            Caller c, @PathVariable long engId, @RequestBody Map<String, Object> body) {
        return service.addOutcome(c, engId, body);
    }

    @PostMapping("/{engId}/analyze")
    public ResponseEntity<Map<String, Object>> analyze(Caller c, @PathVariable long engId) {
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(service.triggerAiAnalysis(c, engId));
    }

    @GetMapping("/prep")
    public Map<String, Object> prep(
            Caller c,
            @RequestParam(value = "oppRef", required = false) String oppRef,
            @RequestParam(value = "orgId", required = false) Long orgId) {
        return service.meetingPrep(c, oppRef, orgId);
    }

    @GetMapping("/client-milestones")
    public List<Map<String, Object>> clientMilestones(@RequestParam("oppRef") String oppRef) {
        return service.clientShareableMilestones(oppRef);
    }
}
