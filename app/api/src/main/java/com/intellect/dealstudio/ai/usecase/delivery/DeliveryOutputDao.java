package com.intellect.dealstudio.ai.usecase.delivery;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

/**
 * Output store for the delivery use cases (branch feat/ai-usecases-delivery, 12-Dec-2026). Writes into the SAME
 * tables the templated Wave 3-5 code wrote to - DS_AI_RFP_FITMENT (A08) and DS_AI_DERIVED_ARTIFACT (A09, A11, A12,
 * A13) - so the bid workbench, the AI activity panel and the PUB-01 approve / publish gate keep working, now with the
 * V264 provenance columns (run, source row, evidence refs, execution mode, review status).
 *
 * Spec v0.2 section 01 "runtime cannot write directly to canonical data" / BR-04: everything here is a PROPOSAL
 * (fitment PROPOSED, artifact DRAFT). Re-runs supersede open proposals instead of duplicating them (section 02).
 * Shape follows AiWorkflowArtifactsDao and RfpCandidateDao.
 */
@Repository
public class DeliveryOutputDao {

    private final JdbcClient jdbc;

    public DeliveryOutputDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public record NewFitment(String ref, long jobId, long runId, String oppRef, String productCode, String lineRef,
                             String requirementText, String fitStatus, String fitClass, String rationale,
                             int sourceRevision, String sourceTable, long sourceId, String locator, String evidenceRefs,
                             String detailJson, String executionMode) {}

    /** A new A08 run supersedes every open PROPOSED fitment of the opportunity (including legacy template rows). */
    public int supersedeOpenFitment(String oppRef) {
        return jdbc.sql("""
                UPDATE DS_AI_RFP_FITMENT SET REVIEW_STATUS = 'SUPERSEDED', UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE OPP_REF = :o AND REVIEW_STATUS = 'PROPOSED'""")
                .param("o", oppRef).update();
    }

