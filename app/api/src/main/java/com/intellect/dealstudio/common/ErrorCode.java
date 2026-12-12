package com.intellect.dealstudio.common;

import org.springframework.http.HttpStatus;

/**
 * Every error the API returns, with its HTTP status. The code goes in the problem body's errors[].code,
 * so the UI can react to the code and show the detail text as written.
 */
public enum ErrorCode {
    AUTH_REQUIRED("AUTH-REQUIRED", HttpStatus.UNAUTHORIZED),
    AUTH_INVALID("AUTH-INVALID", HttpStatus.UNAUTHORIZED),
    AUTH_NOT_CONFIGURED("AUTH-NOT-CONFIGURED", HttpStatus.SERVICE_UNAVAILABLE),
    DEMO_SIGN_IN_OFF("AUTH-DEMO-OFF", HttpStatus.NOT_FOUND),

    NO_PERMISSION("ACCESS-NO-PERMISSION", HttpStatus.FORBIDDEN),
    OUT_OF_SCOPE("ACCESS-OUT-OF-SCOPE", HttpStatus.FORBIDDEN),
    NOT_ON_DEAL_TEAM("ACCESS-NOT-ON-TEAM", HttpStatus.FORBIDDEN),
    SCREEN_NOT_ALLOWED("ACCESS-SCREEN", HttpStatus.FORBIDDEN),
    FIELD_READ_ONLY("FIELD-READ-ONLY", HttpStatus.FORBIDDEN),
    FIELD_HIDDEN("FIELD-HIDDEN", HttpStatus.FORBIDDEN),
    ACTION_NOT_ALLOWED("LINE-ACTION", HttpStatus.FORBIDDEN),
    /** Decision D1: nobody signs off a line they own or wrote. */
    FOUR_EYES("LINE-FOUR-EYES", HttpStatus.FORBIDDEN),

    NOT_FOUND("NOT-FOUND", HttpStatus.NOT_FOUND),
    METHOD_NOT_ALLOWED("METHOD", HttpStatus.METHOD_NOT_ALLOWED),
    MEDIA_TYPE("MEDIA-TYPE", HttpStatus.UNSUPPORTED_MEDIA_TYPE),
    LINE_STATE("LINE-STATE", HttpStatus.CONFLICT),
    /** Only the person who recorded a meeting confirms its minutes (EV-MTG-03: "the meeting owner confirms"). */
    MEETING_OWNER("MEETING-OWNER", HttpStatus.FORBIDDEN),
    /** The minutes are not in a state that allows this step (no draft to confirm, for example). */
    MINUTES_STATE("MINUTES-STATE", HttpStatus.CONFLICT),
    /** Confirm is refused while an action has no owner or no due date (decision D6). */
    MINUTES_INCOMPLETE("MINUTES-INCOMPLETE", HttpStatus.UNPROCESSABLE_ENTITY),
    VERSION_STALE("VERSION-STALE", HttpStatus.PRECONDITION_FAILED),
    /** DS-KNW-11: a line opens only once its readiness check passes (the minimum set is in place). */
    READINESS_GAPS("READINESS-GAPS", HttpStatus.UNPROCESSABLE_ENTITY),
    /** Bid set-up and RFP import (slice 1, DS-BID-01 to 03). */
    BID_STATE("BID-STATE", HttpStatus.CONFLICT),
    BID_EXISTS("BID-EXISTS", HttpStatus.CONFLICT),
    IMPORT_FILE_TYPE("IMPORT-FILE-TYPE", HttpStatus.UNSUPPORTED_MEDIA_TYPE),
    IMPORT_TOO_LARGE("IMPORT-TOO-LARGE", HttpStatus.PAYLOAD_TOO_LARGE),
    IMPORT_UNREADABLE("IMPORT-UNREADABLE", HttpStatus.UNPROCESSABLE_ENTITY),
    IMPORT_STATE("IMPORT-STATE", HttpStatus.CONFLICT),
    IMPORT_ROWS("IMPORT-ROWS-UNFIXED", HttpStatus.UNPROCESSABLE_ENTITY),
    IMPORT_COUNTS("IMPORT-COUNTS", HttpStatus.UNPROCESSABLE_ENTITY),
    /** Submission check, final sign-off, export and lock (slice 1, DS-BID-11, SC-D21, SC-D23). */
    BID_LOCKED("BID-LOCKED", HttpStatus.CONFLICT),
    SUBMISSION_NOT_READY("SUBMISSION-NOT-READY", HttpStatus.CONFLICT),
    SUBMISSION_APPROVER("SUBMISSION-APPROVER", HttpStatus.FORBIDDEN),
    /** Knowledge library (slice 2, DS-KNW-06, -13, -07, -02). */
    LIBRARY_STATE("LIBRARY-STATE", HttpStatus.CONFLICT),
    LIBRARY_STALE("LIBRARY-STALE", HttpStatus.CONFLICT),
    LIBRARY_NAME_FOUND("LIBRARY-NAME-FOUND", HttpStatus.UNPROCESSABLE_ENTITY),
    LIBRARY_PROMOTED("LIBRARY-PROMOTED", HttpStatus.CONFLICT),
    LIBRARY_OWNER("LIBRARY-OWNER", HttpStatus.FORBIDDEN),
    PROOF_NOT_USABLE("PROOF-NOT-USABLE", HttpStatus.CONFLICT),

