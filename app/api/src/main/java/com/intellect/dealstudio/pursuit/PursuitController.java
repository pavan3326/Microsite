package com.intellect.dealstudio.pursuit;

import java.io.IOException;
import java.io.InputStream;
import java.util.Map;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

@RestController
@RequestMapping(WebConfig.API + "/pursuit")
public class PursuitController {
    private final PursuitService service;

    public PursuitController(PursuitService service) {
        this.service = service;
    }

    @PostMapping("/brand-extract")
    public Map<String, Object> extract(Caller c, @RequestBody Map<String, Object> body) {
        return service.extract(c, body);
    }

    @GetMapping("/rooms")
    public Map<String, Object> rooms(Caller c) {
        return Map.of("items", service.rooms(c));
    }

    @PostMapping("/rooms")
    public ResponseEntity<Map<String, Object>> createRoom(Caller c, @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                           @RequestBody Map<String, Object> body) {
        Map<String, Object> room = service.createRoom(c, key, body);
        return ResponseEntity.status(201).eTag(String.valueOf(room.get("version"))).body(room);
    }

    @PutMapping("/rooms/{roomId}")
    public ResponseEntity<Map<String, Object>> updateRoom(Caller c, @PathVariable String roomId,
                                                          @RequestHeader(value = "If-Match", required = false) String match,
                                                          @RequestBody Map<String, Object> body) {
        return PursuitService.etag(service.updateRoom(c, roomId, match, body));
    }

