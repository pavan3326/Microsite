package com.intellect.dealstudio.submission;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

/**
 * DS-BID-11 submission check, read as the bank, final sign-off and export.
 * <pre>
 * GET  /bids/{bidRef}/submission                    the check: progress, checks, blockers by holder, decision, actions
 * GET  /bids/{bidRef}/submission/bank-view          our answers in the bank's codes and scores
 * POST /bids/{bidRef}/submission/actions/approve    {"note": "..."} optional; locks the response
 * POST /bids/{bidRef}/submission/actions/return     {"note": "..."} required
 * GET  /bids/{bidRef}/submission/export             the response in the bank's spreadsheet (after approval)
 * </pre>
 */
@RestController
@RequestMapping(WebConfig.API + "/bids/{bidRef}/submission")
public class SubmissionController {

    static final MediaType XLSX = MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    static final MediaType XLS = MediaType.parseMediaType("application/vnd.ms-excel");

    private final SubmissionService submission;

    public SubmissionController(SubmissionService submission) {
        this.submission = submission;
    }

    @GetMapping
    public Map<String, Object> check(Caller c, @PathVariable String bidRef) {
        return submission.summary(c, bidRef);
    }

    @GetMapping("/bank-view")
    public Map<String, Object> bankView(Caller c, @PathVariable String bidRef) {
        return submission.bankView(c, bidRef);
    }

    public record DecisionBody(String note) {
    }

    @PostMapping("/actions/approve")
    public Map<String, Object> approve(Caller c, @PathVariable String bidRef, @RequestBody(required = false) DecisionBody body) {
        return submission.decide(c, bidRef, "APPROVE", body == null ? null : body.note());
    }

    @PostMapping("/actions/return")
    public Map<String, Object> returnIt(Caller c, @PathVariable String bidRef, @RequestBody(required = false) DecisionBody body) {
        return submission.decide(c, bidRef, "RETURN", body == null ? null : body.note());
    }

    @GetMapping("/export")
    public ResponseEntity<byte[]> export(Caller c, @PathVariable String bidRef) {
        SubmissionService.Export e = submission.export(c, bidRef);
        return ResponseEntity.ok()
                .contentType(e.fileName().endsWith(".xls") ? XLS : XLSX)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        attachment(e.fileName()))
                .header("X-Response-Layout", e.bankLayout() ? "bank" : "plain")
                .header(HttpHeaders.ACCESS_CONTROL_EXPOSE_HEADERS, "Content-Disposition, X-Response-Layout")
                .body(e.bytes());
    }

    /**
     * RFC 6266: a plain ASCII name for older clients, and the exact name as UTF-8 in filename*. Written by hand because
     * the framework's builder turns a name with spaces into an encoded word that browsers do not decode.
     */
    static String attachment(String name) {
        StringBuilder ascii = new StringBuilder();
        name.chars().forEach(ch -> ascii.append(ch < 0x20 || ch > 0x7E || ch == '"' || ch == 92 ? '_' : (char) ch));
        String utf8 = java.net.URLEncoder.encode(name, StandardCharsets.UTF_8).replace("+", "%20");
        return "attachment; filename=\"" + ascii + "\"; filename*=UTF-8''" + utf8;
    }
}
