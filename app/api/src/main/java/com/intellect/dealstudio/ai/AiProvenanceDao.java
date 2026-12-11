package com.intellect.dealstudio.ai;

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
 * Persistence for Companion 03 AI Wave 2 (V241):
 * Connector registry, evidence provenance chain, and Knowledge Book review queue.
 */
@Repository
public class AiProvenanceDao {

    private final JdbcClient jdbc;

    public AiProvenanceDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> listConnectors() {
        return jdbc.sql("""
                SELECT CONNECTOR_CODE, DISPLAY_NAME, TRUST_TIER, STATUS, CAPABILITIES,
                       ACCESS_SCOPE, STATUS_DETAIL, LAST_CHECKED_AT
                  FROM DS_AI_CONNECTOR_CONFIG
                 ORDER BY CASE WHEN STATUS = 'AVAILABLE' THEN 0 ELSE 1 END, CONNECTOR_CODE""")
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("code", rs.getString("CONNECTOR_CODE"));
                    m.put("displayName", rs.getString("DISPLAY_NAME"));
                    m.put("trustTier", rs.getString("TRUST_TIER"));
                    m.put("status", rs.getString("STATUS"));
                    m.put("capabilities", rs.getString("CAPABILITIES"));
                    m.put("accessScope", rs.getString("ACCESS_SCOPE"));
                    m.put("statusDetail", rs.getString("STATUS_DETAIL"));
                    m.put("lastCheckedAt", ts(rs.getTimestamp("LAST_CHECKED_AT")));
                    return m;
                }).list();
    }

    public long insertSource(String sourceRef, String connectorCode, String sourceType,
                             String title, String externalUri, String trustTier, String visibility) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_SOURCE
                  (SOURCE_REF, CONNECTOR_CODE, SOURCE_TYPE, TITLE, EXTERNAL_URI, TRUST_TIER, VISIBILITY)
                VALUES
                  (:ref, :conn, :type, :title, :uri, :tier, :vis)""")
                .param("ref", sourceRef)
                .param("conn", connectorCode)
                .param("type", sourceType)
                .param("title", title)
                .param("uri", externalUri)
                .param("tier", trustTier)
                .param("vis", visibility)
                .update(kh, "SOURCE_ID");
        return kh.getKey().longValue();
    }

    public long insertSourceVersion(long sourceId, String contentHash, String excerptText,
                                    String sanitisedStatus, String injectionNotes) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_SOURCE_VERSION
                  (SOURCE_ID, CONTENT_HASH, EXCERPT_TEXT, SANITISED_STATUS, INJECTION_NOTES)
                VALUES
                  (:srcId, :hash, :excerpt, :san, :notes)""")
                .param("srcId", sourceId)
                .param("hash", contentHash)
                .param("excerpt", truncate(excerptText, 1950))
                .param("san", sanitisedStatus)
                .param("notes", truncate(injectionNotes, 380))
                .update(kh, "VERSION_ID");
        return kh.getKey().longValue();
    }

    public long insertEvidenceSpan(long sourceVersionId, String locator, String quotedExcerpt, double confidence) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_EVIDENCE_SPAN
                  (SOURCE_VERSION_ID, LOCATOR, QUOTED_EXCERPT, CONFIDENCE_SCORE)
                VALUES
                  (:svId, :loc, :quote, :conf)""")
                .param("svId", sourceVersionId)
                .param("loc", truncate(locator, 150))
                .param("quote", truncate(quotedExcerpt, 950))
                .param("conf", confidence)
                .update(kh, "SPAN_ID");
        return kh.getKey().longValue();
    }

    public long linkClaimEvidence(long factId, long spanId, String evidenceGrade, String stance) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_CLAIM_EVIDENCE (FACT_ID, SPAN_ID, EVIDENCE_GRADE, STANCE)
                VALUES (:factId, :spanId, :grade, :stance)""")
                .param("factId", factId)
                .param("spanId", spanId)
                .param("grade", evidenceGrade)
                .param("stance", stance)
                .update(kh, "LINK_ID");
        return kh.getKey().longValue();
    }

    public long insertReviewTask(String taskRef, long jobId, long factId, String agentCode,
                                 long orgId, String oppRef, String taskKind, String recommendedAction) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_REVIEW_TASK
                  (TASK_REF, JOB_ID, FACT_ID, AGENT_CODE, ORG_ID, OPP_REF, TASK_KIND, STATUS, RECOMMENDED_ACTION)
                VALUES
                  (:ref, :jobId, :factId, :agent, :orgId, :oppRef, :kind, 'PENDING', :rec)""")
                .param("ref", taskRef)
                .param("jobId", jobId)
                .param("factId", factId)
                .param("agent", agentCode)
                .param("orgId", orgId)
                .param("oppRef", oppRef)
                .param("kind", taskKind)
                .param("rec", truncate(recommendedAction, 230))
                .update(kh, "TASK_ID");
        return kh.getKey().longValue();
    }

    public List<Map<String, Object>> listReviewTasks(String oppRef, String status) {
        return jdbc.sql("""
                SELECT rt.TASK_ID, rt.TASK_REF, rt.JOB_ID, j.JOB_REF, rt.FACT_ID, rt.AGENT_CODE,
                       rt.ORG_ID, rt.OPP_REF, rt.TASK_KIND, rt.STATUS AS TASK_STATUS,
                       rt.RECOMMENDED_ACTION, rt.REVIEW_NOTES, rt.REVIEWED_BY, rt.REVIEWED_AT,
                       rt.VERSION_NO AS TASK_VERSION, rt.CREATED_AT,
                       f.FACT_REF, f.CATEGORY, f.STATEMENT, f.FACT_KIND, f.STATUS AS FACT_STATUS,
                       f.VISIBILITY, f.VERSION_NO AS FACT_VERSION
                  FROM DS_AI_REVIEW_TASK rt
                  JOIN DS_AI_JOB j ON j.JOB_ID = rt.JOB_ID
                  JOIN DS_KNW_FACT f ON f.FACT_ID = rt.FACT_ID
                 WHERE (:oppRef IS NULL OR rt.OPP_REF = :oppRef)
                   AND (:status IS NULL OR rt.STATUS = :status)
                 ORDER BY CASE WHEN rt.STATUS = 'PENDING' THEN 0 ELSE 1 END, rt.CREATED_AT DESC, rt.TASK_ID DESC""")
                .param("oppRef", oppRef)
                .param("status", status)
                .query((rs, n) -> reviewTaskRow(rs))
                .list();
    }

    public Optional<Map<String, Object>> findReviewTask(long taskId) {
        return jdbc.sql("""
                SELECT rt.TASK_ID, rt.TASK_REF, rt.JOB_ID, j.JOB_REF, rt.FACT_ID, rt.AGENT_CODE,
                       rt.ORG_ID, rt.OPP_REF, rt.TASK_KIND, rt.STATUS AS TASK_STATUS,
                       rt.RECOMMENDED_ACTION, rt.REVIEW_NOTES, rt.REVIEWED_BY, rt.REVIEWED_AT,
                       rt.VERSION_NO AS TASK_VERSION, rt.CREATED_AT,
                       f.FACT_REF, f.CATEGORY, f.STATEMENT, f.FACT_KIND, f.STATUS AS FACT_STATUS,
                       f.VISIBILITY, f.VERSION_NO AS FACT_VERSION
                  FROM DS_AI_REVIEW_TASK rt
                  JOIN DS_AI_JOB j ON j.JOB_ID = rt.JOB_ID
                  JOIN DS_KNW_FACT f ON f.FACT_ID = rt.FACT_ID
                 WHERE rt.TASK_ID = :id""")
                .param("id", taskId)
                .query((rs, n) -> reviewTaskRow(rs))
                .optional();
    }

    public int decideReviewTask(long taskId, long expectedVersion, String status, String reviewNotes, String actor) {
        return jdbc.sql("""
                UPDATE DS_AI_REVIEW_TASK
                   SET STATUS = :status,
                       REVIEW_NOTES = :notes,
                       REVIEWED_BY = :by,
                       REVIEWED_AT = CURRENT_TIMESTAMP,
                       VERSION_NO = VERSION_NO + 1,
                       UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE TASK_ID = :id AND VERSION_NO = :ev""")
                .param("status", status)
                .param("notes", truncate(reviewNotes, 480))
                .param("by", actor)
                .param("id", taskId)
                .param("ev", expectedVersion)
                .update();
    }

    public List<Map<String, Object>> evidenceForFact(long factId) {
        return jdbc.sql("""
                SELECT ce.LINK_ID, ce.EVIDENCE_GRADE, ce.STANCE,
                       es.SPAN_ID, es.LOCATOR, es.QUOTED_EXCERPT, es.CONFIDENCE_SCORE,
                       sv.VERSION_ID, sv.CONTENT_HASH, sv.SANITISED_STATUS, sv.INJECTION_NOTES, sv.CAPTURED_AT,
                       s.SOURCE_REF, s.CONNECTOR_CODE, s.SOURCE_TYPE, s.TITLE, s.EXTERNAL_URI, s.TRUST_TIER
                  FROM DS_AI_CLAIM_EVIDENCE ce
                  JOIN DS_AI_EVIDENCE_SPAN es ON es.SPAN_ID = ce.SPAN_ID
                  JOIN DS_AI_SOURCE_VERSION sv ON sv.VERSION_ID = es.SOURCE_VERSION_ID
                  JOIN DS_AI_SOURCE s ON s.SOURCE_ID = sv.SOURCE_ID
                 WHERE ce.FACT_ID = :factId
                 ORDER BY ce.LINK_ID ASC""")
                .param("factId", factId)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("linkId", rs.getLong("LINK_ID"));
                    m.put("evidenceGrade", rs.getString("EVIDENCE_GRADE"));
                    m.put("stance", rs.getString("STANCE"));
                    m.put("spanId", rs.getLong("SPAN_ID"));
                    m.put("locator", rs.getString("LOCATOR"));
                    m.put("quotedExcerpt", rs.getString("QUOTED_EXCERPT"));
                    m.put("confidenceScore", rs.getDouble("CONFIDENCE_SCORE"));
                    m.put("contentHash", rs.getString("CONTENT_HASH"));
                    m.put("sanitisedStatus", rs.getString("SANITISED_STATUS"));
                    m.put("injectionNotes", rs.getString("INJECTION_NOTES"));
                    m.put("capturedAt", ts(rs.getTimestamp("CAPTURED_AT")));
                    m.put("sourceRef", rs.getString("SOURCE_REF"));
                    m.put("connectorCode", rs.getString("CONNECTOR_CODE"));
                    m.put("sourceType", rs.getString("SOURCE_TYPE"));
                    m.put("sourceTitle", rs.getString("TITLE"));
                    m.put("externalUri", rs.getString("EXTERNAL_URI"));
                    m.put("trustTier", rs.getString("TRUST_TIER"));
                    return m;
                }).list();
    }

    public int countPendingReviewTasks(String oppRef) {
        Integer n = jdbc.sql("""
                SELECT COUNT(*) FROM DS_AI_REVIEW_TASK
                 WHERE STATUS = 'PENDING'
                   AND (:oppRef IS NULL OR OPP_REF = :oppRef)""")
                .param("oppRef", oppRef)
                .query(Integer.class)
                .single();
        return n == null ? 0 : n;
    }

    private static Map<String, Object> reviewTaskRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("TASK_ID"));
        m.put("ref", rs.getString("TASK_REF"));
        m.put("jobId", rs.getLong("JOB_ID"));
        m.put("jobRef", rs.getString("JOB_REF"));
        m.put("factId", rs.getLong("FACT_ID"));
        m.put("factRef", rs.getString("FACT_REF"));
        m.put("agentCode", rs.getString("AGENT_CODE"));
        m.put("orgId", rs.getLong("ORG_ID"));
        m.put("oppRef", rs.getString("OPP_REF"));
        m.put("taskKind", rs.getString("TASK_KIND"));
        m.put("status", rs.getString("TASK_STATUS"));
        m.put("recommendedAction", rs.getString("RECOMMENDED_ACTION"));
        m.put("reviewNotes", rs.getString("REVIEW_NOTES"));
        m.put("reviewedBy", rs.getString("REVIEWED_BY"));
        m.put("reviewedAt", ts(rs.getTimestamp("REVIEWED_AT")));
        m.put("version", rs.getLong("TASK_VERSION"));
        m.put("createdAt", ts(rs.getTimestamp("CREATED_AT")));
        m.put("category", rs.getString("CATEGORY"));
        m.put("statement", rs.getString("STATEMENT"));
        m.put("factKind", rs.getString("FACT_KIND"));
        m.put("factStatus", rs.getString("FACT_STATUS"));
        m.put("factVersion", rs.getLong("FACT_VERSION"));
        m.put("visibility", rs.getString("VISIBILITY"));
        return m;
    }

    private static String truncate(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max);
    }

    private static String ts(Timestamp t) {
        return t == null ? null : t.toInstant().toString();
    }
}