    @PostMapping(value = "/rooms/{roomId}/documents", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> uploadDocument(Caller c, @PathVariable String roomId,
                                                              @RequestHeader(value = "If-Match", required = false) String match,
                                                              @RequestPart("file") MultipartFile file,
                                                              @RequestParam("title") String title,
                                                              @RequestParam(value = "category", defaultValue = "submission") String category,
                                                              @RequestParam(value = "summary", required = false) String summary,
                                                              @RequestParam(value = "requiresNda", defaultValue = "false") boolean requiresNda,
                                                              @RequestParam(value = "fileName", required = false) String fileName,
                                                              @RequestParam(value = "mimeType", required = false) String mimeType) {
        String resolvedFileName = fileName != null && !fileName.isBlank() ? fileName : file.getOriginalFilename();
        String resolvedMimeType = mimeType != null && !mimeType.isBlank() ? mimeType : file.getContentType();
        try (InputStream in = file.getInputStream()) {
            Map<String, Object> room = service.addDocumentStream(c, roomId, match, title, category, summary,
                    resolvedFileName, resolvedMimeType, requiresNda, in);
            return ResponseEntity.status(201).eTag(String.valueOf(room.get("version"))).body(room);
        } catch (IOException e) {
            throw new ApiException(ErrorCode.VAL_FMT, "The uploaded file could not be read.", "file");
        }
    }

    @PostMapping(value = "/rooms/{roomId}/documents", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> addDocument(Caller c, @PathVariable String roomId,
                                                           @RequestHeader(value = "If-Match", required = false) String match,
                                                           @RequestBody Map<String, Object> body) {
        Map<String, Object> room = service.addDocument(c, roomId, match, body);
        return ResponseEntity.status(201).eTag(String.valueOf(room.get("version"))).body(room);
    }

    @DeleteMapping("/rooms/{roomId}/documents/{docId}")
    public ResponseEntity<Map<String, Object>> deleteDocument(Caller c, @PathVariable String roomId,
                                                              @PathVariable String docId,
                                                              @RequestHeader(value = "If-Match", required = false) String match) {
        return PursuitService.etag(service.deleteDocument(c, roomId, docId, match));
    }

    @PostMapping("/rooms/{roomId}/guards/{guardId}/actions/resolve")
    public ResponseEntity<Map<String, Object>> resolveGuard(Caller c, @PathVariable String roomId, @PathVariable String guardId,
                                                               @RequestHeader(value = "If-Match", required = false) String match) {
        return PursuitService.etag(service.resolveGuard(c, roomId, guardId, match));
    }

    @PostMapping("/rooms/{roomId}/actions/submit-approval")
    public ResponseEntity<Map<String, Object>> submitRoom(Caller c, @PathVariable String roomId,
                                                            @RequestHeader(value = "If-Match", required = false) String match) {
        return PursuitService.etag(service.submitRoom(c, roomId, match));
    }

    @PostMapping("/rooms/{roomId}/actions/approve")
    public ResponseEntity<Map<String, Object>> approveRoom(Caller c, @PathVariable String roomId,
                                                             @RequestHeader(value = "If-Match", required = false) String match) {
        return PursuitService.etag(service.approveRoom(c, roomId, match));
    }

    @PostMapping("/rooms/{roomId}/actions/return")
    public ResponseEntity<Map<String, Object>> returnRoom(Caller c, @PathVariable String roomId,
                                                            @RequestHeader(value = "If-Match", required = false) String match,
                                                            @RequestBody Map<String, Object> body) {
        return PursuitService.etag(service.returnRoom(c, roomId, match, body));
    }

    @PostMapping("/rooms/{roomId}/versions")
    public ResponseEntity<Map<String, Object>> createVersion(Caller c, @PathVariable String roomId,
                                                                @RequestHeader(value = "If-Match", required = false) String match,
                                                                @RequestBody Map<String, Object> body) {
        Map<String, Object> room = service.createVersion(c, roomId, match, body);
        return ResponseEntity.status(201).eTag(String.valueOf(room.get("version"))).body(room);
    }

    @PostMapping("/rooms/{roomId}/versions/{versionNumber}/actions/approve")
    public ResponseEntity<Map<String, Object>> approveVersion(Caller c, @PathVariable String roomId, @PathVariable int versionNumber,
                                                                @RequestHeader(value = "If-Match", required = false) String match) {
        return PursuitService.etag(service.approveVersion(c, roomId, versionNumber, match));
    }

    @PostMapping("/rooms/{roomId}/guests")
    public ResponseEntity<Map<String, Object>> inviteGuest(Caller c, @PathVariable String roomId,
                                                             @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                             @RequestBody Map<String, Object> body) {
        return ResponseEntity.status(201).body(service.inviteGuest(c, roomId, key, body));
    }

    @PostMapping("/rooms/{roomId}/guests/{guestId}/actions/{action}")
    public ResponseEntity<Map<String, Object>> guestAction(Caller c, @PathVariable String roomId, @PathVariable String guestId,
                                                             @PathVariable String action,
                                                             @RequestHeader(value = "If-Match", required = false) String match) {
        return PursuitService.etag(service.guestAction(c, roomId, guestId, action, match));
    }

    @GetMapping("/opportunities")
    public Map<String, Object> opportunities(Caller c) {
        return Map.of("items", service.opportunities(c));
    }

    @PostMapping("/opportunities")
    public ResponseEntity<Map<String, Object>> createOpportunity(Caller c, @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                                   @RequestBody Map<String, Object> body) {
        Map<String, Object> opportunity = service.createOpportunity(c, key, body);
        return ResponseEntity.status(201).eTag(String.valueOf(opportunity.get("version"))).body(opportunity);
    }

    @PutMapping("/opportunities/{ref}")
    public ResponseEntity<Map<String, Object>> updateOpportunity(Caller c, @PathVariable String ref,
                                                                   @RequestHeader(value = "If-Match", required = false) String match,
                                                                   @RequestBody Map<String, Object> body) {
        return PursuitService.etag(service.updateOpportunity(c, ref, match, body));
    }

    @PostMapping("/opportunities/{ref}/actions/advance")
    public ResponseEntity<Map<String, Object>> advance(Caller c, @PathVariable String ref,
                                                          @RequestHeader(value = "If-Match", required = false) String match) {
        return PursuitService.etag(service.advance(c, ref, match));
    }

    @PostMapping("/opportunities/{ref}/actions/bid-decision")
    public ResponseEntity<Map<String, Object>> bidDecision(Caller c, @PathVariable String ref,
                                                             @RequestHeader(value = "If-Match", required = false) String match,
                                                             @RequestBody Map<String, Object> body) {
        return PursuitService.etag(service.bidDecision(c, ref, match, body));
    }

    @PostMapping("/opportunities/{ref}/actions/close")
    public ResponseEntity<Map<String, Object>> close(Caller c, @PathVariable String ref,
                                                       @RequestHeader(value = "If-Match", required = false) String match,
                                                       @RequestBody Map<String, Object> body) {
        return PursuitService.etag(service.close(c, ref, match, body));
    }

    @GetMapping("/handovers")
    public Map<String, Object> handovers(Caller c) {
        return Map.of("items", service.handovers(c));
    }

    @PutMapping("/handovers/{oppRef}")
    public ResponseEntity<Map<String, Object>> updateHandover(Caller c, @PathVariable String oppRef,
                                                              @RequestHeader(value = "If-Match", required = false) String match,
                                                              @RequestBody Map<String, Object> body) {
        return PursuitService.etag(service.updateHandover(c, oppRef, match, body));
    }

    @PostMapping("/handovers/{oppRef}/actions/baseline")
    public ResponseEntity<Map<String, Object>> baselineHandover(Caller c, @PathVariable String oppRef,
                                                                @RequestHeader(value = "If-Match", required = false) String match) {
        return PursuitService.etag(service.baselineHandover(c, oppRef, match));
    }

    @GetMapping("/campaigns")
    public Map<String, Object> campaigns(Caller c) {
        return Map.of("items", service.campaigns(c));
    }

    @PostMapping("/campaigns")
    public ResponseEntity<Map<String, Object>> createCampaign(Caller c,
                                                              @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                              @RequestBody Map<String, Object> body) {
        Map<String, Object> campaign = service.createCampaign(c, key, body);
        return ResponseEntity.status(201).eTag(String.valueOf(campaign.get("version"))).body(campaign);
    }

    @PostMapping("/campaigns/{campaignId}/invites")
    public ResponseEntity<Map<String, Object>> inviteCampaign(Caller c, @PathVariable String campaignId,
                                                              @RequestHeader(value = "If-Match", required = false) String match,
                                                              @RequestBody Map<String, Object> body) {
        return PursuitService.etag(service.inviteCampaign(c, campaignId, match, body));
    }
}
