package com.intellect.dealstudio.bid;

import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

/**
 * Bulk approve and reopen, beside the single-line actions in BidController (which this class leaves untouched).
 * <pre>
 * POST /bids/{bidRef}/lines/actions/bulk-approve   {"lines": [{"ref": "R.01", "version": 1}, ...]}  -> per-line results
 * POST /bids/{bidRef}/lines/{lineRef}/actions/reopen  If-Match: "4"   {"note": "..."} (optional)    -> the line
 * </pre>
 */
@RestController
@RequestMapping(WebConfig.API + "/bids")
public class LineActionsController {

    private final LineActionsService actions;

    public LineActionsController(LineActionsService actions) {
        this.actions = actions;
    }

    public record BulkBody(List<LineActionsService.Item> lines) {
    }

    @PostMapping("/{bidRef}/lines/actions/bulk-approve")
    public Map<String, Object> bulkApprove(Caller c, @PathVariable String bidRef, @RequestBody(required = false) BulkBody body) {
        return actions.bulkApprove(c, bidRef, body == null ? null : body.lines());
    }

    public record ReopenBody(String note) {
    }

    @PostMapping("/{bidRef}/lines/{lineRef}/actions/reopen")
    public ResponseEntity<Map<String, Object>> reopen(Caller c, @PathVariable String bidRef, @PathVariable String lineRef,
                                                      @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                      @RequestBody(required = false) ReopenBody body) {
        Map<String, Object> line = actions.reopen(c, bidRef, lineRef, version(ifMatch), body == null ? null : body.note());
        return ResponseEntity.ok().eTag(String.valueOf(line.get("version"))).body(line);
    }

    /** If-Match as BidController reads it: "3", W/"3" or 3. */
    static Long version(String ifMatch) {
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
            throw new ApiException(ErrorCode.VAL_FMT, "If-Match must be the line's version, for example \"3\".", "version");
        }
    }
}
