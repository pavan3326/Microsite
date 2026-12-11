package com.intellect.dealstudio.room;

import java.net.URI;
import java.util.Map;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.config.WebConfig;

import jakarta.servlet.http.HttpServletRequest;

/**
 * The deal room for its buying team (contracts/deal-room.yaml, guest side) and the guest sign-in. Guests carry a token
 * the room issued; the staff sign-in does not reach these paths. Refusals are answered here, before the house problem
 * handler, as RFC 9457 problems with the room's own codes.
 */
@RestController
public class RoomController {

    private static final String API = WebConfig.API;
    private static final String ROOM = API + "/rooms/{roomId}";
    private static final String AUTH = HttpHeaders.AUTHORIZATION;

    private final RoomService rooms;
    private final DealRoomConciergeService concierge;

    public RoomController(RoomService rooms, DealRoomConciergeService concierge) {
        this.rooms = rooms;
        this.concierge = concierge;
    }

    @ExceptionHandler(RoomRefusal.class)
    public ResponseEntity<ProblemDetail> refused(RoomRefusal e, HttpServletRequest req) {
        return e.toResponse(req.getRequestURI());
    }

    @GetMapping(ROOM)
    public Map<String, Object> room(@RequestHeader(value = AUTH, required = false) String auth, @PathVariable String roomId) {
        return rooms.room(auth, roomId);
    }

    @GetMapping(ROOM + "/requirements")
    public Map<String, Object> requirements(@RequestHeader(value = AUTH, required = false) String auth, @PathVariable String roomId,
                                            @RequestParam(required = false) String area, @RequestParam(required = false) String code,
                                            @RequestParam(required = false) String q) {
        return rooms.requirements(auth, roomId, area, code, q);
    }

    @GetMapping(ROOM + "/journeys")
    public Map<String, Object> journeys(@RequestHeader(value = AUTH, required = false) String auth, @PathVariable String roomId) {
        return rooms.journeys(auth, roomId);
    }

    @GetMapping(ROOM + "/features")
    public ResponseEntity<Map<String, Object>> features(@RequestHeader(value = AUTH, required = false) String auth,
                                                        @PathVariable String roomId) {
        return boardWithEtag(rooms.features(auth, roomId));
    }

    @PutMapping(ROOM + "/features/selection")
    public ResponseEntity<Map<String, Object>> select(@RequestHeader(value = AUTH, required = false) String auth,
                                                      @PathVariable String roomId,
                                                      @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                      @RequestBody(required = false) Map<String, Object> body) {
        return boardWithEtag(rooms.select(auth, roomId, ifMatch, body));
    }

    @SuppressWarnings("unchecked")
    private static ResponseEntity<Map<String, Object>> boardWithEtag(Map<String, Object> board) {
        Object v = ((Map<String, Object>) board.get("selection")).get("version");
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).eTag(String.valueOf(v)).body(board);
    }

    @GetMapping(ROOM + "/questions")
    public Map<String, Object> questions(@RequestHeader(value = AUTH, required = false) String auth, @PathVariable String roomId) {
        return rooms.questions(auth, roomId);
    }

    @PostMapping(ROOM + "/questions")
    public ResponseEntity<Map<String, Object>> ask(@RequestHeader(value = AUTH, required = false) String auth,
                                                   @PathVariable String roomId,
                                                   @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                   @RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> q = rooms.ask(auth, roomId, key, body);
        return ResponseEntity.created(URI.create(API + "/rooms/" + roomId + "/questions/" + q.get("id")))
                .cacheControl(CacheControl.noStore()).body(q);
    }

    @GetMapping(ROOM + "/plan")
    public Map<String, Object> plan(@RequestHeader(value = AUTH, required = false) String auth, @PathVariable String roomId) {
        return rooms.plan(auth, roomId);
    }

    @PostMapping(ROOM + "/plan/steps/{stepId}/actions/complete")
    public Map<String, Object> complete(@RequestHeader(value = AUTH, required = false) String auth, @PathVariable String roomId,
                                        @PathVariable String stepId,
                                        @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return rooms.tick(auth, roomId, stepId, true, ifMatch);
    }

    @PostMapping(ROOM + "/plan/steps/{stepId}/actions/reopen")
    public Map<String, Object> reopen(@RequestHeader(value = AUTH, required = false) String auth, @PathVariable String roomId,
                                      @PathVariable String stepId,
                                      @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return rooms.tick(auth, roomId, stepId, false, ifMatch);
    }

    // ------------------------------------------------------------------ guest sign-in

    @PostMapping(ROOM + "/concierge/ask")
    public Map<String, Object> conciergeAsk(
            @RequestHeader(value = AUTH, required = false) String auth,
            @PathVariable String roomId,
            @RequestBody Map<String, Object> body) {
        return concierge.ask(auth, roomId, body);
    }

    @PostMapping(ROOM + "/concierge/escalate")
    public Map<String, Object> conciergeEscalate(
            @RequestHeader(value = AUTH, required = false) String auth,
            @PathVariable String roomId,
            @RequestBody Map<String, Object> body) {
        return concierge.escalate(auth, roomId, body);
    }

    @PostMapping(API + "/guest-session/actions/accept-invite")
    public Map<String, Object> acceptInvite(@RequestBody(required = false) Map<String, Object> body) {
        return rooms.acceptInvite(body);
    }

    @PostMapping(API + "/guest-session/actions/demo-sign-in")
    public Map<String, Object> demoSignIn(@RequestBody(required = false) Map<String, Object> body) {
        return rooms.demoSignIn(body);
    }

    @GetMapping(API + "/guest-session")
    public Map<String, Object> session(@RequestHeader(value = AUTH, required = false) String auth) {
        return rooms.session(auth);
    }

    @PostMapping(API + "/guest-session/actions/sign-out")
    public ResponseEntity<Void> signOut(@RequestHeader(value = AUTH, required = false) String auth) {
        rooms.signOut(auth);
        return ResponseEntity.noContent().build();
    }
}