    public long insertFitment(NewFitment f) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_RFP_FITMENT
                  (FITMENT_REF, JOB_ID, OPP_REF, PRODUCT_CODE, REQUIREMENT_CODE, REQUIREMENT_TEXT, FIT_STATUS, RATIONALE,
                   CITATION_FACT_ID, SOURCE_REVISION, IS_STALE, RUN_ID, SOURCE_TABLE, SOURCE_ID, SOURCE_LOCATOR, FIT_CLASS,
                   EVIDENCE_REFS, DETAIL_JSON, REVIEW_STATUS, EXECUTION_MODE)
                VALUES
                  (:ref, :job, :opp, :prod, :code, :txt, :fit, :rat, NULL, :rev, 0, :run, :st, :sid, :loc, :cls,
                   :ev, :detail, 'PROPOSED', :mode)""")
                .param("ref", f.ref()).param("job", f.jobId()).param("opp", f.oppRef())
                .param("prod", clip(f.productCode(), 60)).param("code", clip(f.lineRef(), 40))
                .param("txt", clip(f.requirementText() == null || f.requirementText().isBlank() ? "(empty requirement line)" : f.requirementText(), 580))
                .param("fit", f.fitStatus()).param("rat", clip(f.rationale(), 780)).param("rev", f.sourceRevision())
                .param("run", f.runId()).param("st", f.sourceTable()).param("sid", f.sourceId())
                .param("loc", clip(f.locator(), 400)).param("cls", f.fitClass()).param("ev", clip(f.evidenceRefs(), 2000))
                .param("detail", f.detailJson()).param("mode", f.executionMode())
                .update(kh, "FITMENT_ID");
        return kh.getKey().longValue();
    }

    public List<Map<String, Object>> fitmentForRun(long runId) {
        return jdbc.sql("""
                SELECT FITMENT_ID, FITMENT_REF, OPP_REF, PRODUCT_CODE, REQUIREMENT_CODE, REQUIREMENT_TEXT, FIT_STATUS,
                       FIT_CLASS, RATIONALE, SOURCE_TABLE, SOURCE_ID, SOURCE_LOCATOR, EVIDENCE_REFS, DETAIL_JSON,
                       REVIEW_STATUS, EXECUTION_MODE
                  FROM DS_AI_RFP_FITMENT WHERE RUN_ID = :r ORDER BY FITMENT_ID""")
                .param("r", runId).query((rs, n) -> fitment(rs)).list();
    }

    /** A new run of the same agent supersedes the opportunity's open DRAFT of that kind (approved ones stay). */
    public int supersedeDraftArtifacts(String oppRef, String kind) {
        return jdbc.sql("""
                UPDATE DS_AI_DERIVED_ARTIFACT SET APPROVAL_STATUS = 'SUPERSEDED', UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE OPP_REF = :o AND ARTIFACT_KIND = :k AND APPROVAL_STATUS = 'DRAFT'""")
                .param("o", oppRef).param("k", kind).update();
    }

    public int nextArtifactVersion(String oppRef, String kind) {
        Integer max = jdbc.sql("SELECT COALESCE(MAX(VERSION_NO), 0) FROM DS_AI_DERIVED_ARTIFACT WHERE OPP_REF = :o AND ARTIFACT_KIND = :k")
                .param("o", oppRef).param("k", kind).query(Integer.class).single();
        return (max == null ? 0 : max) + 1;
    }

    public record NewArtifact(String ref, long jobId, long runId, String agentCode, String oppRef, String kind,
                              String title, String contentMd, String citationsJson, String evidenceRefsJson,
                              String createdBy, String executionMode) {}

    public long insertArtifact(NewArtifact a) {
        int version = nextArtifactVersion(a.oppRef(), a.kind());
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_DERIVED_ARTIFACT
                  (ARTIFACT_REF, JOB_ID, AGENT_CODE, OPP_REF, ARTIFACT_KIND, TITLE, VERSION_NO, CONTENT_MD, CITATIONS_JSON,
                   VISIBILITY, APPROVAL_STATUS, IS_STALE, CREATED_BY, RUN_ID, EXECUTION_MODE, EVIDENCE_REFS_JSON)
                VALUES
                  (:ref, :job, :agent, :opp, :kind, :title, :ver, :md, :cites, 'INTERNAL', 'DRAFT', 0, :by, :run, :mode, :ev)""")
                .param("ref", a.ref()).param("job", a.jobId()).param("agent", a.agentCode()).param("opp", a.oppRef())
                .param("kind", a.kind()).param("title", clip(a.title(), 230)).param("ver", version)
                .param("md", a.contentMd()).param("cites", a.citationsJson()).param("by", clip(a.createdBy(), 80))
                .param("run", a.runId()).param("mode", a.executionMode()).param("ev", a.evidenceRefsJson())
                .update(kh, "ARTIFACT_ID");
        return kh.getKey().longValue();
    }

    public List<Map<String, Object>> artifactsForRun(long runId) {
        return jdbc.sql("""
                SELECT ARTIFACT_ID, ARTIFACT_REF, AGENT_CODE, OPP_REF, ARTIFACT_KIND, TITLE, VERSION_NO, CONTENT_MD,
                       CITATIONS_JSON, EVIDENCE_REFS_JSON, VISIBILITY, APPROVAL_STATUS, EXECUTION_MODE
                  FROM DS_AI_DERIVED_ARTIFACT WHERE RUN_ID = :r ORDER BY ARTIFACT_ID""")
                .param("r", runId).query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getLong("ARTIFACT_ID"));
                    m.put("ref", rs.getString("ARTIFACT_REF"));
                    m.put("agentCode", rs.getString("AGENT_CODE"));
                    m.put("oppRef", rs.getString("OPP_REF"));
                    m.put("kind", rs.getString("ARTIFACT_KIND"));
                    m.put("title", rs.getString("TITLE"));
                    m.put("version", rs.getInt("VERSION_NO"));
                    m.put("contentMd", rs.getString("CONTENT_MD"));
                    m.put("citationsJson", rs.getString("CITATIONS_JSON"));
                    m.put("evidenceRefsJson", rs.getString("EVIDENCE_REFS_JSON"));
                    m.put("visibility", rs.getString("VISIBILITY"));
                    m.put("approvalStatus", rs.getString("APPROVAL_STATUS"));
                    m.put("executionMode", rs.getString("EXECUTION_MODE"));
                    return m;
                }).list();
    }

    private static Map<String, Object> fitment(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("FITMENT_ID"));
        m.put("ref", rs.getString("FITMENT_REF"));
        m.put("oppRef", rs.getString("OPP_REF"));
        m.put("productCode", rs.getString("PRODUCT_CODE"));
        m.put("lineRef", rs.getString("REQUIREMENT_CODE"));
        m.put("requirementText", rs.getString("REQUIREMENT_TEXT"));
        m.put("fitStatus", rs.getString("FIT_STATUS"));
        m.put("fitClass", rs.getString("FIT_CLASS"));
        m.put("rationale", rs.getString("RATIONALE"));
        m.put("sourceTable", rs.getString("SOURCE_TABLE"));
        m.put("sourceId", rs.getObject("SOURCE_ID") == null ? null : rs.getLong("SOURCE_ID"));
        m.put("sourceLocator", rs.getString("SOURCE_LOCATOR"));
        m.put("evidenceRefs", rs.getString("EVIDENCE_REFS"));
        m.put("detailJson", rs.getString("DETAIL_JSON"));
        m.put("reviewStatus", rs.getString("REVIEW_STATUS"));
        m.put("executionMode", rs.getString("EXECUTION_MODE"));
        return m;
    }

    static String clip(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max);
    }
}
