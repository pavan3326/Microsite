package com.intellect.dealstudio.room;

import java.util.Map;

/** A deal-room refusal, kept separate from staff IAM failures so guest roles are never fabricated as staff roles. */
public final class RoomFault extends RuntimeException {
    private final String code;
    private final String field;
    private final Map<String, String> params;

    public RoomFault(String code, String detail) {
        this(code, detail, null, Map.of());
    }

    public RoomFault(String code, String detail, String field) {
        this(code, detail, field, Map.of());
    }

    public RoomFault(String code, String detail, String field, Map<String, String> params) {
        super(detail);
        this.code = code;
        this.field = field;
        this.params = params == null ? Map.of() : Map.copyOf(params);
    }

    public String code() { return code; }
    public String field() { return field; }
    public Map<String, String> params() { return params; }
}
