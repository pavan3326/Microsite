package com.intellect.dealstudio.knowledge;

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
@RequestMapping(WebConfig.API + "/knowledge")
public class KnowledgeController {
    private final KnowledgeService service;

    public KnowledgeController(KnowledgeService service) {
        this.service = service;
    }

    @GetMapping("/overview")
    public Map<String, Object> overview(Caller c,
            @RequestParam(defaultValue = "DS-KNW-01") String screenId,
            @RequestParam(required = false) String productLine) {
        return service.overview(c, screenId, productLine);
    }

    @PostMapping("/annexures")
    public ResponseEntity<Map<String, Object>> addAnnexure(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addAnnexure(c, body));
    }

    @PostMapping("/uploads")
    public ResponseEntity<Map<String, Object>> addUpload(Caller c, @RequestParam(required = false) String productLine, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addUpload(c, productLine, body));
    }

    @PostMapping("/release-diffs/{diffId}/actions/approve")
    public Map<String, Object> approveDiff(Caller c, @PathVariable String diffId,
            @RequestParam(required = false) String productLine,
            @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return service.approveDiff(c, productLine, diffId, ifMatch);
    }

    @PostMapping("/journeys")
    public ResponseEntity<Map<String, Object>> addJourney(Caller c, @RequestParam(required = false) String productLine, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addJourney(c, productLine, body));
    }

    @PostMapping("/features")
    public ResponseEntity<Map<String, Object>> addFeature(Caller c, @RequestParam(required = false) String productLine, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addFeature(c, productLine, body));
    }

    @PostMapping("/answers")
    public ResponseEntity<Map<String, Object>> addAnswer(Caller c, @RequestParam(required = false) String productLine, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addAnswer(c, productLine, body));
    }

    @PostMapping("/proofs")
    public ResponseEntity<Map<String, Object>> addProof(Caller c, @RequestParam(required = false) String productLine, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addProof(c, productLine, body));
    }

    @PostMapping("/proofs/{proofId}/actions/approve-consent")
    public Map<String, Object> approveProofConsent(Caller c, @PathVariable String proofId,
            @RequestParam(required = false) String productLine,
            @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return service.approveProofConsent(c, productLine, proofId, ifMatch);
    }

    @PostMapping("/collateral")
    public ResponseEntity<Map<String, Object>> addCollateral(Caller c, @RequestParam(required = false) String productLine, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addCollateral(c, productLine, body));
    }

    @PostMapping("/templates")
    public ResponseEntity<Map<String, Object>> addTemplate(Caller c, @RequestParam(required = false) String productLine, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addTemplate(c, productLine, body));
    }

    @PostMapping("/regional-teams")
    public ResponseEntity<Map<String, Object>> addRegionalMember(Caller c, @RequestParam(required = false) String productLine, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addRegionalMember(c, productLine, body));
    }

    @PostMapping("/readiness/actions/check")
    public Map<String, Object> runReadinessCheck(Caller c, @RequestParam(required = false) String productLine,
            @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return service.runReadinessCheck(c, productLine, ifMatch);
    }

    @PostMapping("/readiness/actions/publish")
    public Map<String, Object> publishLineVersion(Caller c, @RequestParam(required = false) String productLine,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestBody(required = false) Map<String, Object> body) {
        return service.publishLineVersion(c, productLine, ifMatch, body == null ? Map.of() : body);
    }

    @PostMapping("/health/{issueId}/actions/resolve")
    public Map<String, Object> resolveHealthIssue(Caller c, @PathVariable String issueId,
            @RequestParam(required = false) String productLine,
            @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return service.resolveHealthIssue(c, productLine, issueId, ifMatch);
    }

    @PostMapping("/promotions/{promoId}/actions/promote")
    public Map<String, Object> promoteBidAnswer(Caller c, @PathVariable String promoId,
            @RequestParam(required = false) String productLine,
            @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return service.promoteBidAnswer(c, productLine, promoId, ifMatch);
    }
}
