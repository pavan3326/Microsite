package com.intellect.dealstudio.commercial;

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

import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.room.RoomWorkspaceService;

@RestController
@RequestMapping("/api/ds/v1/commercial")
public class CommercialController {
    private final CommercialService service;
    private final RoomWorkspaceService rooms;
    public CommercialController(CommercialService service, RoomWorkspaceService rooms) {
        this.service = service;
        this.rooms = rooms;
    }

    @GetMapping("/rooms")
    public Map<String, Object> listRooms(Caller caller) {
        return service.listRooms(caller);
    }

    @GetMapping("/room-scope/{roomId}")
    public Map<String, Object> roomScope(Caller caller, @PathVariable String roomId) {
        service.authorizeRoomScope(caller, roomId);
        return rooms.staffScope(roomId);
    }

    @PutMapping("/room-scope/{roomId}/assisted")
    public Map<String, Object> assistedUpdate(Caller caller, @PathVariable String roomId,
            @RequestBody Map<String, Object> body) {
        service.authorizeAssisted(caller, roomId);
        return rooms.assistedUpdate(caller, roomId, body);
    }

    @GetMapping("/price-books")
    public Map<String, Object> listPriceBooks(Caller caller) {
        return service.listPriceBooks(caller);
    }

    @PutMapping("/price-books/{bookId}")
    public ResponseEntity<Map<String, Object>> updatePriceBook(Caller caller, @PathVariable String bookId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestBody Map<String, Object> body) {
        return withEtag(service.updatePriceBook(caller, bookId, ifMatch, body));
    }

    @PostMapping("/price-books/{bookId}/actions/approve-limits")
    public ResponseEntity<Map<String, Object>> approvePriceBookLimits(Caller caller, @PathVariable String bookId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestBody(required = false) Map<String, Object> body) {
        return withEtag(service.approvePriceBookLimits(caller, bookId, ifMatch, body == null ? Map.of() : body));
    }

    @GetMapping("/proposals")
    public Map<String, Object> list(Caller caller) { return service.list(caller); }

    @PostMapping("/proposals")
    public ResponseEntity<Map<String, Object>> create(Caller caller,
            @RequestHeader(value = "Idempotency-Key", required = false) String key,
            @RequestBody Map<String, Object> body) {
        Map<String, Object> result = service.create(caller, key, body);
        return ResponseEntity.status(201).eTag("\"1\"").body(result);
    }

    @PutMapping("/proposals/{proposalId}")
    public ResponseEntity<Map<String, Object>> update(Caller caller, @PathVariable String proposalId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestBody Map<String, Object> body) {
        Map<String, Object> result = service.update(caller, proposalId, ifMatch, body);
        return withEtag(result);
    }

    @PostMapping("/proposals/{proposalId}/discount-requests")
    public ResponseEntity<Map<String, Object>> requestDiscount(Caller caller, @PathVariable String proposalId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestHeader(value = "Idempotency-Key", required = false) String key,
            @RequestBody Map<String, Object> body) {
        Map<String, Object> result = service.requestDiscount(caller, proposalId, ifMatch, key, body);
        return ResponseEntity.status(201).eTag(String.valueOf(result.get("version"))).body(result);
    }

    @PostMapping("/proposals/{proposalId}/discount-requests/{requestId}/actions/{decision}")
    public ResponseEntity<Map<String, Object>> decide(Caller caller, @PathVariable String proposalId,
            @PathVariable String requestId, @PathVariable String decision,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestBody(required = false) Map<String, Object> body) {
        return withEtag(service.decideDiscount(caller, proposalId, requestId, decision, ifMatch, body == null ? Map.of() : body));
    }

    @PostMapping("/proposals/{proposalId}/redlines")
    public ResponseEntity<Map<String, Object>> redline(Caller caller, @PathVariable String proposalId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestBody Map<String, Object> body) {
        Map<String, Object> result = service.addRedline(caller, proposalId, ifMatch, body);
        return ResponseEntity.status(201).eTag(String.valueOf(result.get("version"))).body(result);
    }

    @PostMapping("/proposals/{proposalId}/redlines/{redlineId}/actions/{decision}")
    public ResponseEntity<Map<String, Object>> resolveRedline(Caller caller, @PathVariable String proposalId,
            @PathVariable String redlineId, @PathVariable String decision,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @RequestBody(required = false) Map<String, Object> body) {
        return withEtag(service.resolveRedline(caller, proposalId, redlineId, decision, ifMatch, body == null ? Map.of() : body));
    }

    private static ResponseEntity<Map<String, Object>> withEtag(Map<String, Object> result) {
        return ResponseEntity.ok().eTag(String.valueOf(result.get("version"))).body(result);
    }
}
