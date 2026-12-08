package com.intellect.dealstudio.common;

/**
 * The one exception the services throw for an expected refusal. The handler turns it into a problem body.
 * {@code field} names the attribute the error is about, when there is one.
 */
public class ApiException extends RuntimeException {

    private final ErrorCode code;
    private final String field;
    private com.intellect.dealstudio.audit.AuditService.Entry audit;

    public ApiException(ErrorCode code, String detail) {
        this(code, detail, null);
    }

    public ApiException(ErrorCode code, String detail, String field) {
        super(detail);
        this.code = code;
        this.field = field;
    }

    public ErrorCode code() {
        return code;
    }

    public String field() {
        return field;
    }

    /**
     * Asks the problem handler to audit this refusal. The handler runs after the request's transaction has rolled
     * back, so the audit entry is written on its own and is kept.
     */
    public ApiException audited(com.intellect.dealstudio.audit.AuditService.Entry entry) {
        this.audit = entry;
        return this;
    }

    public com.intellect.dealstudio.audit.AuditService.Entry audit() {
        return audit;
    }
}