    /** Admin area (DS-ADM-01, 02, 03, 11): four eyes on access, grant and review states, list rules. */
    ADMIN_FOUR_EYES("ADMIN-FOUR-EYES", HttpStatus.FORBIDDEN),
    GRANT_STATE("GRANT-STATE", HttpStatus.CONFLICT),
    GRANT_EXISTS("GRANT-EXISTS", HttpStatus.CONFLICT),
    PERSON_EXISTS("PERSON-EXISTS", HttpStatus.CONFLICT),
    REVIEW_STATE("REVIEW-STATE", HttpStatus.CONFLICT),
    REVIEW_INCOMPLETE("REVIEW-INCOMPLETE", HttpStatus.UNPROCESSABLE_ENTITY),
    LIST_LOCKED("LIST-LOCKED", HttpStatus.CONFLICT),
    LIST_VALUE_EXISTS("LIST-VALUE-EXISTS", HttpStatus.CONFLICT),
    PRODUCT_LINE_EXISTS("PRODUCT-LINE-EXISTS", HttpStatus.CONFLICT),
    /** Idempotency-Key (_common.yaml IdempotencyKey): missing is 400 VAL-REQ, reused for another request 422. */
    IDEMPOTENCY_KEY_MISSING("VAL-REQ", HttpStatus.BAD_REQUEST),
    IDEMPOTENCY_REUSED("VAL-IDEMPOTENCY", HttpStatus.UNPROCESSABLE_ENTITY),
    /**
     * DEF-004 (11-Dec-2026): a malformed request is 400 (_common.yaml BadRequest: "unparseable JSON, a wrong type, or
     * an unknown query value"). Missing or wrongly typed request parameters used to fall through to 500 UNEXPECTED.
     * These reuse the existing wire codes VAL-REQ / VAL-FMT, as IDEMPOTENCY_KEY_MISSING above already does for a
     * missing header, so the UI contract (errors[].code) gains no new code.
     */
    REQUEST_INCOMPLETE("VAL-REQ", HttpStatus.BAD_REQUEST),
    REQUEST_MALFORMED("VAL-FMT", HttpStatus.BAD_REQUEST),
    GUARD_OPEN("GUARD-OPEN", HttpStatus.CONFLICT),
    ROOM_READ_ONLY("ROOM-READ-ONLY", HttpStatus.FORBIDDEN),
    OPP_CLOSED("OPP-CLOSED", HttpStatus.CONFLICT),
    ACCESS_ROLE("ACCESS-ROLE", HttpStatus.FORBIDDEN),
    DISCOUNT_UNSAFE("DISCOUNT-UNSAFE", HttpStatus.UNPROCESSABLE_ENTITY),
    LIFECYCLE_STATE("LIFECYCLE-STATE", HttpStatus.CONFLICT),

    VAL_REQ("VAL-REQ", HttpStatus.UNPROCESSABLE_ENTITY),
    VAL_RANGE("VAL-RANGE", HttpStatus.UNPROCESSABLE_ENTITY),
    VAL_FMT("VAL-FMT", HttpStatus.UNPROCESSABLE_ENTITY),
    VAL_UNKNOWN("VAL-UNKNOWN", HttpStatus.UNPROCESSABLE_ENTITY),

    UNEXPECTED("UNEXPECTED", HttpStatus.INTERNAL_SERVER_ERROR);

    private final String code;
    private final HttpStatus status;

    ErrorCode(String code, HttpStatus status) {
        this.code = code;
        this.status = status;
    }

    public String code() {
        return code;
    }

    public HttpStatus status() {
        return status;
    }
}
