package com.intellect.dealstudio.config;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.AccessService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.ScopedRecord;

/**
 * Business-unit settings kept in DS_CFG_SETTING as JSON. Today: segregation of duties on bid sign-off (decision D1).
 * A missing row means the safe default. Changing a setting needs configuration approval and is audited.
 */
@Service
public class SettingService {

    public static final String AREA_BID = "bid";
    public static final String SEGREGATION = "segregationOfDuties";

    private final JdbcClient jdbc;
    private final ObjectMapper json;
    private final AccessService access;
    private final AuditService audit;

    public SettingService(JdbcClient jdbc, ObjectMapper json, AccessService access, AuditService audit) {
        this.jdbc = jdbc;
        this.json = json;
        this.access = access;
        this.audit = audit;
    }

    private record Row(long id, String value, long version) {
    }

    private Optional<Row> row(String area, String key, String bu) {
        return jdbc.sql("""
                SELECT SETTING_ID, SETTING_VALUE, VERSION_NO FROM DS_CFG_SETTING
                 WHERE AREA = :a AND SETTING_KEY = :k AND SCOPE_TYPE = 'BU' AND SCOPE_VALUE = :bu""")
                .param("a", area).param("k", key).param("bu", bu)
                .query((rs, n) -> new Row(rs.getLong(1), rs.getString(2), rs.getLong(3)))
                .optional();
    }

    /** Segregation of duties for a business unit. Default on: nobody signs off a line they own or wrote. */
    public boolean segregationOfDuties(String bu) {
        return row(AREA_BID, SEGREGATION, bu).map(r -> enabled(r.value())).orElse(true);
    }

    public Map<String, Object> read(Caller c, String bu) {
        access.require(c, "CFG_APPROVE", new ScopedRecord(bu, null, null, null, null), () -> true);
        Optional<Row> r = row(AREA_BID, SEGREGATION, bu);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("businessUnit", bu);
        out.put("enabled", r.map(x -> enabled(x.value())).orElse(true));
        out.put("version", r.map(Row::version).orElse(0L));
        return out;
    }

    /**
     * Turns segregation of duties on or off for a business unit. Needs CFG_APPROVE (security) in that unit, a reason,
     * and is audited with the old and new value in the same transaction as the change.
     */
    @Transactional
    public Map<String, Object> setSegregation(Caller c, String bu, Object enabledRaw, Object reasonRaw) {
        access.require(c, "CFG_APPROVE", new ScopedRecord(bu, null, null, null, null), () -> true);
        if (!(enabledRaw instanceof Boolean enabled)) {
            throw new ApiException(ErrorCode.VAL_FMT, "enabled must be true or false.", "enabled");
        }
        String reason = reasonRaw instanceof String s ? s.strip() : null;
        if (reason == null || reason.isEmpty()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Say why the setting changes. The reason goes on the audit trail.", "reason");
        }
        if (reason.length() > 1000) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Keep the reason under 1000 characters.", "reason");
        }
        Optional<Row> r = row(AREA_BID, SEGREGATION, bu);
        boolean before = r.map(x -> enabled(x.value())).orElse(true);
        String value = "{\"enabled\":" + enabled + "}";
        if (r.isPresent()) {
            jdbc.sql("""
                    UPDATE DS_CFG_SETTING SET SETTING_VALUE = :v, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by,
                           UPDATED_AT = SYSTIMESTAMP WHERE SETTING_ID = :id""")
                    .param("v", value).param("by", c.login()).param("id", r.get().id()).update();
        } else {
            jdbc.sql("""
                    INSERT INTO DS_CFG_SETTING (AREA, SETTING_KEY, SETTING_VALUE, OWNER_ROLE, BU_CODE, SCOPE_TYPE,
                                                SCOPE_VALUE, CREATED_BY)
                    VALUES (:a, :k, :v, 'SEC', :bu, 'BU', :bu, :by)""")
                    .param("a", AREA_BID).param("k", SEGREGATION).param("v", value).param("bu", bu)
                    .param("by", c.login()).update();
        }
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("setting", AREA_BID + "." + SEGREGATION);
        detail.put("before", before);
        detail.put("after", enabled);
        detail.put("reason", reason);
        audit.record(new AuditService.Entry(c.login(), "setting.changed", "SETTING", AREA_BID + "." + SEGREGATION,
                bu, "BU", bu, detail));
        return read(c, bu);
    }

    private boolean enabled(String value) {
        try {
            JsonNode n = json.readTree(value);
            return !n.has("enabled") || n.get("enabled").asBoolean(true);
        } catch (Exception e) {
            return true; // an unreadable setting falls back to the safe default
        }
    }
}
