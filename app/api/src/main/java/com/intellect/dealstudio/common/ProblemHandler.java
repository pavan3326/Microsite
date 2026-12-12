package com.intellect.dealstudio.common;

import java.net.URI;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import com.intellect.dealstudio.audit.AuditService;

/**
 * One place that turns errors into RFC 9457 problem bodies, with errors[].code as the shared UI contract expects.
 * Unexpected errors are logged with their stack and answered with a plain message: no internals reach the caller.
 */
@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
public class ProblemHandler {

    private static final Logger LOG = LoggerFactory.getLogger(ProblemHandler.class);

    private final AuditService audit;

    public ProblemHandler(AuditService audit) {
        this.audit = audit;
    }

    @ExceptionHandler(ApiException.class)
    public ResponseEntity<ProblemDetail> api(ApiException e) {
        if (e.audit() != null) {
            try {
                audit.recordRefusal(e.audit());
            } catch (RuntimeException ex) {
                LOG.error("A refusal could not be audited: {}", e.audit().action(), ex);
            }
        }
        return problem(e.code(), e.getMessage(), e.field());
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ProblemDetail> method(HttpRequestMethodNotSupportedException e) {
        return problem(ErrorCode.METHOD_NOT_ALLOWED, "This address does not take a " + e.getMethod() + " request.", null);
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ProblemDetail> media(HttpMediaTypeNotSupportedException e, jakarta.servlet.http.HttpServletRequest req) {
        if (isRfpImport(req)) {
            return problem(ErrorCode.MEDIA_TYPE, "Upload the RFP as multipart/form-data with the field \"file\".", "file");
        }
        if (isRoomDocumentUpload(req)) {
            return problem(ErrorCode.MEDIA_TYPE, "Upload microsite documents as multipart/form-data with the field \"file\".", "file");
        }
        return problem(ErrorCode.MEDIA_TYPE, "Send the body as application/json.", null);
    }

    /**
     * DEF-004 (11-Dec-2026): a request parameter of the wrong type (for example ?orgId=abc) is a malformed request,
     * so 400 VAL-FMT per _common.yaml BadRequest. It was 422; no test or consumer relied on that status.
     */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ProblemDetail> mismatch(MethodArgumentTypeMismatchException e) {
        return problem(ErrorCode.REQUEST_MALFORMED, e.getName() + " is not in the expected form.", e.getName());
    }

    /**
     * DEF-004 (11-Dec-2026): a required query parameter that was not sent (GET /engagements/client-milestones with no
     * oppRef) used to reach the catch-all below and come back as 500 UNEXPECTED. It is the caller's mistake, so it is
     * now 400 VAL-REQ naming the parameter, for every endpoint.
     */
    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ProblemDetail> missingParam(MissingServletRequestParameterException e) {
        return problem(ErrorCode.REQUEST_INCOMPLETE, "The " + e.getParameterName() + " parameter is missing.",
                e.getParameterName());
    }

    @ExceptionHandler(MissingRequestHeaderException.class)
    public ResponseEntity<ProblemDetail> header(MissingRequestHeaderException e) {
        return problem(ErrorCode.VAL_REQ, "The " + e.getHeaderName() + " header is missing.", e.getHeaderName());
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ProblemDetail> unreadable(HttpMessageNotReadableException e) {
        return problem(ErrorCode.VAL_FMT, "The request body could not be read as JSON.", null);
    }

    @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class)
    public ResponseEntity<ProblemDetail> tooLarge(org.springframework.web.multipart.MaxUploadSizeExceededException e,
                                                  jakarta.servlet.http.HttpServletRequest req) {
        if (isRfpImport(req)) {
            return problem(ErrorCode.IMPORT_TOO_LARGE, "RFP files can be up to 10 MB.", "file");
        }
        if (isRoomDocumentUpload(req)) {
            return problem(ErrorCode.VAL_RANGE, "Keep uploaded documents under 25 MB.", "file");
        }
        return problem(ErrorCode.VAL_RANGE, "Minutes files can be up to 10 MB.", "document");
    }

    @ExceptionHandler({org.springframework.web.multipart.support.MissingServletRequestPartException.class,
            org.springframework.web.multipart.MultipartException.class})
    public ResponseEntity<ProblemDetail> noFile(Exception e, jakarta.servlet.http.HttpServletRequest req) {
        if (isRfpImport(req)) {
            return problem(ErrorCode.VAL_REQ, "Attach the RFP spreadsheet as the form field \"file\".", "file");
        }
        if (isRoomDocumentUpload(req)) {
            return problem(ErrorCode.VAL_REQ, "Attach the document as the form field \"file\".", "file");
        }
        return problem(ErrorCode.VAL_REQ, "Attach the minutes file as the form field \"document\".", "document");
    }

    /** RFP import uploads (DS-BID-02) name their own file field and limit. */
    private static boolean isRfpImport(jakarta.servlet.http.HttpServletRequest req) {
        return req != null && req.getRequestURI() != null && req.getRequestURI().endsWith("/imports");
    }

    private static boolean isRoomDocumentUpload(jakarta.servlet.http.HttpServletRequest req) {
        return req != null && req.getRequestURI() != null && req.getRequestURI().endsWith("/documents");
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ProblemDetail> noRoute(NoResourceFoundException e) {
        return problem(ErrorCode.NOT_FOUND, "There is nothing at this address.", null);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ProblemDetail> unexpected(Exception e) {
        LOG.error("Unexpected error", e);
        return problem(ErrorCode.UNEXPECTED, "Something went wrong on our side. Try again.", null);
    }

    public static ResponseEntity<ProblemDetail> problem(ErrorCode code, String detail, String field) {
        HttpStatus status = code.status();
        ProblemDetail p = ProblemDetail.forStatusAndDetail(status, detail);
        p.setType(URI.create("urn:dealstudio:problem:" + code.code().toLowerCase()));
        p.setTitle(status.getReasonPhrase());
        p.setProperty("errors", List.of(field == null
                ? Map.of("code", code.code())
                : Map.of("code", code.code(), "field", field)));
        return ResponseEntity.status(status).body(p);
    }
}
