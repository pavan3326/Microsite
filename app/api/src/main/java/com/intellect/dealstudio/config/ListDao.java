package com.intellect.dealstudio.config;

import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Configuration lists (lists of values) and their active values. */
@Repository
public class ListDao {

    private final JdbcClient jdbc;

    public ListDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public record ListRow(String code, String name, String ownerRole, String usualScope, boolean fixed) {
    }

    /** {@code scopeType} is GLOBAL for a value every scope uses; otherwise the value applies at that scope only. */
    public record ValueRow(String code, String label, String scopeType, String scopeValue, boolean active) {

        public ValueRow(String code, String label, String scopeType, String scopeValue) {
            this(code, label, scopeType, scopeValue, true);
        }
    }

    public Optional<ListRow> list(String code) {
        return jdbc.sql("SELECT LIST_CODE, LIST_NAME, OWNER_ROLE, USUAL_SCOPE, FIXED FROM DS_CFG_LIST WHERE LIST_CODE = :c")
                .param("c", code)
                .query((rs, n) -> new ListRow(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        "Y".equals(rs.getString(5))))
                .optional();
    }

    public List<ValueRow> activeValues(String code) {
        return jdbc.sql("""
                SELECT VALUE_CODE, LABEL, SCOPE_TYPE, SCOPE_VALUE FROM DS_CFG_LIST_VALUE
                 WHERE LIST_CODE = :c AND ACTIVE = 'Y' ORDER BY SORT_ORDER, VALUE_CODE""")
                .param("c", code)
                .query((rs, n) -> new ValueRow(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4)))
                .list();
    }

    /** Every value, retired ones too, so an old record can still show the label it was saved with. */
    public List<ValueRow> allValues(String code) {
        return jdbc.sql("""
                SELECT VALUE_CODE, LABEL, SCOPE_TYPE, SCOPE_VALUE, ACTIVE FROM DS_CFG_LIST_VALUE
                 WHERE LIST_CODE = :c ORDER BY SORT_ORDER, VALUE_CODE""")
                .param("c", code)
                .query((rs, n) -> new ValueRow(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        "Y".equals(rs.getString(5))))
                .list();
    }
}
