package com.intellect.dealstudio.room;

import java.util.Map;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

import jakarta.servlet.http.HttpServletRequest;

/**
 * The seller's side of a deal room in the studio (contracts/deal-room.yaml, /deal-rooms): buying-team access (DS-SEL-01),
 * answering questions, our plan steps and publishing. Staff sign in as everywhere else in the studio. Versions travel as
 * ETag and come back as If-Match; an invite takes an Idempotency-Key.
 */
@RestController
public class RoomSellerController {

    private static final String BASE = WebConfig.API + "/deal-rooms";
    private static final String ROOM = BASE + "/{roomId}";

    private final RoomSellerService seller;

    public RoomSellerController(RoomSellerService seller) {
        this.seller = seller;
    }

    @ExceptionHandler(RoomRefusal.class)
    public ResponseEntity<ProblemDetail> refused(RoomRefusal e, HttpServletRequest req) {
        return e.toResponse(req.getRequestURI());
    }

    @GetMapping(BASE)
    public Map<String, Object> rooms(Caller c) {
        return seller.listRooms(c);
    }

    @GetMapping(ROOM + "/guests")
    public Map<String, Object> guests(Caller c, @PathVariable String roomId) {
        return seller.listGuests(c, roomId);
    }

    @PostMapping(ROOM + "/guests/actions/preview")
    public Map<String, Object> preview(Caller c, @PathVariable String roomId, @RequestBody(required = false) Map<String, Object> body) {
        return seller.preview(c, roomId, body);
    }

    @PostMapping(ROOM + "/guests")
    public ResponseEntity<Map<String, Object>> invite(Caller c, @PathVariable String roomId,
                                                      @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                      @RequestBody(required = false) Map<String, Object> body) {
        return issued(HttpStatus.CREATED, seller.invite(c, roomId, key, body));
    }

    @PostMapping(ROOM + "/guests/{guestId}/actions/extend")
    public ResponseEntity<Map<String, Object>> extend(Caller c, @PathVariable String roomId, @PathVariable long guestId,
                                                      @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                      @RequestBody(required = false) Map<String, Object> body) {
        return withEtag(seller.extend(c, roomId, guestId, ifMatch, body));
    }

    @PostMapping(ROOM + "/guests/{guestId}/actions/expire")
    public ResponseEntity<Map<String, Object>> expire(Caller c, @PathVariable String roomId, @PathVariable long guestId,
                                                      @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return withEtag(seller.expire(c, roomId, guestId, ifMatch));
    }

    @PostMapping(ROOM + "/guests/{guestId}/actions/reissue")
    public ResponseEntity<Map<String, Object>> reissue(Caller c, @PathVariable String roomId, @PathVariable long guestId,
                                                       @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                       @RequestBody(required = false) Map<String, Object> body) {
        return issued(HttpStatus.OK, seller.reissue(c, roomId, guestId, ifMatch, body));
    }

    @PostMapping(ROOM + "/guests/{guestId}/actions/remove")
    public ResponseEntity<Map<String, Object>> remove(Caller c, @PathVariable String roomId, @PathVariable long guestId,
                                                      @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return withEtag(seller.remove(c, roomId, guestId, ifMatch));
    }

    @GetMapping(ROOM + "/questions")
    public Map<String, Object> questions(Caller c, @PathVariable String roomId) {
        return seller.listQuestions(c, roomId);
    }

    @PostMapping(ROOM + "/questions/{questionId}/actions/answer")
    public ResponseEntity<Map<String, Object>> answer(Caller c, @PathVariable String roomId, @PathVariable long questionId,
                                                      @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                      @RequestBody(required = false) Map<String, Object> body) {
        return withEtag(seller.answer(c, roomId, questionId, ifMatch, body));
    }

    @GetMapping(ROOM + "/plan")
    public Map<String, Object> plan(Caller c, @PathVariable String roomId) {
        return seller.plan(c, roomId);
    }

    @PostMapping(ROOM + "/plan/steps/{stepId}/actions/complete")
    public Map<String, Object> complete(Caller c, @PathVariable String roomId, @PathVariable String stepId,
                                        @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return seller.tick(c, roomId, stepId, true, ifMatch);
    }

    @PostMapping(ROOM + "/plan/steps/{stepId}/actions/reopen")
    public Map<String, Object> reopen(Caller c, @PathVariable String roomId, @PathVariable String stepId,
                                      @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return seller.tick(c, roomId, stepId, false, ifMatch);
    }

    @PostMapping(ROOM + "/actions/publish")
    public Map<String, Object> publish(Caller c, @PathVariable String roomId) {
        return seller.publish(c, roomId);
    }

    private static ResponseEntity<Map<String, Object>> withEtag(Map<String, Object> body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).eTag(String.valueOf(body.get("version"))).body(body);
    }

    @SuppressWarnings("unchecked")
    private static ResponseEntity<Map<String, Object>> issued(HttpStatus status, Map<String, Object> body) {
        Object v = ((Map<String, Object>) body.get("guest")).get("version");
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).eTag(String.valueOf(v)).body(body);
    }
}
