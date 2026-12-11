package com.intellect.dealstudio.spine;

import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

/**
 * REST endpoints for the Wave 2.5 Unified Information Architecture Spine:
 * Organisations, Contacts, Opportunity Context Header, Multi-Product Mapping,
 * Stakeholders, Prospect Knowledge Book Facts, and Change Impact Queue.
 */
@RestController
@RequestMapping(WebConfig.API + "/spine")
public class SpineController {

    private final SpineService spine;

    public SpineController(SpineService spine) {
        this.spine = spine;
    }

    @GetMapping("/organisations")
    public List<Map<String, Object>> searchOrganisations(Caller c, @RequestParam(value = "q", required = false) String q) {
        return spine.searchOrganisations(c, q);
    }

    @PostMapping("/organisations")
    public Map<String, Object> createOrganisation(Caller c, @RequestBody Map<String, Object> body) {
        return spine.createOrganisation(c, body);
    }

    @GetMapping("/organisations/{orgId}/contacts")
    public List<Map<String, Object>> contacts(Caller c, @PathVariable long orgId) {
        return spine.contacts(c, orgId);
    }

    @PostMapping("/organisations/{orgId}/contacts")
    public Map<String, Object> createContact(Caller c, @PathVariable long orgId, @RequestBody Map<String, Object> body) {
        return spine.createContact(c, orgId, body);
    }

    @GetMapping("/opportunities/{oppRef}/context")
    public Map<String, Object> opportunityContext(Caller c, @PathVariable String oppRef) {
        return spine.opportunityContext(c, oppRef);
    }

    @PostMapping("/opportunities/{oppRef}/actions/link-organisation")
    public Map<String, Object> linkOrg(Caller c, @PathVariable String oppRef, @RequestBody Map<String, Object> body) {
        if (!(body.get("orgId") instanceof Number n)) {
            throw new ApiException(ErrorCode.VAL_REQ, "Provide orgId.", "orgId");
        }
        return spine.linkOpportunityToOrganisation(c, oppRef, n.longValue());
    }

    @PostMapping("/opportunities/{oppRef}/products")
    public Map<String, Object> addProduct(Caller c, @PathVariable String oppRef, @RequestBody Map<String, Object> body) {
        return spine.addOpportunityProduct(c, oppRef, body);
    }

    @PatchMapping("/opportunities/{oppRef}/products/{oppProductId}")
    public ResponseEntity<Map<String, Object>> updateProduct(
            Caller c, @PathVariable String oppRef, @PathVariable long oppProductId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestBody Map<String, Object> body) {
        Map<String, Object> out = spine.updateOpportunityProduct(c, oppRef, oppProductId, parseVersion(ifMatch), body);
        return ResponseEntity.ok().eTag(String.valueOf(out.get("version"))).body(out);
    }

    @PostMapping("/opportunities/{oppRef}/stakeholders")
    public Map<String, Object> addStakeholder(Caller c, @PathVariable String oppRef, @RequestBody Map<String, Object> body) {
        return spine.addStakeholder(c, oppRef, body);
    }

    @PatchMapping("/opportunities/{oppRef}/stakeholders/{stakeholderId}")
    public ResponseEntity<Map<String, Object>> updateStakeholder(
            Caller c, @PathVariable String oppRef, @PathVariable long stakeholderId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestBody Map<String, Object> body) {
        Map<String, Object> out = spine.updateStakeholder(c, oppRef, stakeholderId, parseVersion(ifMatch), body);
        return ResponseEntity.ok().eTag(String.valueOf(out.get("version"))).body(out);
    }

    @PostMapping("/opportunities/{oppRef}/facts")
    public Map<String, Object> addFact(Caller c, @PathVariable String oppRef, @RequestBody Map<String, Object> body) {
        return spine.addFact(c, oppRef, body);
    }

    @PatchMapping("/opportunities/{oppRef}/facts/{factId}")
    public ResponseEntity<Map<String, Object>> reviewFact(
            Caller c, @PathVariable String oppRef, @PathVariable long factId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestBody Map<String, Object> body) {
        Map<String, Object> out = spine.reviewFact(c, oppRef, factId, parseVersion(ifMatch), body);
        return ResponseEntity.ok().eTag(String.valueOf(out.get("version"))).body(out);
    }

    @PostMapping("/opportunities/{oppRef}/impacts/{impactId}/actions/resolve")
    public Map<String, Object> resolveImpact(Caller c, @PathVariable String oppRef, @PathVariable long impactId,
                                             @RequestBody(required = false) Map<String, Object> body) {
        String status = body == null ? "RESOLVED" : String.valueOf(body.getOrDefault("status", "RESOLVED"));
        return spine.resolveImpact(c, oppRef, impactId, status);
    }

    private static long parseVersion(String ifMatch) {
        if (ifMatch == null || ifMatch.isBlank()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Provide an If-Match version header.", "If-Match");
        }
        try {
            return Long.parseLong(ifMatch.replace("\"", "").trim());
        } catch (NumberFormatException e) {
            throw new ApiException(ErrorCode.VAL_FMT, "If-Match must be a numeric version.", "If-Match");
        }
    }
}
