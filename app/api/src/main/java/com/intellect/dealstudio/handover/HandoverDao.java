package com.intellect.dealstudio.handover;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

/**
 * Persistence for Wave 4A Immutable Solution Baselines & P5 Delivery Handover (V230).
 */
@Repository
public class HandoverDao {

    private final JdbcClient jdbc;

    public HandoverDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> baselines(String oppRef) {
        return jdbc.sql("""
                SELECT * FROM DS_HND_BASELINE
                 WHERE OPP_REF = :oppRef
                 ORDER BY VERSION_NO DESC""")
                .param("oppRef", oppRef)
                .query((rs, n) -> baselineRow(rs))
                .list();
    }

    public Optional<Map<String, Object>> baseline(long baselineId) {
        return jdbc.sql("SELECT * FROM DS_HND_BASELINE WHERE BASELINE_ID = :id")
                .param("id", baselineId)
                .query((rs, n) -> baselineRow(rs))
                .optional();
    }

    public int nextVersion(String oppRef) {
        Integer max = jdbc.sql("SELECT COALESCE(MAX(VERSION_NO), 0) FROM DS_HND_BASELINE WHERE OPP_REF = :oppRef")
                .param("oppRef", oppRef)
                .query(Integer.class)
                .single();
        return (max == null ? 0 : max) + 1;
    }

    public void supersedeActive(String oppRef) {
        jdbc.sql("""
                UPDATE DS_HND_BASELINE
                   SET STATUS = 'SUPERSEDED'
                 WHERE OPP_REF = :oppRef AND STATUS = 'FROZEN'""")
                .param("oppRef", oppRef)
                .update();
    }

    public long insertBaseline(String ref, String oppRef, int versionNo, String deliveryLead,
                               String kickoffDate, String notes, String overrideReason,
                               int openImpacts, int productCount, int stakeholderCount, int factCount,
                               String snapshotJson, String sha256Hash, String frozenBy) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_HND_BASELINE
                  (BASELINE_REF, OPP_REF, VERSION_NO, STATUS, DELIVERY_LEAD, KICKOFF_DATE,
                   HANDOVER_NOTES, OVERRIDE_REASON, OPEN_IMPACTS_AT_FREEZE, PRODUCT_COUNT,
                   STAKEHOLDER_COUNT, FACT_COUNT, SNAPSHOT_JSON, SHA256_HASH, FROZEN_BY)
                VALUES
                  (:ref, :oppRef, :ver, 'FROZEN', :lead, :kickoff,
                   :notes, :override, :impacts, :prods,
                   :stks, :facts, :snap, :hash, :by)""")
                .param("ref", ref)
                .param("oppRef", oppRef)
                .param("ver", versionNo)
                .param("lead", deliveryLead)
                .param("kickoff", kickoffDate)
                .param("notes", notes)
                .param("override", overrideReason)
                .param("impacts", openImpacts)
                .param("prods", productCount)
                .param("stks", stakeholderCount)
                .param("facts", factCount)
                .param("snap", snapshotJson)
                .param("hash", sha256Hash)
                .param("by", frozenBy)
                .update(kh, "BASELINE_ID");
        return kh.getKey().longValue();
    }

    public int acceptBaseline(long baselineId, String acceptedBy, String note) {
        return jdbc.sql("""
                UPDATE DS_HND_BASELINE
                   SET DELIVERY_ACCEPTED_BY = :by,
                       DELIVERY_ACCEPTED_AT = CURRENT_TIMESTAMP,
                       ACCEPTANCE_NOTE = :note
                 WHERE BASELINE_ID = :id
                   AND STATUS = 'FROZEN'
                   AND DELIVERY_ACCEPTED_BY IS NULL""")
                .param("by", acceptedBy)
                .param("note", note)
                .param("id", baselineId)
                .update();
    }

    public List<Map<String, Object>> commitments(long baselineId) {
        return jdbc.sql("""
                SELECT * FROM DS_HND_COMMITMENT
                 WHERE BASELINE_ID = :id
                 ORDER BY COMMITMENT_ID""")
                .param("id", baselineId)
                .query((rs, n) -> commitmentRow(rs))
                .list();
    }

    public void insertCommitment(long baselineId, String category, String statement,
                                 String ownerName, String dueDate, String createdBy) {
        jdbc.sql("""
                INSERT INTO DS_HND_COMMITMENT
                  (BASELINE_ID, CATEGORY, STATEMENT, OWNER_NAME, DUE_DATE, STATUS, CREATED_BY)
                VALUES
                  (:id, :cat, :stmt, :owner, :due, 'OPEN', :by)""")
                .param("id", baselineId)
                .param("cat", category)
                .param("stmt", statement)
                .param("owner", ownerName)
                .param("due", dueDate)
                .param("by", createdBy)
                .update();
    }

    private static Map<String, Object> baselineRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("BASELINE_ID"));
        m.put("ref", rs.getString("BASELINE_REF"));
        m.put("oppRef", rs.getString("OPP_REF"));
        m.put("versionNo", rs.getInt("VERSION_NO"));
        m.put("status", rs.getString("STATUS"));
        m.put("deliveryLead", rs.getString("DELIVERY_LEAD"));
        m.put("kickoffDate", rs.getString("KICKOFF_DATE"));
        m.put("handoverNotes", rs.getString("HANDOVER_NOTES"));
        m.put("overrideReason", rs.getString("OVERRIDE_REASON"));
        m.put("openImpactsAtFreeze", rs.getInt("OPEN_IMPACTS_AT_FREEZE"));
        m.put("productCount", rs.getInt("PRODUCT_COUNT"));
        m.put("stakeholderCount", rs.getInt("STAKEHOLDER_COUNT"));
        m.put("factCount", rs.getInt("FACT_COUNT"));
        m.put("snapshotJson", rs.getString("SNAPSHOT_JSON"));
        m.put("sha256Hash", rs.getString("SHA256_HASH"));
        m.put("frozenBy", rs.getString("FROZEN_BY"));
        m.put("frozenAt", ts(rs.getTimestamp("FROZEN_AT")));
        m.put("deliveryAcceptedBy", rs.getString("DELIVERY_ACCEPTED_BY"));
        m.put("deliveryAcceptedAt", ts(rs.getTimestamp("DELIVERY_ACCEPTED_AT")));
        m.put("acceptanceNote", rs.getString("ACCEPTANCE_NOTE"));
        return m;
    }

    private static Map<String, Object> commitmentRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("COMMITMENT_ID"));
        m.put("baselineId", rs.getLong("BASELINE_ID"));
        m.put("category", rs.getString("CATEGORY"));
        m.put("statement", rs.getString("STATEMENT"));
        m.put("ownerName", rs.getString("OWNER_NAME"));
        m.put("dueDate", rs.getString("DUE_DATE"));
        m.put("status", rs.getString("STATUS"));
        m.put("createdBy", rs.getString("CREATED_BY"));
        m.put("createdAt", ts(rs.getTimestamp("CREATED_AT")));
        return m;
    }

    private static String ts(Timestamp t) {
        return t == null ? null : t.toInstant().toString();
    }
}
