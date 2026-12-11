package com.intellect.dealstudio.library;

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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

/**
 * The knowledge library (slice 2): answers and security answers (DS-KNW-06), promotion of bid answers (DS-KNW-13)
 * and proof (DS-KNW-07). Versions travel as ETag and come back as If-Match; creates take an Idempotency-Key.
 * Every answer is no-store and varies by Authorization, as each person sees only their own fields.
 */
@RestController
public class LibraryController {

    private static final String API = WebConfig.API + "/library";

    private final AnswerService answers;
    private final PromotionService promotions;
    private final ProofService proof;

    public LibraryController(AnswerService answers, PromotionService promotions, ProofService proof) {
        this.answers = answers;
        this.promotions = promotions;
        this.proof = proof;
    }

    // ------------------------------------------------------------------ answers

    @GetMapping(API + "/answers")
    public ResponseEntity<Map<String, Object>> listAnswers(Caller c, @RequestParam(required = false) String q,
                                                           @RequestParam(required = false) String status,
                                                           @RequestParam(required = false) String kind) {
        return plain(answers.list(c, q, status, kind));
    }

    @GetMapping(API + "/answers/search")
    public ResponseEntity<Map<String, Object>> findAnswers(Caller c, @RequestParam(required = false) String q,
                                                           @RequestParam(required = false) String bidRef,
                                                           @RequestParam(required = false) String lineRef,
                                                           @RequestParam(required = false) String kind,
                                                           @RequestParam(required = false) Integer limit) {
        return plain(answers.find(c, q, bidRef, lineRef, kind, limit));
    }

    @PostMapping(value = API + "/answers", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> createAnswer(Caller c,
                                                            @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                            @RequestBody(required = false) Map<String, Object> body) {
        return created(answers.create(c, key, body), "answer", "/answers/");
    }

    @GetMapping(API + "/answers/{ref}")
    public ResponseEntity<Map<String, Object>> getAnswer(Caller c, @PathVariable String ref) {
        return withEtag(answers.get(c, ref));
    }

    @PutMapping(value = API + "/answers/{ref}", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> updateAnswer(Caller c, @PathVariable String ref,
                                                            @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                            @RequestBody(required = false) Map<String, Object> body) {
        return withEtag(answers.update(c, ref, version(ifMatch), body));
    }

    /** The workbench takes an approved, current answer into a line. */
    @PostMapping(API + "/answers/{ref}/actions/use")
    public ResponseEntity<Map<String, Object>> useAnswer(Caller c, @PathVariable String ref,
                                                         @RequestBody(required = false) Map<String, Object> body) {
        return plain(answers.use(c, ref, body));
    }

    /** submit, approve, return, review and retire. */
    @PostMapping(API + "/answers/{ref}/actions/{action}")
    public ResponseEntity<Map<String, Object>> answerAction(Caller c, @PathVariable String ref, @PathVariable String action,
                                                            @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                            @RequestBody(required = false) Map<String, Object> body) {
        return withEtag(answers.act(c, ref, action, version(ifMatch), body));
    }

    // ------------------------------------------------------------------ promotions

    @GetMapping(API + "/promotions/candidates")
    public ResponseEntity<Map<String, Object>> promotionCandidates(Caller c, @RequestParam(required = false) String bidRef) {
        return plain(promotions.candidates(c, bidRef));
    }

    @GetMapping(API + "/promotions")
    public ResponseEntity<Map<String, Object>> listPromotions(Caller c) {
        return plain(promotions.promoted(c));
    }

    @PostMapping(value = API + "/promotions", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> promote(Caller c,
                                                       @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                       @RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> r = promotions.promote(c, key, body);
        @SuppressWarnings("unchecked")
        Map<String, Object> answer = (Map<String, Object>) r.get("answer");
        var b = ResponseEntity.status(HttpStatus.CREATED).location(URI.create(API + "/answers/" + answer.get("ref")))
                .cacheControl(CacheControl.noStore()).varyBy("Authorization");
        if (Boolean.TRUE.equals(r.get("replayed"))) {
            b = b.header("Idempotent-Replayed", "true");
        }
        r.remove("replayed");
        return b.body(r);
    }

    // ------------------------------------------------------------------ proof

    @GetMapping(API + "/proof")
    public ResponseEntity<Map<String, Object>> listProof(Caller c, @RequestParam(required = false) String q,
                                                         @RequestParam(required = false) String state,
                                                         @RequestParam(required = false) String kind) {
        return plain(proof.list(c, q, state, kind));
    }

    @PostMapping(value = API + "/proof", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> createProof(Caller c,
                                                           @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                           @RequestBody(required = false) Map<String, Object> body) {
        return created(proof.create(c, key, body), "proof", "/proof/");
    }

    @GetMapping(API + "/proof/{ref}")
    public ResponseEntity<Map<String, Object>> getProof(Caller c, @PathVariable String ref) {
        return withEtag(proof.get(c, ref));
    }

    @PutMapping(value = API + "/proof/{ref}", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> updateProof(Caller c, @PathVariable String ref,
                                                           @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                           @RequestBody(required = false) Map<String, Object> body) {
        return withEtag(proof.update(c, ref, version(ifMatch), body));
    }

    @PostMapping(API + "/proof/{ref}/actions/pick")
    public ResponseEntity<Map<String, Object>> pickProof(Caller c, @PathVariable String ref,
                                                         @RequestBody(required = false) Map<String, Object> body) {
        return withEtag(proof.pick(c, ref, body));
    }

    /** send-to-legal, confirm, decline and retire. */
    @PostMapping(API + "/proof/{ref}/actions/{action}")
    public ResponseEntity<Map<String, Object>> proofAction(Caller c, @PathVariable String ref, @PathVariable String action,
                                                           @RequestHeader(value = "If-Match", required = false) String ifMatch,
                                                           @RequestBody(required = false) Map<String, Object> body) {
        return withEtag(proof.act(c, ref, action, version(ifMatch), body));
    }

    // ------------------------------------------------------------------ helpers

    private static ResponseEntity<Map<String, Object>> created(Map<String, Object> r, String key, String path) {
        @SuppressWarnings("unchecked")
        Map<String, Object> rec = (Map<String, Object>) r.get(key);
        var b = ResponseEntity.status(HttpStatus.CREATED).location(URI.create(API + path + rec.get("ref")))
                .cacheControl(CacheControl.noStore()).varyBy("Authorization").eTag(String.valueOf(rec.get("version")));
        if (Boolean.TRUE.equals(r.get("replayed"))) {
            b = b.header("Idempotent-Replayed", "true");
        }
        return b.body(rec);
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
            throw new ApiException(ErrorCode.VAL_FMT, "If-Match must be the record's version, for example \"3\".", "version");
        }
    }

    private static ResponseEntity<Map<String, Object>> plain(Map<String, Object> body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).varyBy("Authorization").body(body);
    }

    private static ResponseEntity<Map<String, Object>> withEtag(Map<String, Object> body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).varyBy("Authorization")
                .eTag(String.valueOf(body.get("version"))).body(body);
    }
}
