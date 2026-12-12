package com.intellect.dealstudio.ai.usecase.rfp;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

/**
 * A07 output store: DS_AI_RFP_CANDIDATE (V260). AI use-case framework, 11-Dec-2026.
 * Shape follows AiWorkflowArtifactsDao. One row per imported RFP row per A07 run, linked to the source
 * DS_BID_IMPORT_ROW by id and locator.
 */
@Repository
public class RfpCandidateDao {

    private final JdbcClient jdbc;

    public RfpCandidateDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public record NewCandidate(String ref, long runId, long jobId, long bidId, long importId, long importRowId,
                               Long rowKey, String locator, String requirementCode, String sectionCode,
                               String priority, String rawText, String categoryCodes, String productCodes,
                               String suggestedOwner, String extractionStatus, boolean compound, String rationale,
                               String reviewStatus, String executionMode) {}

    /** A newer A07 run on the same import supersedes the open proposals of earlier runs (no duplicates). */
    public int supersedeOpen(long bidId, long importId) {
        return jdbc.sql("""
                UPDATE DS_AI_RFP_CANDIDATE SET REVIEW_STATUS = 'SUPERSEDED', UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE BID_ID = :b AND IMPORT_ID = :i AND REVIEW_STATUS IN ('PROPOSED', 'TRIAGE')""")
                .param("b", bidId).param("i", importId).update();
    }

    public long insert(NewCandidate c) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_RFP_CANDIDATE
                  (CANDIDATE_REF, RUN_ID, JOB_ID, BID_ID, IMPORT_ID, IMPORT_ROW_ID, ROW_KEY, SOURCE_LOCATOR,
                   REQUIREMENT_CODE, SECTION_CODE, PRIORITY, RAW_TEXT, CATEGORY_CODES, PRODUCT_CODES, SUGGESTED_OWNER,
                   EXTRACTION_STATUS, IS_COMPOUND, RATIONALE, REVIEW_STATUS, EXECUTION_MODE)
                VALUES
                  (:ref, :run, :job, :bid, :imp, :row, :rk, :loc, :code, :sec, :pri, :txt, :cats, :prods, :own,
                   :ext, :comp, :rat, :rev, :mode)""")
                .param("ref", c.ref()).param("run", c.runId()).param("job", c.jobId()).param("bid", c.bidId())
                .param("imp", c.importId()).param("row", c.importRowId()).param("rk", c.rowKey())
                .param("loc", truncate(c.locator(), 400)).param("code", truncate(c.requirementCode(), 1000))
                .param("sec", truncate(c.sectionCode(), 20)).param("pri", truncate(c.priority(), 1000))
                .param("txt", c.rawText()).param("cats", truncate(c.categoryCodes(), 400))
                .param("prods", truncate(c.productCodes(), 400)).param("own", c.suggestedOwner())
                .param("ext", c.extractionStatus()).param("comp", c.compound() ? 1 : 0)
                .param("rat", truncate(c.rationale(), 1000)).param("rev", c.reviewStatus()).param("mode", c.executionMode())
                .update(kh, "CANDIDATE_ID");
        return kh.getKey().longValue();
    }

    /** Candidates of a bid (optionally one import), newest run first; SUPERSEDED hidden unless asked. */
    public List<Map<String, Object>> list(long bidId, Long importId, boolean includeSuperseded) {
        return jdbc.sql("""
                SELECT * FROM DS_AI_RFP_CANDIDATE
                 WHERE BID_ID = :b AND (:i IS NULL OR IMPORT_ID = :i)
                   AND (:all = 1 OR REVIEW_STATUS <> 'SUPERSEDED')
                 ORDER BY RUN_ID DESC, CANDIDATE_ID""")
                .param("b", bidId).param("i", importId).param("all", includeSuperseded ? 1 : 0)
                .query((rs, n) -> row(rs)).list();
    }

    public List<Map<String, Object>> forRun(long runId) {
        return jdbc.sql("SELECT * FROM DS_AI_RFP_CANDIDATE WHERE RUN_ID = :r ORDER BY CANDIDATE_ID")
                .param("r", runId).query((rs, n) -> row(rs)).list();
    }

    private static Map<String, Object> row(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("CANDIDATE_ID"));
        m.put("ref", rs.getString("CANDIDATE_REF"));
        m.put("runId", rs.getLong("RUN_ID"));
        m.put("jobId", rs.getLong("JOB_ID"));
        m.put("bidId", rs.getLong("BID_ID"));
        m.put("importId", rs.getLong("IMPORT_ID"));
        m.put("importRowId", rs.getLong("IMPORT_ROW_ID"));
        Object rk = rs.getObject("ROW_KEY");
        m.put("rowKey", rk == null ? null : ((Number) rk).longValue());
        m.put("sourceLocator", rs.getString("SOURCE_LOCATOR"));
        m.put("requirementCode", rs.getString("REQUIREMENT_CODE"));
        m.put("sectionCode", rs.getString("SECTION_CODE"));
        m.put("priority", rs.getString("PRIORITY"));
        m.put("rawText", rs.getString("RAW_TEXT"));
        String cats = rs.getString("CATEGORY_CODES");
        m.put("categories", cats == null || cats.isBlank() ? List.of() : List.of(cats.split(",")));
        String prods = rs.getString("PRODUCT_CODES");
        m.put("products", prods == null || prods.isBlank() ? List.of() : List.of(prods.split(",")));
        m.put("suggestedOwnerRole", rs.getString("SUGGESTED_OWNER"));
        m.put("extractionStatus", rs.getString("EXTRACTION_STATUS"));
        m.put("compound", rs.getInt("IS_COMPOUND") == 1);
        m.put("rationale", rs.getString("RATIONALE"));
        m.put("reviewStatus", rs.getString("REVIEW_STATUS"));
        m.put("executionMode", rs.getString("EXECUTION_MODE"));
        m.put("createdAt", ts(rs.getTimestamp("CREATED_AT")));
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
