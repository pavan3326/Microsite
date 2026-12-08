package com.intellect.dealstudio.bid;

import java.util.List;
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

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

/**
 * Formal bids and the requirements workbench. State changes are POST .../actions/verb, as the shared UI contract
 * conventions set out. A line's version travels as ETag and is accepted as If-Match (or "version" in the body).
 */
@RestController
@RequestMapping(WebConfig.API + "/bids")
public class BidController {

    private final BidService bids;

    public BidController(BidService bids) {
        this.bids = bids;
    }

    @GetMapping
    public Map<String, Object> listBids(Caller c) {
        List<Map<String, Object>> items = bids.listBids(c);
        return Map.of("items", items, "total", items.size());
    }

    @GetMapping("/{bidRef}")
    public Map<String, Object> getBid(Caller c, @PathVariable String bidRef) {
        return bids.getBid(c, bidRef);
    }

    /** The deal team: people with the role they play on the bid. */
    @GetMapping("/{bidRef}/team")
    public Map<String, Object> team(Caller c, @PathVariable String bidRef) {
        List<Map<String, Object>> items = bids.team(c, bidRef);
        return Map.of("items", items, "total", items.size());
    }

    @GetMapping("/{bidRef}/scale")
    public Map<String, Object> getScale(Caller c, @PathVariable String bidRef) {
        return bids.getScale(c, bidRef);
    }

    @GetMapping("/{bidRef}/lines")
    public Map<String, Object> listLines(Caller c, @PathVariable String bidRef) {
        List<Map<String, Object>> items = bids.listLines(c, bidRef);
        return Map.of("items", items, "total", items.size());
    }

    @GetMapping("/{bidRef}/lines/{lineRef}")
    public ResponseEntity<Map<String, Object>> getLine(Caller c, @PathVariable String bidRef, @PathVariable String lineRef) {
        return withEtag(bids.getLine(c, bidRef, lineRef));
    }

    @PutMapping("/{bidRef}/lines/{lineRef}")
    public ResponseEntity<Map<String, Object>> updateLine(Caller c, @PathVariable String bidRef, @PathVariable String lineRef,
                                                          @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                          @RequestBody Map<String, Object> body) {
        return withEtag(bids.updateLine(c, bidRef, lineRef, version(ifMatch), body));
    }

    @PostMapping("/{bidRef}/lines/{lineRef}/actions/approve")
    public ResponseEntity<Map<String, Object>> approveLine(Caller c, @PathVariable String bidRef, @PathVariable String lineRef,
                                                           @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return withEtag(bids.approve(c, bidRef, lineRef, version(ifMatch)));
    }

    @PostMapping("/{bidRef}/lines/{lineRef}/actions/send-for-signoff")
    public ResponseEntity<Map<String, Object>> sendForSignoff(Caller c, @PathVariable String bidRef, @PathVariable String lineRef,
                                                              @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return withEtag(bids.sendForSignoff(c, bidRef, lineRef, version(ifMatch)));
    }

    public record ReturnBody(String note) {
    }

    @PostMapping("/{bidRef}/lines/{lineRef}/actions/return")
    public ResponseEntity<Map<String, Object>> returnLine(Caller c, @PathVariable String bidRef, @PathVariable String lineRef,
                                                          @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                          @RequestBody(required = false) ReturnBody body) {
        return withEtag(bids.returnLine(c, bidRef, lineRef, version(ifMatch), body == null ? null : body.note()));
    }

    private static Long version(String ifMatch) {
        if (ifMatch == null || ifMatch.isBlank()) {
            return null;
        }
        String v = ifMatch.strip();
        if (v.startsWith("W/")) {
            v = v.substring(2);
        }
        v = v.replace("\"", "");
        try {
            return Long.parseLong(v);
        } catch (NumberFormatException e) {
            throw new ApiException(ErrorCode.VAL_FMT, "If-Match must be the line's version, for example \"3\".", "version");
        }
    }

    private static ResponseEntity<Map<String, Object>> withEtag(Map<String, Object> line) {
        return ResponseEntity.ok().eTag(String.valueOf(line.get("version"))).body(line);
    }
}
