package com.intellect.dealstudio.sandbox;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.iam.Caller;

@RestController
@RequestMapping("/api/ds/v1/sandbox")
public class SandboxController {
    private final SandboxService service;
    public SandboxController(SandboxService service) { this.service = service; }

    @GetMapping("/requests")
    public Map<String, Object> list(Caller caller) { return service.list(caller); }

    @PostMapping("/requests")
    public ResponseEntity<Map<String, Object>> create(Caller caller,
            @RequestHeader(value = "Idempotency-Key", required = false) String key,
            @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).eTag("\"1\"").body(service.create(caller, key, body));
    }

    @PostMapping("/requests/{requestId}/actions/{action}")
    public ResponseEntity<Map<String, Object>> lifecycle(Caller caller, @PathVariable String requestId,
            @PathVariable String action, @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> result = service.lifecycle(caller, requestId, action, ifMatch, body == null ? Map.of() : body);
        return ResponseEntity.ok().eTag(String.valueOf(result.get("version"))).body(result);
    }
}
