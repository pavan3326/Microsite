package com.intellect.dealstudio.admin;

import static com.intellect.dealstudio.admin.AdminSupport.version;
import static com.intellect.dealstudio.admin.AdminSupport.withEtag;

import java.util.Map;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

/**
 * The admin area: people and access (DS-ADM-01), lists (DS-ADM-03), the product line registry (DS-ADM-11) and owner
 * groups (DS-ADM-02). Every record carries its version as an ETag; writes take it back as If-Match and creates take an
 * Idempotency-Key. Refusals are problem documents from the shared handler.
 */
@RestController
public class AdminController {

    private static final String API = WebConfig.API + "/admin";
    private static final String JSON = MediaType.APPLICATION_JSON_VALUE;

    private final AccessAdminService access;
    private final ListAdminService lists;
    private final ProductLineAdminService lines;
    private final AdminSupport support;

    public AdminController(AccessAdminService access, ListAdminService lists, ProductLineAdminService lines,
                           AdminSupport support) {
        this.access = access;
        this.lists = lists;
        this.lines = lines;
        this.support = support;
    }

    private static Map<String, Object> body(Map<String, Object> b) {
        return b == null ? Map.of() : b;
    }

    // ================================================================== people and access

    @GetMapping(API + "/people")
    public ResponseEntity<Map<String, Object>> people(Caller c) {
        return withEtag(access.people(c));
    }

    @PostMapping(value = API + "/people", consumes = JSON)
    public ResponseEntity<Map<String, Object>> addPerson(Caller c,
                                                         @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                         @RequestBody Map<String, Object> in) {
        return support.once(c, "addPerson", key, in, () -> access.addPerson(c, in));
    }

    @GetMapping(API + "/people/{login}")
    public ResponseEntity<Map<String, Object>> person(Caller c, @PathVariable String login) {
        return withEtag(access.person(c, login));
    }

    @PutMapping(value = API + "/people/{login}", consumes = JSON)
    public ResponseEntity<Map<String, Object>> updatePerson(Caller c, @PathVariable String login,
                                                            @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                            @RequestBody Map<String, Object> in) {
        return withEtag(access.updatePerson(c, login, version(ifMatch), in));
    }

    @GetMapping(API + "/access-options")
    public ResponseEntity<Map<String, Object>> options(Caller c) {
        return withEtag(access.options(c));
    }

    @PostMapping(value = API + "/people/{login}/grant-requests", consumes = JSON)
    public ResponseEntity<Map<String, Object>> requestRole(Caller c, @PathVariable String login,
                                                           @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                           @RequestBody Map<String, Object> in) {
        return support.once(c, "requestRole:" + login, key, in, () -> access.requestRole(c, login, in));
    }

    @GetMapping(API + "/grant-requests")
    public ResponseEntity<Map<String, Object>> requests(Caller c, @RequestParam(required = false) String status) {
        return withEtag(access.requests(c, status));
    }

    @PostMapping(API + "/grant-requests/{id}/actions/approve")
    public ResponseEntity<Map<String, Object>> approve(Caller c, @PathVariable long id,
                                                       @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                       @RequestBody(required = false) Map<String, Object> in) {
        return withEtag(access.approve(c, id, version(ifMatch), body(in)));
    }

    @PostMapping(API + "/grant-requests/{id}/actions/reject")
    public ResponseEntity<Map<String, Object>> reject(Caller c, @PathVariable long id,
                                                      @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                      @RequestBody(required = false) Map<String, Object> in) {
        return withEtag(access.reject(c, id, version(ifMatch), body(in)));
    }

    @PostMapping(API + "/grant-requests/{id}/actions/withdraw")
    public ResponseEntity<Map<String, Object>> withdraw(Caller c, @PathVariable long id,
                                                        @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return withEtag(access.withdraw(c, id, version(ifMatch)));
    }

    @PostMapping(API + "/grants/{id}/actions/revoke")
    public ResponseEntity<Map<String, Object>> revoke(Caller c, @PathVariable long id,
                                                      @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                      @RequestBody(required = false) Map<String, Object> in) {
        return withEtag(access.revoke(c, id, version(ifMatch), body(in)));
    }

    // ------------------------------------------------------------------ the quarterly access review

    @GetMapping(API + "/access-reviews/current")
    public ResponseEntity<Map<String, Object>> currentReview(Caller c) {
        return withEtag(access.currentReview(c));
    }

    @PostMapping(API + "/access-reviews")
    public ResponseEntity<Map<String, Object>> startReview(Caller c,
                                                           @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                           @RequestBody(required = false) Map<String, Object> in) {
        Map<String, Object> b = body(in);
        return support.once(c, "startReview", key, b, () -> access.startReview(c, b));
    }

