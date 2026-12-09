package com.intellect.dealstudio.iam;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** People, their grants and the permissions behind each role. */
@Repository
public class IamDao {

    private final JdbcClient jdbc;

    public IamDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public record UserRow(long userId, String login, String displayName, String jobTitle, String source, String status) {
    }

    public Optional<UserRow> findUser(String login) {
        return jdbc.sql("""
                SELECT USER_ID, LOGIN, DISPLAY_NAME, JOB_TITLE, SOURCE, STATUS
                  FROM DS_IAM_USER WHERE LOGIN = :login""")
                .param("login", login)
                .query((rs, n) -> new UserRow(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getString(5), rs.getString(6)))
                .optional();
    }

    /** Grants valid today, each with its role's permissions. */
    public List<Grant> activeGrants(long userId) {
        Map<String, Set<String>> perms = new HashMap<>();
        jdbc.sql("""
                SELECT rp.ROLE_CODE, rp.PERMISSION_CODE
                  FROM DS_IAM_ROLE_PERMISSION rp
                 WHERE rp.ROLE_CODE IN (SELECT g.ROLE_CODE FROM DS_IAM_ROLE_GRANT g WHERE g.USER_ID = :u)""")
                .param("u", userId)
                .query((rs, n) -> perms.computeIfAbsent(rs.getString(1), k -> new HashSet<>()).add(rs.getString(2)))
                .list();
        List<Grant> out = new ArrayList<>();
        jdbc.sql("""
                SELECT g.ROLE_CODE, g.SCOPE_TYPE, g.BU_CODE, g.PRODUCT_LINE, g.REGION_CODE, g.OPP_TYPE, g.ROOM_ID,
                       r.READS_WHOLE_SCOPE, g.SCOPE_VALUE
                  FROM DS_IAM_ROLE_GRANT g
                  JOIN DS_IAM_ROLE r ON r.ROLE_CODE = g.ROLE_CODE
                 WHERE g.USER_ID = :u
                   AND g.VALID_FROM <= CURRENT_TIMESTAMP
                   AND (g.VALID_TO IS NULL OR g.VALID_TO >= TRUNC(CURRENT_TIMESTAMP))
                 ORDER BY g.ROLE_CODE""")
                .param("u", userId)
                .query((rs, n) -> {
                    long room = rs.getLong(7);
                    Long roomId = rs.wasNull() ? null : room;
                    return new Grant(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                            rs.getString(5), rs.getString(6), roomId, "Y".equals(rs.getString(8)),
                            Set.copyOf(perms.getOrDefault(rs.getString(1), Set.of())), rs.getString(9));
                })
                .list()
                .forEach(out::add);
        return out;
    }

    public boolean onBidTeam(long bidId, long userId) {
        return jdbc.sql("SELECT COUNT(*) FROM DS_BID_TEAM WHERE BID_ID = :b AND USER_ID = :u")
                .param("b", bidId).param("u", userId)
                .query(Integer.class).single() > 0;
    }

    // ------------------------------------------------------------------ signed-out tokens

    public boolean signedOut(String tokenSha256) {
        return jdbc.sql("SELECT COUNT(*) FROM DS_IAM_SIGNED_OUT WHERE TOKEN_SHA256 = :h")
                .param("h", tokenSha256).query(Integer.class).single() > 0;
    }

    /** Remembers a signed-out token until it would have expired. Returns 0 when it was already signed out. */
    public int recordSignOut(String tokenSha256, String login, Instant expiresAt) {
        try {
            return insertSignOut(tokenSha256, login, expiresAt);
        } catch (org.springframework.dao.DuplicateKeyException e) {
            return 0; // two sign-outs of the same session at once: the other one recorded it
        }
    }

    private int insertSignOut(String tokenSha256, String login, Instant expiresAt) {
        return jdbc.sql("""
                INSERT INTO DS_IAM_SIGNED_OUT (TOKEN_SHA256, LOGIN, EXPIRES_AT)
                SELECT :h, :l, :e FROM DUAL
                 WHERE NOT EXISTS (SELECT 1 FROM DS_IAM_SIGNED_OUT WHERE TOKEN_SHA256 = :h)""")
                .param("h", tokenSha256).param("l", login).param("e", Timestamp.from(expiresAt)).update();
    }

    /** Forgets signed-out tokens that have expired anyway. */
    public int purgeSignOuts(Instant now) {
        return jdbc.sql("DELETE FROM DS_IAM_SIGNED_OUT WHERE EXPIRES_AT < :now")
                .param("now", Timestamp.from(now)).update();
    }

    /** Scope names by "TYPE:CODE" (BU:WEALTH -> Wealth business unit), for showing where a grant sits. */
    public Map<String, String> scopeNames() {
        Map<String, String> out = new HashMap<>();
        jdbc.sql("SELECT SCOPE_TYPE, SCOPE_CODE, SCOPE_NAME FROM DS_CFG_SCOPE")
                .query((rs, n) -> out.put(rs.getString(1) + ":" + rs.getString(2), rs.getString(3)))
                .list();
        return out;
    }

    public record ScreenRow(String scopeItem, String screenId, String roleCode, String mode, String purpose) {
    }

    public List<ScreenRow> screens(Set<String> roles) {
        if (roles.isEmpty()) {
            return List.of();
        }
        return jdbc.sql("""
                SELECT SCOPE_ITEM, SCREEN_ID, ROLE_CODE, ACCESS_MODE, PURPOSE
                  FROM DS_CFG_SCREEN_ACCESS WHERE ROLE_CODE IN (:roles) ORDER BY SCREEN_ID, ROLE_CODE""")
                .param("roles", roles)
                .query((rs, n) -> new ScreenRow(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getString(5)))
                .list();
    }
}
