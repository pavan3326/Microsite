package com.intellect.dealstudio.meeting;

import java.io.IOException;
import java.util.List;
import java.util.Map;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

/**
 * Internal meetings, minutes, decisions and actions. Staff routes only: nothing here is reachable from a deal room
 * or by a guest (decision D7). Versioned records travel as ETag and are accepted as If-Match.
 * A deal is addressed by its bid reference until the pursuit module exists.
 */
@RestController
@RequestMapping(WebConfig.API)
public class MeetingController {

    private final MeetingService meetings;

    public MeetingController(MeetingService meetings) {
        this.meetings = meetings;
    }

    @GetMapping("/bids/{bidRef}/meetings")
    public Map<String, Object> list(Caller c, @PathVariable String bidRef) {
        return items(meetings.listMeetings(c, bidRef));
    }

    @PostMapping(value = "/bids/{bidRef}/meetings", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> create(Caller c, @PathVariable String bidRef, @RequestBody Map<String, Object> body) {
        return withEtag(meetings.createMeeting(c, bidRef, body));
    }

    @GetMapping("/meetings/{meetingId}")
    public ResponseEntity<Map<String, Object>> get(Caller c, @PathVariable long meetingId) {
        return withEtag(meetings.getMeeting(c, meetingId));
    }

    /** Upload minutes: Word, PDF, text or a WebVTT call transcript, up to 10 MB, as the form field "document". */
    @PostMapping(value = "/meetings/{meetingId}/minutes", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> upload(Caller c, @PathVariable long meetingId,
                                                      @RequestPart("document") MultipartFile document) {
        byte[] bytes;
        try {
            bytes = document.getBytes();
        } catch (IOException e) {
            throw new ApiException(ErrorCode.VAL_FMT, "The file could not be read.", "document");
        }
        return withEtag(meetings.uploadMinutes(c, meetingId, document.getOriginalFilename(), document.getContentType(), bytes));
    }

    public record TypedMinutes(String text) {
    }

    /** Typed minutes: the same reader drafts them. */
    @PostMapping(value = "/meetings/{meetingId}/minutes", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> typed(Caller c, @PathVariable long meetingId, @RequestBody TypedMinutes body) {
        return withEtag(meetings.typeMinutes(c, meetingId, body == null ? null : body.text()));
    }

    @GetMapping("/meetings/{meetingId}/draft")
    public ResponseEntity<Map<String, Object>> draft(Caller c, @PathVariable long meetingId) {
        return withEtag(meetings.getDraft(c, meetingId));
    }

    @PutMapping("/meetings/{meetingId}/draft")
    public ResponseEntity<Map<String, Object>> editDraft(Caller c, @PathVariable long meetingId,
                                                         @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                         @RequestBody Map<String, Object> body) {
        return withEtag(meetings.editDraft(c, meetingId, version(ifMatch), body));
    }

    /** If-Match carries the draft's version: you confirm the draft you checked. */
    @PostMapping("/meetings/{meetingId}/minutes/actions/confirm")
    public ResponseEntity<Map<String, Object>> confirm(Caller c, @PathVariable long meetingId,
                                                       @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return withEtag(meetings.confirm(c, meetingId, version(ifMatch)));
    }

    @GetMapping("/actions/mine")
    public Map<String, Object> mine(Caller c) {
        return items(meetings.myActions(c));
    }

    @GetMapping("/bids/{bidRef}/actions")
    public Map<String, Object> bidActions(Caller c, @PathVariable String bidRef) {
        return items(meetings.bidActions(c, bidRef));
    }

    @PutMapping("/actions/{actionId}")
    public ResponseEntity<Map<String, Object>> updateAction(Caller c, @PathVariable long actionId,
                                                            @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                            @RequestBody Map<String, Object> body) {
        return withEtag(meetings.updateAction(c, actionId, version(ifMatch), body));
    }

    public record CloseBody(String note, String status) {
    }

    /** Close an action as Done (the default) or Dropped. The closing note is required. */
    @PostMapping("/actions/{actionId}/actions/close")
    public ResponseEntity<Map<String, Object>> close(Caller c, @PathVariable long actionId,
                                                     @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                     @RequestBody(required = false) CloseBody body) {
        Map<String, Object> change = new java.util.LinkedHashMap<>();
        change.put("status", body == null || body.status() == null ? "DONE" : body.status());
        change.put("closingNote", body == null ? null : body.note());
        return withEtag(meetings.updateAction(c, actionId, version(ifMatch), change));
    }

    @GetMapping("/bids/{bidRef}/decisions")
    public Map<String, Object> decisions(Caller c, @PathVariable String bidRef) {
        return items(meetings.decisions(c, bidRef));
    }

    private static Map<String, Object> items(List<Map<String, Object>> items) {
        return Map.of("items", items, "total", items.size());
    }

    private static Long version(String ifMatch) {
        if (ifMatch == null || ifMatch.isBlank()) {
            return null;
        }
        String v = ifMatch.strip();
        if (v.startsWith("W/")) {
            v = v.substring(2);
        }
        try {
            return Long.parseLong(v.replace("\"", ""));
        } catch (NumberFormatException e) {
            throw new ApiException(ErrorCode.VAL_FMT, "If-Match must be the version you read, for example \"3\".", "version");
        }
    }

    private static ResponseEntity<Map<String, Object>> withEtag(Map<String, Object> body) {
        return ResponseEntity.ok().eTag(String.valueOf(body.get("version"))).body(body);
    }
}