    @PutMapping(value = API + "/access-reviews/{id}/items/{itemId}", consumes = JSON)
    public ResponseEntity<Map<String, Object>> decideItem(Caller c, @PathVariable long id, @PathVariable long itemId,
                                                          @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                          @RequestBody Map<String, Object> in) {
        return withEtag(access.decideItem(c, id, itemId, version(ifMatch), in));
    }

    @PostMapping(API + "/access-reviews/{id}/actions/submit")
    public ResponseEntity<Map<String, Object>> submitReview(Caller c, @PathVariable long id,
                                                            @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return withEtag(access.submitReview(c, id, version(ifMatch)));
    }

    @PostMapping(API + "/access-reviews/{id}/actions/confirm")
    public ResponseEntity<Map<String, Object>> confirmReview(Caller c, @PathVariable long id,
                                                             @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                             @RequestBody(required = false) Map<String, Object> in) {
        return withEtag(access.confirmReview(c, id, version(ifMatch), body(in)));
    }

    @PostMapping(API + "/access-reviews/{id}/actions/return")
    public ResponseEntity<Map<String, Object>> returnReview(Caller c, @PathVariable long id,
                                                            @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                            @RequestBody(required = false) Map<String, Object> in) {
        return withEtag(access.returnReview(c, id, version(ifMatch), body(in)));
    }

    // ================================================================== lists

    @GetMapping(API + "/lists")
    public ResponseEntity<Map<String, Object>> lists(Caller c) {
        return withEtag(lists.lists(c));
    }

    @GetMapping(API + "/lists/{code}")
    public ResponseEntity<Map<String, Object>> list(Caller c, @PathVariable String code) {
        return withEtag(lists.list(c, code));
    }

    @PostMapping(value = API + "/lists/{code}/values", consumes = JSON)
    public ResponseEntity<Map<String, Object>> addValue(Caller c, @PathVariable String code,
                                                        @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                        @RequestBody Map<String, Object> in) {
        return support.once(c, "addValue:" + code, key, in, () -> lists.addValue(c, code, in));
    }

    @PutMapping(value = API + "/lists/{code}/values/{id}", consumes = JSON)
    public ResponseEntity<Map<String, Object>> updateValue(Caller c, @PathVariable String code, @PathVariable long id,
                                                           @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                           @RequestBody Map<String, Object> in) {
        return withEtag(lists.updateValue(c, code, id, version(ifMatch), in));
    }

    @PostMapping(API + "/lists/{code}/values/{id}/actions/retire")
    public ResponseEntity<Map<String, Object>> retire(Caller c, @PathVariable String code, @PathVariable long id,
                                                      @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return withEtag(lists.retire(c, code, id, version(ifMatch), true));
    }

    @PostMapping(API + "/lists/{code}/values/{id}/actions/restore")
    public ResponseEntity<Map<String, Object>> restore(Caller c, @PathVariable String code, @PathVariable long id,
                                                       @RequestHeader(value = "If-Match", required = false) String ifMatch) {
        return withEtag(lists.retire(c, code, id, version(ifMatch), false));
    }

    // ================================================================== product lines and owner groups

    @GetMapping(API + "/product-lines")
    public ResponseEntity<Map<String, Object>> lines(Caller c) {
        return withEtag(lines.lines(c));
    }

    @PostMapping(value = API + "/product-lines", consumes = JSON)
    public ResponseEntity<Map<String, Object>> register(Caller c,
                                                        @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                        @RequestBody Map<String, Object> in) {
        return support.once(c, "registerLine", key, in, () -> lines.register(c, in));
    }

    @GetMapping(API + "/product-lines/{code}")
    public ResponseEntity<Map<String, Object>> line(Caller c, @PathVariable String code) {
        return withEtag(lines.line(c, code));
    }

    @PutMapping(value = API + "/product-lines/{code}", consumes = JSON)
    public ResponseEntity<Map<String, Object>> updateLine(Caller c, @PathVariable String code,
                                                          @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                          @RequestBody Map<String, Object> in) {
        return withEtag(lines.update(c, code, version(ifMatch), in));
    }

    @GetMapping(API + "/product-lines/{code}/owner-group")
    public ResponseEntity<Map<String, Object>> group(Caller c, @PathVariable String code) {
        return withEtag(lines.group(c, code));
    }

    @PutMapping(value = API + "/product-lines/{code}/owner-group", consumes = JSON)
    public ResponseEntity<Map<String, Object>> renameGroup(Caller c, @PathVariable String code,
                                                           @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                           @RequestBody Map<String, Object> in) {
        return withEtag(lines.renameGroup(c, code, version(ifMatch), in));
    }
}
