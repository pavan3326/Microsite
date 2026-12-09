package com.intellect.dealstudio.enablement;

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
@RequestMapping(WebConfig.API + "/studio-ext")
public class EnablementPartnerController {
    private final EnablementPartnerService service;

    public EnablementPartnerController(EnablementPartnerService service) {
        this.service = service;
    }

    @GetMapping("/sandbox-mapping")
    public Map<String, Object> getSandboxMappings(Caller c) { return service.getSandboxMappings(c); }

    @PutMapping("/sandbox-mapping/{id}")
    public Map<String, Object> updateSandboxMapping(Caller c, @PathVariable String id,
            @RequestHeader(value = "If-Match", required = false) String ifMatch, @RequestBody Map<String, Object> body) {
        return service.updateSandboxMapping(c, id, ifMatch, body);
    }

    @GetMapping("/developer-kit")
    public Map<String, Object> getDeveloperKit(Caller c) { return service.getDeveloperKit(c); }

    @PostMapping("/developer-kit/keys")
    public ResponseEntity<Map<String, Object>> issueDeveloperKey(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.issueDeveloperKey(c, body));
    }

    @GetMapping("/enablement/hub")
    public Map<String, Object> getEnablementHub(Caller c) { return service.getEnablementHub(c); }

    @PostMapping("/enablement/hub")
    public ResponseEntity<Map<String, Object>> addPlaybook(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.addPlaybook(c, body));
    }

    @GetMapping("/enablement/practice-rooms")
    public Map<String, Object> getPracticeRooms(Caller c) { return service.getPracticeRooms(c); }

    @PostMapping("/enablement/practice-rooms")
    public ResponseEntity<Map<String, Object>> createPracticeRoom(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.createPracticeRoom(c, body));
    }

    @GetMapping("/partner/deals")
    public Map<String, Object> getPartnerDeals(Caller c) { return service.getPartnerDeals(c); }

    @PostMapping("/partner/deals")
    public ResponseEntity<Map<String, Object>> registerPartnerDeal(Caller c, @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.registerPartnerDeal(c, body));
    }

    @PostMapping("/partner/deals/{dealId}/actions/approve")
    public Map<String, Object> approvePartnerDeal(Caller c, @PathVariable String dealId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return service.approvePartnerDeal(c, dealId, ifMatch);
    }
}
