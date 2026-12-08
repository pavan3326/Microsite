package com.intellect.dealstudio.config;

import java.util.Collection;
import java.util.List;
import java.util.Set;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Reads the screen access and field policy tables. Both are configuration, generated from the scope's screen policy. */
@Repository
public class FieldPolicyDao {

    private final JdbcClient jdbc;

    public FieldPolicyDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<FieldRule> rules(String screenId, String resource) {
        return jdbc.sql("""
                SELECT FIELD_KEY, ROLE_CODE, ACCESS_LEVEL, EDIT_CONDITION
                  FROM DS_CFG_FIELD_POLICY
                 WHERE SCREEN_ID = :s AND RESOURCE_NAME = :r""")
                .param("s", screenId).param("r", resource)
                .query((rs, n) -> new FieldRule(rs.getString(1), rs.getString(2),
                        FieldAccess.valueOf(rs.getString(3)), EditCondition.valueOf(rs.getString(4))))
                .list();
    }

    /** True when any of the roles is listed for any of the screens. */
    public boolean screenAllowed(Collection<String> screenIds, Set<String> roles) {
        if (roles.isEmpty() || screenIds.isEmpty()) {
            return false;
        }
        return jdbc.sql("SELECT COUNT(*) FROM DS_CFG_SCREEN_ACCESS WHERE SCREEN_ID IN (:s) AND ROLE_CODE IN (:roles)")
                .param("s", screenIds).param("roles", roles)
                .query(Integer.class).single() > 0;
    }
}
