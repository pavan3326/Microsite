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
 * Persistence for Companion 03 AI Waves 3, 4, and 5 (V242–V244):
 * Multi-product RFP fitment, dependency stale tracking (KN-02), versioned derived artifacts (PUB-01),
 * freshness refresh policies, and usage/cost ledger.
 */
@Repository
public class AiWorkflowArtifactsDao {

    private final JdbcClient jdbc;

    public AiWorkflowArtifactsDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ------------------------------------------------------------------ Wave 3: Fitment & Dependencies (V242)

    public long insertFitment(String ref, long jobId, String oppRef, String productCode,
                              String reqCode, String reqText, String fitStatus,
                              String rationale, Long citationFactId, int sourceRevision) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_RFP_FITMENT
                  (FITMENT_REF, JOB_ID, OPP_REF, PRODUCT_CODE, REQUIREMENT_CODE, REQUIREMENT_TEXT,
                   FIT_STATUS, RATIONALE, CITATION_FACT_ID, SOURCE_REVISION, IS_STALE)
                VALUES
                  (:ref, :jobId, :oppRef, :prod, :reqCode, :reqText, :fit, :rat, :factId, :rev, 0)""")
                .param("ref", ref)
                .param("jobId", jobId)
                .param("oppRef", oppRef)
                .param("prod", productCode)
                .param("reqCode", reqCode)
                .param("reqText", truncate(reqText, 580))
                .param("fit", fitStatus)
                .param("rat", truncate(rationale, 780))
                .param("factId", citationFactId)
                .param("rev", sourceRevision)
                .update(kh, "FITMENT_ID");
        return kh.getKey().longValue();
    }

    public List<Map<String, Object>> listFitment(String oppRef) {
        return jdbc.sql("""
                SELECT * FROM DS_AI_RFP_FITMENT
                 WHERE (:oppRef IS NULL OR OPP_REF = :oppRef)
                   AND REVIEW_STATUS <> 'SUPERSEDED'
                 ORDER BY CREATED_AT DESC, FITMENT_ID DESC""")
                .param("oppRef", oppRef)
                .query((rs, n) -> fitmentRow(rs))
                .list();
    }

    public long insertDependency(String oppRef, String sourceType, String sourceId,
                                 String targetType, long targetId) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_DEPENDENCY_LINK
                  (OPP_REF, SOURCE_TYPE, SOURCE_ID, TARGET_TYPE, TARGET_ID, IS_STALE)
                VALUES
                  (:oppRef, :srcType, :srcId, :tgtType, :tgtId, 0)""")
                .param("oppRef", oppRef)
                .param("srcType", sourceType)
                .param("srcId", sourceId)
                .param("tgtType", targetType)
                .param("tgtId", targetId)
                .update(kh, "DEP_ID");
        return kh.getKey().longValue();
    }

    /** KN-02: Propagate staleness from an upstream fact, RFP revision, or product scope change. */
    public int markDependentsStale(String sourceType, String sourceId, String reason) {
        String safeReason = truncate(reason, 280);
        jdbc.sql("""
                UPDATE DS_AI_DEPENDENCY_LINK
                   SET IS_STALE = 1, STALE_REASON = :reason, MARKED_STALE_AT = CURRENT_TIMESTAMP
                 WHERE SOURCE_TYPE = :st AND SOURCE_ID = :sid""")
                .param("reason", safeReason)
                .param("st", sourceType)
                .param("sid", sourceId)
                .update();

        int fitUpdated = jdbc.sql("""
                UPDATE DS_AI_RFP_FITMENT
                   SET IS_STALE = 1, STALE_REASON = :reason, UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE FITMENT_ID IN (
                     SELECT TARGET_ID FROM DS_AI_DEPENDENCY_LINK
                      WHERE SOURCE_TYPE = :st AND SOURCE_ID = :sid AND TARGET_TYPE = 'FITMENT')""")
                .param("reason", safeReason)
                .param("st", sourceType)
                .param("sid", sourceId)
                .update();

        int artUpdated = jdbc.sql("""
                UPDATE DS_AI_DERIVED_ARTIFACT
                   SET IS_STALE = 1, STALE_REASON = :reason, UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE ARTIFACT_ID IN (
                     SELECT TARGET_ID FROM DS_AI_DEPENDENCY_LINK
                      WHERE SOURCE_TYPE = :st AND SOURCE_ID = :sid AND TARGET_TYPE = 'DERIVED_ARTIFACT')""")
                .param("reason", safeReason)
                .param("st", sourceType)
                .param("sid", sourceId)
                .update();

        return fitUpdated + artUpdated;
    }

    // ------------------------------------------------------------------ Wave 4: Derived Artifacts (V243)

    public int nextArtifactVersion(String oppRef, String artifactKind) {
        Integer max = jdbc.sql("""
                SELECT COALESCE(MAX(VERSION_NO), 0)
                  FROM DS_AI_DERIVED_ARTIFACT
                 WHERE OPP_REF = :oppRef AND ARTIFACT_KIND = :kind""")
                .param("oppRef", oppRef)
                .param("kind", artifactKind)
                .query(Integer.class)
                .single();
        return (max == null ? 0 : max) + 1;
    }

    public long insertArtifact(String ref, long jobId, String agentCode, String oppRef,
                               String artifactKind, String title, int versionNo,
                               String contentMd, String citationsJson, String createdBy) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_DERIVED_ARTIFACT
                  (ARTIFACT_REF, JOB_ID, AGENT_CODE, OPP_REF, ARTIFACT_KIND, TITLE, VERSION_NO,
                   CONTENT_MD, CITATIONS_JSON, VISIBILITY, APPROVAL_STATUS, IS_STALE, CREATED_BY)
                VALUES
                  (:ref, :jobId, :agent, :oppRef, :kind, :title, :ver,
                   :md, :cites, 'INTERNAL', 'DRAFT', 0, :by)""")
                .param("ref", ref)
                .param("jobId", jobId)
                .param("agent", agentCode)
                .param("oppRef", oppRef)
                .param("kind", artifactKind)
                .param("title", truncate(title, 230))
                .param("ver", versionNo)
                .param("md", contentMd)
                .param("cites", truncate(citationsJson, 1950))
                .param("by", createdBy)
                .update(kh, "ARTIFACT_ID");
        return kh.getKey().longValue();
    }

    public List<Map<String, Object>> listArtifacts(String oppRef) {
        return jdbc.sql("""
                SELECT * FROM DS_AI_DERIVED_ARTIFACT
                 WHERE (:oppRef IS NULL OR OPP_REF = :oppRef)
                 ORDER BY CREATED_AT DESC, ARTIFACT_ID DESC""")
                .param("oppRef", oppRef)
                .query((rs, n) -> artifactRow(rs))
                .list();
    }

    public Optional<Map<String, Object>> findArtifact(long artifactId) {
        return jdbc.sql("SELECT * FROM DS_AI_DERIVED_ARTIFACT WHERE ARTIFACT_ID = :id")
                .param("id", artifactId)
                .query((rs, n) -> artifactRow(rs))
                .optional();
    }

    public void approveArtifact(long artifactId, String actor) {
        jdbc.sql("""
                UPDATE DS_AI_DERIVED_ARTIFACT
                   SET APPROVAL_STATUS = 'APPROVED_INTERNAL',
                       APPROVED_BY = :by,
                       APPROVED_AT = CURRENT_TIMESTAMP,
                       UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE ARTIFACT_ID = :id""")
                .param("by", actor)
                .param("id", artifactId)
                .update();
    }

    public void publishArtifact(long artifactId, String actor) {
        jdbc.sql("""
                UPDATE DS_AI_DERIVED_ARTIFACT
                   SET APPROVAL_STATUS = 'PUBLISHED_TO_ROOM',
                       VISIBILITY = 'CLIENT_READY',
                       PUBLISHED_BY = :by,
                       PUBLISHED_AT = CURRENT_TIMESTAMP,
                       UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE ARTIFACT_ID = :id""")
                .param("by", actor)
                .param("id", artifactId)
                .update();
    }

    // ------------------------------------------------------------------ Wave 5: Policies & Usage Ledger (V244)

    public List<Map<String, Object>> listPolicies() {
        return jdbc.sql("SELECT * FROM DS_AI_REFRESH_POLICY ORDER BY CADENCE_DAYS ASC, POLICY_CODE ASC")
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("code", rs.getString("POLICY_CODE"));
                    m.put("displayName", rs.getString("DISPLAY_NAME"));
                    m.put("agentCode", rs.getString("AGENT_CODE"));
                    m.put("cadenceDays", rs.getInt("CADENCE_DAYS"));
                    m.put("enabled", rs.getInt("ENABLED") == 1);
                    m.put("lastRunAt", ts(rs.getTimestamp("LAST_RUN_AT")));
                    m.put("nextDueAt", ts(rs.getTimestamp("NEXT_DUE_AT")));
                    m.put("updatedBy", rs.getString("UPDATED_BY"));
                    return m;
                }).list();
    }

    public int togglePolicy(String policyCode, boolean enabled, String actor) {
        return jdbc.sql("""
                UPDATE DS_AI_REFRESH_POLICY
                   SET ENABLED = :en, UPDATED_BY = :by, UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE POLICY_CODE = :code""")
                .param("en", enabled ? 1 : 0)
                .param("by", actor)
                .param("code", policyCode)
                .update();
    }

    public void insertUsage(long jobId, String agentCode, String oppRef,
                            String providerCode, String modelLabel, int unitsUsed, double estimatedCostUsd) {
        jdbc.sql("""
                INSERT INTO DS_AI_USAGE_LEDGER
                  (JOB_ID, AGENT_CODE, OPP_REF, PROVIDER_CODE, MODEL_LABEL, UNITS_USED, ESTIMATED_COST_USD)
                VALUES
                  (:jobId, :agent, :oppRef, :prov, :model, :units, :cost)""")
                .param("jobId", jobId)
                .param("agent", agentCode)
                .param("oppRef", oppRef)
                .param("prov", providerCode)
                .param("model", modelLabel)
                .param("units", unitsUsed)
                .param("cost", estimatedCostUsd)
                .update();
    }

    public Map<String, Object> opsMetrics() {
        Integer totalJobs = jdbc.sql("SELECT COUNT(*) FROM DS_AI_JOB").query(Integer.class).single();
        Integer activeJobs = jdbc.sql("SELECT COUNT(*) FROM DS_AI_JOB WHERE STATUS IN ('QUEUED','RUNNING','WAITING_INPUT')").query(Integer.class).single();
        Integer failedOrPartial = jdbc.sql("SELECT COUNT(*) FROM DS_AI_JOB WHERE STATUS IN ('FAILED','PARTIAL')").query(Integer.class).single();
        Integer pendingReviews = jdbc.sql("SELECT COUNT(*) FROM DS_AI_REVIEW_TASK WHERE STATUS = 'PENDING'").query(Integer.class).single();
        Integer staleFitments = jdbc.sql("SELECT COUNT(*) FROM DS_AI_RFP_FITMENT WHERE IS_STALE = 1").query(Integer.class).single();
        Integer staleArtifacts = jdbc.sql("SELECT COUNT(*) FROM DS_AI_DERIVED_ARTIFACT WHERE IS_STALE = 1").query(Integer.class).single();
        Integer totalUnits = jdbc.sql("SELECT COALESCE(SUM(UNITS_USED), 0) FROM DS_AI_USAGE_LEDGER").query(Integer.class).single();
        Double totalCost = jdbc.sql("SELECT COALESCE(SUM(ESTIMATED_COST_USD), 0) FROM DS_AI_USAGE_LEDGER").query(Double.class).single();

        Map<String, Object> m = new LinkedHashMap<>();
        m.put("totalJobs", totalJobs == null ? 0 : totalJobs);
        m.put("activeJobs", activeJobs == null ? 0 : activeJobs);
        m.put("failedOrPartialJobs", failedOrPartial == null ? 0 : failedOrPartial);
        m.put("pendingReviews", pendingReviews == null ? 0 : pendingReviews);
        m.put("staleFitments", staleFitments == null ? 0 : staleFitments);
        m.put("staleArtifacts", staleArtifacts == null ? 0 : staleArtifacts);
        m.put("totalUnitsUsed", totalUnits == null ? 0 : totalUnits);
        m.put("estimatedCostUsd", totalCost == null ? 0.0 : totalCost);
        return m;
    }

    // ------------------------------------------------------------------ Row Mappers

    private static Map<String, Object> fitmentRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("FITMENT_ID"));
        m.put("ref", rs.getString("FITMENT_REF"));
        m.put("jobId", rs.getLong("JOB_ID"));
        m.put("oppRef", rs.getString("OPP_REF"));
        m.put("productCode", rs.getString("PRODUCT_CODE"));
        m.put("requirementCode", rs.getString("REQUIREMENT_CODE"));
        m.put("requirementText", rs.getString("REQUIREMENT_TEXT"));
        m.put("fitStatus", rs.getString("FIT_STATUS"));
        m.put("rationale", rs.getString("RATIONALE"));
        Object fid = rs.getObject("CITATION_FACT_ID");
        m.put("citationFactId", fid == null ? null : ((Number) fid).longValue());
        m.put("sourceRevision", rs.getInt("SOURCE_REVISION"));
        m.put("stale", rs.getInt("IS_STALE") == 1);
        m.put("staleReason", rs.getString("STALE_REASON"));
        m.put("createdAt", ts(rs.getTimestamp("CREATED_AT")));
        // 12-Dec-2026 (feat/ai-usecases-delivery, A08 / V264): provenance and review columns of the A08 use case.
        // Rows from before V264 carry nulls here and REVIEW_STATUS 'PROPOSED' by default.
        Object runId = rs.getObject("RUN_ID");
        m.put("runId", runId == null ? null : ((Number) runId).longValue());
        m.put("fitClass", rs.getString("FIT_CLASS"));
        m.put("sourceTable", rs.getString("SOURCE_TABLE"));
        m.put("sourceId", rs.getString("SOURCE_ID"));
        m.put("sourceLocator", rs.getString("SOURCE_LOCATOR"));
        m.put("evidenceRefs", rs.getString("EVIDENCE_REFS"));
        m.put("reviewStatus", rs.getString("REVIEW_STATUS"));
        m.put("executionMode", rs.getString("EXECUTION_MODE"));
        return m;
    }

    private static Map<String, Object> artifactRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("ARTIFACT_ID"));
        m.put("ref", rs.getString("ARTIFACT_REF"));
        m.put("jobId", rs.getLong("JOB_ID"));
        m.put("agentCode", rs.getString("AGENT_CODE"));
        m.put("oppRef", rs.getString("OPP_REF"));
        m.put("artifactKind", rs.getString("ARTIFACT_KIND"));
        m.put("title", rs.getString("TITLE"));
        m.put("versionNo", rs.getInt("VERSION_NO"));
        m.put("contentMd", rs.getString("CONTENT_MD"));
        m.put("citationsJson", rs.getString("CITATIONS_JSON"));
        m.put("visibility", rs.getString("VISIBILITY"));
        m.put("approvalStatus", rs.getString("APPROVAL_STATUS"));
        m.put("stale", rs.getInt("IS_STALE") == 1);
        m.put("staleReason", rs.getString("STALE_REASON"));
        m.put("approvedBy", rs.getString("APPROVED_BY"));
        m.put("approvedAt", ts(rs.getTimestamp("APPROVED_AT")));
        m.put("publishedBy", rs.getString("PUBLISHED_BY"));
        m.put("publishedAt", ts(rs.getTimestamp("PUBLISHED_AT")));
        m.put("createdBy", rs.getString("CREATED_BY"));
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
