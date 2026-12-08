package com.intellect.dealstudio.bidsetup;

import java.io.IOException;
import java.net.URI;
import java.util.Map;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

/**
 * Bid set-up (DS-BID-01), RFP import (DS-BID-02) and the bid's scale mapping (DS-BID-03). Versions travel as ETag and
 * are taken back as If-Match: the bid's for set-up, the import's for each import step, the scale's for the mapping.
 */
@RestController
public class BidSetupController {

    private static final String API = WebConfig.API;

    private final BidSetupService setup;
    private final RfpImportService imports;

    public BidSetupController(BidSetupService setup, RfpImportService imports) {
        this.setup = setup;
        this.imports = imports;
    }

    // ------------------------------------------------------------------ set-up

    @GetMapping(API + "/bid-setup/options")
    public Map<String, Object> options(Caller c) {
        return setup.options(c);
    }

    @GetMapping(API + "/bid-setup/opportunities/{oppRef}/people")
    public Map<String, Object> people(Caller c, @PathVariable String oppRef) {
        return setup.people(c, oppRef);
    }

    @PostMapping(value = API + "/bids", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> createBid(Caller c, @RequestBody Map<String, Object> body) {
        Map<String, Object> bid = setup.create(c, body);
        return ResponseEntity.created(URI.create(API + "/bids/" + bid.get("ref") + "/setup"))
                .cacheControl(CacheControl.noStore()).varyBy("Authorization").eTag(String.valueOf(bid.get("version"))).body(bid);
    }

    @GetMapping(API + "/bids/{bidRef}/setup")
    public ResponseEntity<Map<String, Object>> getSetup(Caller c, @PathVariable String bidRef) {
        return withEtag(setup.setup(c, bidRef));
    }

    @PutMapping(value = API + "/bids/{bidRef}/setup", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> updateSetup(Caller c, @PathVariable String bidRef,
                                                           @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                           @RequestBody Map<String, Object> body) {
        return withEtag(setup.updateSetup(c, bidRef, version(ifMatch), body));
    }

    // ------------------------------------------------------------------ scale mapping

    @GetMapping(API + "/bids/{bidRef}/scale-mapping")
    public ResponseEntity<Map<String, Object>> getScaleMapping(Caller c, @PathVariable String bidRef) {
        return withEtag(setup.scaleMapping(c, bidRef));
    }

    @PutMapping(value = API + "/bids/{bidRef}/scale-mapping", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> updateScaleMapping(Caller c, @PathVariable String bidRef,
                                                                  @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                                  @RequestBody Map<String, Object> body) {
        return withEtag(setup.updateScaleMapping(c, bidRef, version(ifMatch), body));
    }

    // ------------------------------------------------------------------ RFP import

    /** Upload the bank's spreadsheet (xlsx, xls or csv, up to 10 MB) as the form field "file". */
    @PostMapping(value = API + "/bids/{bidRef}/imports", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> uploadRfp(Caller c, @PathVariable String bidRef,
                                                         @RequestPart(value = "file", required = false) MultipartFile file)
            throws IOException {
        Map<String, Object> imp = imports.upload(c, bidRef, file == null ? null : file.getOriginalFilename(),
                file == null ? null : file.getBytes());
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore()).varyBy("Authorization").eTag(String.valueOf(imp.get("version"))).body(imp);
    }

    @GetMapping(API + "/bids/{bidRef}/imports/current")
    public ResponseEntity<Map<String, Object>> currentImport(Caller c, @PathVariable String bidRef) {
        return withEtag(imports.current(c, bidRef));
    }

    @PutMapping(value = API + "/bids/{bidRef}/imports/{importId}/mapping", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> mapColumns(Caller c, @PathVariable String bidRef, @PathVariable long importId,
                                                          @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                          @RequestBody Map<String, Object> body) {
        return withEtag(imports.map(c, bidRef, importId, version(ifMatch), body));
    }

    @PutMapping(value = API + "/bids/{bidRef}/imports/{importId}/counts", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> setCounts(Caller c, @PathVariable String bidRef, @PathVariable long importId,
                                                         @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                         @RequestBody Map<String, Object> body) {
        return withEtag(imports.counts(c, bidRef, importId, version(ifMatch), body));
    }

    @PostMapping(value = API + "/bids/{bidRef}/imports/{importId}/rows/actions/merge", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> mergeRows(Caller c, @PathVariable String bidRef, @PathVariable long importId,
                                                         @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                         @RequestBody Map<String, Object> body) {
        return withEtag(imports.merge(c, bidRef, importId, version(ifMatch), body));
    }

    @PostMapping(value = API + "/bids/{bidRef}/imports/{importId}/rows/{rowId}/actions/split", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> splitRow(Caller c, @PathVariable String bidRef, @PathVariable long importId,
                                                        @PathVariable long rowId,
                                                        @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                        @RequestBody Map<String, Object> body) {
        return withEtag(imports.split(c, bidRef, importId, rowId, version(ifMatch), body));
    }

    @PostMapping(API + "/bids/{bidRef}/imports/{importId}/actions/commit")
    public ResponseEntity<Map<String, Object>> commitImport(Caller c, @PathVariable String bidRef, @PathVariable long importId,
                                                            @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                            @RequestBody(required = false) Map<String, Object> body) {
        return withEtag(imports.commit(c, bidRef, importId, version(ifMatch), body == null ? Map.of() : body));
    }

    // ------------------------------------------------------------------ helpers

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
            throw new ApiException(ErrorCode.VAL_FMT, "If-Match must be the record's version, for example \"3\".", "version");
        }
    }

    /**
     * The ETag is the record's version, for If-Match. It is the same for every caller, but the body is not: each
     * person sees only the fields their role may see or change. Without no-store a browser revalidates with
     * If-None-Match, Spring answers 304, and the next person signed in on that browser is shown the last person's
     * fields (found in verification: the commercial reviewer saw the bid manager's read-only scale mapping). no-store
     * keeps browsers from holding a copy; Vary: Authorization keeps any shared cache from serving it to someone else.
     */
    private static ResponseEntity<Map<String, Object>> withEtag(Map<String, Object> body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).varyBy("Authorization").eTag(String.valueOf(body.get("version"))).body(body);
    }
}
