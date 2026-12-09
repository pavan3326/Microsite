package com.intellect.dealstudio.admin;

import java.util.Map;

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

@RestController
@RequestMapping(WebConfig.API + "/admin")
public class AdminGovernanceController {
    private final AdminGovernanceService service;

    public AdminGovernanceController(AdminGovernanceService service) {
        this.service = service;
    }

    @GetMapping("/overview")
    public Map<String, Object> overview(Caller c,
            @RequestParam(defaultValue = "DS-ADM-01") String screenId,
            @RequestParam(required = false) String q) {
        return service.overview(c, screenId, q);
    }

    @PostMapping("/users/grants")
    public ResponseEntity<Map<String, Object>> grantRole(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.grantRole(c, body));
    }

    @PostMapping("/users/grants/{grantId}/actions/confirm-review")
    public Map<String, Object> confirmAccessReview(Caller c, @PathVariable String grantId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return service.confirmAccessReview(c, grantId, ifMatch);
    }

    @PostMapping("/owner-groups")
    public ResponseEntity<Map<String, Object>> saveOwnerGroup(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.saveOwnerGroup(c, body));
    }

    @PostMapping("/metadata")
    public ResponseEntity<Map<String, Object>> addMetadataValue(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addMetadataValue(c, body));
    }

    @PostMapping("/approval-chains")
    public ResponseEntity<Map<String, Object>> addApprovalChain(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addApprovalChain(c, body));
    }

    @PostMapping("/terminology")
    public ResponseEntity<Map<String, Object>> addTerminology(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addTerminology(c, body));
    }

    @PostMapping("/templates")
    public ResponseEntity<Map<String, Object>> addTemplate(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addTemplate(c, body));
    }

    @PostMapping("/integrations")
    public ResponseEntity<Map<String, Object>> addIntegration(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addIntegration(c, body));
    }

    @PostMapping("/releases")
    public ResponseEntity<Map<String, Object>> createRelease(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.createRelease(c, body));
    }

    @PostMapping("/releases/{releaseId}/actions/{action}")
    public Map<String, Object> releaseAction(Caller c, @PathVariable String releaseId, @PathVariable String action,
            @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return service.releaseAction(c, releaseId, action, ifMatch);
    }

    @PostMapping("/scales")
    public ResponseEntity<Map<String, Object>> addScale(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addScale(c, body));
    }

    @PostMapping("/scales/{scaleId}/actions/confirm-money")
    public Map<String, Object> confirmScaleMoney(Caller c, @PathVariable String scaleId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return service.confirmScaleMoney(c, scaleId, ifMatch);
    }

    @PostMapping("/product-lines")
    public ResponseEntity<Map<String, Object>> registerProductLine(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.registerProductLine(c, body));
    }
}
