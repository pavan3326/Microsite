package com.intellect.dealstudio.bid;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

@RestController
@RequestMapping(WebConfig.API + "/bids/{bidRef}")
public class BidWorkbenchExtController {
    private final BidWorkbenchExtService service;

    public BidWorkbenchExtController(BidWorkbenchExtService service) {
        this.service = service;
    }

    @GetMapping("/expert-queries")
    public Map<String, Object> listExpertQueries(Caller c, @PathVariable String bidRef) {
        return service.listExpertQueries(c, bidRef);
    }

    @PostMapping("/expert-queries")
    public ResponseEntity<Map<String, Object>> createExpertQuery(Caller c, @PathVariable String bidRef, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.createExpertQuery(c, bidRef, body));
    }

    @PostMapping("/expert-queries/{queryId}/actions/answer")
    public Map<String, Object> answerExpertQuery(Caller c, @PathVariable String bidRef, @PathVariable String queryId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch, @RequestBody Map<String, Object> body) {
        return service.answerExpertQuery(c, bidRef, queryId, ifMatch, body);
    }

    @GetMapping("/cockpit")
    public Map<String, Object> getCockpit(Caller c, @PathVariable String bidRef) {
        return service.getCockpit(c, bidRef);
    }

    @PostMapping("/cockpit/actions/chase")
    public Map<String, Object> chaseSection(Caller c, @PathVariable String bidRef, @RequestBody Map<String, Object> body) {
        return service.chaseSection(c, bidRef, body);
    }

    @GetMapping("/deliverables")
    public Map<String, Object> getDeliverables(Caller c, @PathVariable String bidRef) {
        return service.getDeliverables(c, bidRef);
    }

    @PutMapping("/deliverables/technical")
    public Map<String, Object> updateTechnical(Caller c, @PathVariable String bidRef,
            @RequestHeader(value = "If-Match", required = false) String ifMatch, @RequestBody Map<String, Object> body) {
        return service.updateTechnical(c, bidRef, ifMatch, body);
    }

    @PutMapping("/deliverables/sizing")
    public Map<String, Object> updateSizing(Caller c, @PathVariable String bidRef,
            @RequestHeader(value = "If-Match", required = false) String ifMatch, @RequestBody Map<String, Object> body) {
        return service.updateSizing(c, bidRef, ifMatch, body);
    }

    @PostMapping("/deliverables/deviations")
    public ResponseEntity<Map<String, Object>> addDeviation(Caller c, @PathVariable String bidRef, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addDeviation(c, bidRef, body));
    }

    @GetMapping("/prebid-questions")
    public Map<String, Object> listPrebidQuestions(Caller c, @PathVariable String bidRef) {
        return service.listPrebidQuestions(c, bidRef);
    }

    @PostMapping("/prebid-questions")
    public ResponseEntity<Map<String, Object>> createPrebidQuestion(Caller c, @PathVariable String bidRef, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.createPrebidQuestion(c, bidRef, body));
    }

    @PostMapping("/prebid-questions/{qId}/actions/log-answer")
    public Map<String, Object> logPrebidAnswer(Caller c, @PathVariable String bidRef, @PathVariable String qId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch, @RequestBody Map<String, Object> body) {
        return service.logPrebidAnswer(c, bidRef, qId, ifMatch, body);
    }

    @GetMapping("/kit")
    public Map<String, Object> getKit(Caller c, @PathVariable String bidRef) {
        return service.getKit(c, bidRef);
    }

    @PutMapping("/kit/{partId}")
    public Map<String, Object> updateKitPart(Caller c, @PathVariable String bidRef, @PathVariable String partId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch, @RequestBody Map<String, Object> body) {
        return service.updateKitPart(c, bidRef, partId, ifMatch, body);
    }

    @GetMapping("/clarifications")
    public Map<String, Object> listClarifications(Caller c, @PathVariable String bidRef) {
        return service.listClarifications(c, bidRef);
    }

    @PostMapping("/clarifications")
    public ResponseEntity<Map<String, Object>> createClarification(Caller c, @PathVariable String bidRef, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.createClarification(c, bidRef, body));
    }

    @PostMapping("/clarifications/{cId}/actions/answer")
    public Map<String, Object> answerClarification(Caller c, @PathVariable String bidRef, @PathVariable String cId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch, @RequestBody Map<String, Object> body) {
        return service.answerClarification(c, bidRef, cId, ifMatch, body);
    }

    @PostMapping("/clarifications/{cId}/actions/signoff")
    public Map<String, Object> signoffClarification(Caller c, @PathVariable String bidRef, @PathVariable String cId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return service.signoffClarification(c, bidRef, cId, ifMatch);
    }
}
