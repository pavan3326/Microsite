package com.intellect.dealstudio.room;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.config.WebConfig;

@RestController
@RequestMapping(WebConfig.API + "/rooms")
public class RoomController {
    private final RoomService service;
    private final RoomSessionService sessions;

    public RoomController(RoomService service, RoomSessionService sessions) {
        this.service = service;
        this.sessions = sessions;
    }

    @ExceptionHandler(RoomFault.class)
    public ResponseEntity<ProblemDetail> roomFault(RoomFault e) {
        HttpStatus status = switch (e.code()) {
            case "AUTH-REQUIRED" -> HttpStatus.UNAUTHORIZED;
            case "ACCESS-SCREEN", "ROOM-READ-ONLY", "ROOM-STEP-OWNER", "ROOM-NDA-REQUIRED" -> HttpStatus.FORBIDDEN;
            case "NOT-FOUND" -> HttpStatus.NOT_FOUND;
            case "ROOM-STEP-STATE", "ROOM-NDA-STATE", "ROOM-PROPOSAL-STATE" -> HttpStatus.CONFLICT;
            case "VERSION-STALE" -> HttpStatus.PRECONDITION_FAILED;
            default -> HttpStatus.UNPROCESSABLE_ENTITY;
        };
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, e.getMessage());
        problem.setType(java.net.URI.create("https://dealstudio.example/problems/" + e.code().toLowerCase()));
        problem.setTitle(status.getReasonPhrase());
        Map<String, Object> error = new java.util.LinkedHashMap<>();
        error.put("code", e.code());
        error.put("message", e.getMessage());
        if (e.field() != null) error.put("field", e.field());
        if (!e.params().isEmpty()) error.put("params", e.params());
        problem.setProperty("errors", java.util.List.of(error));
        return ResponseEntity.status(status).body(problem);
    }

    /** Exchange the persisted invitation secret for a random, revocable, opaque guest bearer. */
    @PostMapping("/session")
    public Map<String, Object> exchange(@RequestBody Map<String, Object> body) {
        return sessions.exchange(text(body.get("roomId")), text(body.get("inviteToken")));
    }

    /** Guest session view used by the room app shell. Still checked against live pursuit state. */
    @GetMapping("/session")
    public Map<String, Object> session(@RequestHeader(value = "Authorization", required = false) String authorization) {
        return sessions.session(authorization);
    }

    @GetMapping("/{roomId}")
    public Map<String, Object> getRoom(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return service.getRoom(roomId, authorization);
    }

    @GetMapping("/{roomId}/requirements")
    public Map<String, Object> requirements(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam(required = false) String area, @RequestParam(required = false) String code,
            @RequestParam(required = false, name = "q") String query) {
        return service.listRequirements(roomId, authorization, area, code, query);
    }

    @GetMapping("/{roomId}/journeys")
    public Map<String, Object> journeys(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return service.listJourneys(roomId, authorization);
    }

    @GetMapping("/{roomId}/features")
    public ResponseEntity<Map<String, Object>> features(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Map<String, Object> body = service.getFeatures(roomId, authorization);
        return ResponseEntity.ok().eTag(text(map(body.get("selection")).get("version"))).body(body);
    }

    @PutMapping("/{roomId}/features/selection")
    public ResponseEntity<Map<String, Object>> updateSelection(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "If-Match", required = false) String match,
            @RequestBody Map<String, Object> body) {
        Map<String, Object> result = service.updateSelection(roomId, authorization, match, body);
        return ResponseEntity.ok().eTag(text(map(result.get("selection")).get("version"))).body(result);
    }

    @GetMapping("/{roomId}/questions")
    public Map<String, Object> questions(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return service.listQuestions(roomId, authorization);
    }

    @PostMapping("/{roomId}/questions")
    public ResponseEntity<Map<String, Object>> askQuestion(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "Idempotency-Key", required = false) String key,
            @RequestBody Map<String, Object> body) {
        Map<String, Object> question = service.askQuestion(roomId, authorization, key, body);
        return ResponseEntity.created(java.net.URI.create(WebConfig.API + "/rooms/" + roomId + "/questions/" + question.get("id")))
                .body(question);
    }

    @GetMapping("/{roomId}/plan")
    public Map<String, Object> plan(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return service.getPlan(roomId, authorization);
    }

    @PostMapping("/{roomId}/plan/steps/{stepId}/actions/complete")
    public Map<String, Object> completeStep(@PathVariable String roomId, @PathVariable String stepId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "If-Match", required = false) String match) {
        return service.tickStep(roomId, stepId, authorization, match, true);
    }

    @PostMapping("/{roomId}/plan/steps/{stepId}/actions/reopen")
    public Map<String, Object> reopenStep(@PathVariable String roomId, @PathVariable String stepId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "If-Match", required = false) String match) {
        return service.tickStep(roomId, stepId, authorization, match, false);
    }

    @GetMapping("/{roomId}/capabilities")
    public Map<String, Object> capabilities(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return service.getCapabilities(roomId, authorization);
    }

    @GetMapping("/{roomId}/brand")
    public ResponseEntity<Map<String, Object>> brand(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Map<String, Object> body = service.getBrand(roomId, authorization);
        return ResponseEntity.ok().eTag(text(body.get("version"))).body(body);
    }

    @PutMapping("/{roomId}/brand")
    public ResponseEntity<Map<String, Object>> updateBrand(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "If-Match", required = false) String match, @RequestBody Map<String, Object> body) {
        Map<String, Object> result = service.updateBrand(roomId, authorization, match, body);
        return ResponseEntity.ok().eTag(text(result.get("version"))).body(result);
    }

    @GetMapping("/{roomId}/infrastructure")
    public ResponseEntity<Map<String, Object>> infrastructure(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Map<String, Object> body = service.getInfrastructure(roomId, authorization);
        return ResponseEntity.ok().eTag(text(body.get("version"))).body(body);
    }

    @PutMapping("/{roomId}/infrastructure")
    public ResponseEntity<Map<String, Object>> updateInfrastructure(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "If-Match", required = false) String match, @RequestBody Map<String, Object> body) {
        Map<String, Object> result = service.updateInfrastructure(roomId, authorization, match, body);
        return ResponseEntity.ok().eTag(text(result.get("version"))).body(result);
    }

    @GetMapping("/{roomId}/documents")
    public Map<String, Object> documents(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return service.getDocuments(roomId, authorization);
    }

    @PostMapping("/{roomId}/documents/nda/actions/accept")
    public Map<String, Object> acceptNda(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "If-Match", required = false) String match, @RequestBody Map<String, Object> body) {
        return service.acceptNda(roomId, authorization, match, body);
    }

    @PostMapping("/{roomId}/documents/{docId}/actions/download")
    public Map<String, Object> downloadDocument(@PathVariable String roomId, @PathVariable String docId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return service.downloadDocument(roomId, docId, authorization);
    }

    @GetMapping("/{roomId}/proposal")
    public ResponseEntity<Map<String, Object>> proposal(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Map<String, Object> body = service.getProposal(roomId, authorization);
        return ResponseEntity.ok().eTag(text(body.get("version"))).body(body);
    }

    @PostMapping("/{roomId}/proposal/actions/request-change")
    public Map<String, Object> requestChange(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "If-Match", required = false) String match, @RequestBody Map<String, Object> body) {
        return service.requestProposalChange(roomId, authorization, match, body);
    }

    @PostMapping("/{roomId}/proposal/actions/accept")
    public Map<String, Object> acceptProposal(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "If-Match", required = false) String match,
            @RequestBody(required = false) Map<String, Object> body) {
        return service.acceptProposal(roomId, authorization, match, body == null ? Map.of() : body);
    }

    @GetMapping("/{roomId}/sandbox")
    public Map<String, Object> sandbox(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return service.getSandbox(roomId, authorization);
    }

    @PostMapping("/{roomId}/sandbox/actions/launch")
    public Map<String, Object> launchSandbox(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody Map<String, Object> body) {
        return service.launchSandbox(roomId, authorization, body);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object value) {
        return value instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    private static String text(Object value) { return value == null ? "" : value.toString(); }
}
