package com.intellect.dealstudio.room;

import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;

/**
 * An expected refusal from the deal room, as an RFC 9457 problem. The room's codes (ROOM-*, and the house codes it
 * shares) live here rather than in the shared ErrorCode list, so the room can be split into its own deployable, as
 * deal-room.yaml plans, without taking anything with it. Each error carries its text and, where the screen needs them,
 * params (ROOM-REQUIRES names both features), exactly as the stand-in writes them.
 */
public class RoomRefusal extends RuntimeException {

    static final Map<String, HttpStatus> STATUS = Map.ofEntries(
            Map.entry("AUTH-REQUIRED", HttpStatus.UNAUTHORIZED),
            Map.entry("AUTH-INVALID", HttpStatus.UNAUTHORIZED),
            Map.entry("ACCESS-SCREEN", HttpStatus.FORBIDDEN),
            Map.entry("ROOM-READ-ONLY", HttpStatus.FORBIDDEN),
            Map.entry("ROOM-STEP-OWNER", HttpStatus.FORBIDDEN),
            Map.entry("ROOM-NDA-REQUIRED", HttpStatus.FORBIDDEN),
            Map.entry("ROOM-INVITE-EXPIRED", HttpStatus.FORBIDDEN),
            Map.entry("ROOM-INVITE-REVOKED", HttpStatus.FORBIDDEN),
            Map.entry("NOT-FOUND", HttpStatus.NOT_FOUND),
            Map.entry("AUTH-DEMO-OFF", HttpStatus.NOT_FOUND),
            Map.entry("ROOM-STEP-STATE", HttpStatus.CONFLICT),
            Map.entry("ROOM-NDA-STATE", HttpStatus.CONFLICT),
            Map.entry("ROOM-PROPOSAL-STATE", HttpStatus.CONFLICT),
            Map.entry("ROOM-GUEST-STATE", HttpStatus.CONFLICT),
            Map.entry("ROOM-GUEST-EXISTS", HttpStatus.CONFLICT),
            Map.entry("ROOM-QUESTION-STATE", HttpStatus.CONFLICT),
            Map.entry("VERSION-STALE", HttpStatus.PRECONDITION_FAILED),
            Map.entry("VAL-REQ", HttpStatus.UNPROCESSABLE_ENTITY),
            Map.entry("VAL-LEN", HttpStatus.UNPROCESSABLE_ENTITY),
            Map.entry("VAL-RANGE", HttpStatus.UNPROCESSABLE_ENTITY),
            Map.entry("VAL-FMT", HttpStatus.UNPROCESSABLE_ENTITY),
            Map.entry("VAL-UNKNOWN", HttpStatus.UNPROCESSABLE_ENTITY),
            Map.entry("ROOM-REQUIRES", HttpStatus.UNPROCESSABLE_ENTITY));

    static final String STALE = "A colleague changed this a moment ago. We have loaded the latest.";

    private final String code;
    private final String field;
    private final Map<String, String> params;

    public RoomRefusal(String code, String detail) {
        this(code, detail, null, null);
    }

    public RoomRefusal(String code, String detail, String field) {
        this(code, detail, field, null);
    }

    public RoomRefusal(String code, String detail, String field, Map<String, String> params) {
        super(detail);
        if (!STATUS.containsKey(code)) {
            throw new IllegalArgumentException("Unknown room refusal " + code);
        }
        this.code = code;
        this.field = field;
        this.params = params;
    }

    public String code() {
        return code;
    }

    public ResponseEntity<ProblemDetail> toResponse(String path) {
        HttpStatus status = STATUS.get(code);
        ProblemDetail p = ProblemDetail.forStatusAndDetail(status, getMessage());
        p.setType(URI.create("urn:dealstudio:problem:" + code.toLowerCase()));
        p.setTitle(status.getReasonPhrase());
        if (path != null) {
            p.setInstance(URI.create(path));
        }
        Map<String, Object> e = new LinkedHashMap<>();
        e.put("code", code);
        e.put("message", getMessage());
        if (field != null) {
            e.put("field", field);
        }
        if (params != null) {
            e.put("params", params);
        }
        p.setProperty("errors", List.of(e));
        return ResponseEntity.status(status).body(p);
    }
}
