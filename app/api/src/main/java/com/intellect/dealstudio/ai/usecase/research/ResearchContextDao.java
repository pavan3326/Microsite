package com.intellect.dealstudio.ai.usecase.research;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Queries for the research use cases A01-A06 and A10 (AI use-case framework, research wave, 12-Dec-2026).
 *
 * Kept apart from the framework's UseCaseContextDao so the research work does not edit a shared file. Shape follows
 * SpineDao (JdbcClient, Map rows). Two kinds of statement:
 *   - READ: the pursuit record fields the PURSUIT_PROFILE and COMPETITORS context sources need. SpineDao's
 *     opportunitySummary does not expose them. Commercial fields (revenue, bid commercial notes) and the owner are
 *     deliberately NOT read: spec v0.2 BR-08 (no sensitive data to a model) and section 01 isolation.
 *   - SUPERSEDE: earlier OPEN proposals of the same use case on the same organisation / opportunity are marked
 *     SUPERSEDED before a re-run writes new ones (framework guide section 3.4 "be idempotent per input"; spec
 *     section 02 review states "draft, in review, approved, rejected, superseded"). Approved (VERIFIED) facts and
 *     approved artifacts are never touched: a re-run cannot undo a human decision (BR-04, BR-05).
 */
@Repository
public class ResearchContextDao {

    private final JdbcClient jdbc;

    public ResearchContextDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Pursuit context of one opportunity (DS_PUR_OPPORTUNITY, V170). No revenue, commercial notes or owner. */
    public Optional<Map<String, Object>> pursuitProfile(String oppRef) {
        return jdbc.sql("""
                SELECT OPP_REF, BUSINESS_UNIT, LINE_OF_BUSINESS, LEAD_CATEGORY, DEAL_TYPE, STAGE, OUTCOME,
                       PAIN_POINTS, COMPETITOR, CLOSE_COMPETITOR, BID_WIN_THEMES, BID_COMPETITIVE_EDGE, EST_CLOSE_DATE
                  FROM DS_PUR_OPPORTUNITY WHERE OPP_REF = :ref""")
                .param("ref", oppRef).query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("oppRef", rs.getString("OPP_REF"));
                    m.put("businessUnit", rs.getString("BUSINESS_UNIT"));
                    m.put("lineOfBusiness", rs.getString("LINE_OF_BUSINESS"));
                    m.put("leadCategory", rs.getString("LEAD_CATEGORY"));
                    m.put("dealType", rs.getString("DEAL_TYPE"));
                    m.put("stage", rs.getString("STAGE"));
                    m.put("outcome", rs.getString("OUTCOME"));
                    m.put("painPoints", rs.getString("PAIN_POINTS"));
                    m.put("competitor", rs.getString("COMPETITOR"));
                    m.put("closeCompetitor", rs.getString("CLOSE_COMPETITOR"));
                    m.put("winThemes", rs.getString("BID_WIN_THEMES"));
                    m.put("competitiveEdge", rs.getString("BID_COMPETITIVE_EDGE"));
                    m.put("estCloseDate", rs.getString("EST_CLOSE_DATE"));
                    return m;
                }).optional();
    }

    /**
     * Marks the PENDING review tasks and SUGGESTED facts written by earlier runs of one research use case as
     * SUPERSEDED. A fact belongs to a use case through its SOURCE_REF: "AI-UC:<code>:<run>" for runner-written facts,
     * and the legacy "AI-JOB:<jobType>:<oppRef>" tag of the templated engine this work replaces (so the old canned
     * statement leaves the review queue the first time the real use case runs).
     *
     * @return number of facts superseded
     */
    public int supersedeOpenFacts(String useCaseCode, String legacyJobType, long orgId, String oppRef, String actor) {
        String ucTag = "AI-UC:" + useCaseCode + ":%";
        String legacyTag = oppRef == null ? "-" : "AI-JOB:" + legacyJobType + ":" + oppRef;
        // A01-A10 research wave: the trailing space matters. The text block that follows the scope fragment has its
        // leading indentation stripped as incidental whitespace, so without it ":opp" ran into "AND" (":oppAND").
        String scope = (oppRef == null ? "f.OPP_REF IS NULL" : "f.OPP_REF = :opp") + " ";
        var tasks = jdbc.sql("""
                UPDATE DS_AI_REVIEW_TASK
                   SET STATUS = 'SUPERSEDED', REVIEW_NOTES = 'Superseded by a newer run of the same AI use case.',
                       VERSION_NO = VERSION_NO + 1, UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE STATUS = 'PENDING'
                   AND FACT_ID IN (SELECT f.FACT_ID FROM DS_KNW_FACT f
                                    WHERE f.ORG_ID = :org AND\s""" + scope + """
                                      AND f.STATUS = 'SUGGESTED'
                                      AND (f.SOURCE_REF LIKE :uc OR f.SOURCE_REF = :legacy))""")
                .param("org", orgId).param("uc", ucTag).param("legacy", legacyTag);
        if (oppRef != null) tasks = tasks.param("opp", oppRef);
        tasks.update();
        var facts = jdbc.sql("""
                UPDATE DS_KNW_FACT f
                   SET STATUS = 'SUPERSEDED', VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE f.ORG_ID = :org AND\s""" + scope + """
                   AND f.STATUS = 'SUGGESTED'
                   AND (f.SOURCE_REF LIKE :uc OR f.SOURCE_REF = :legacy)""")
                .param("org", orgId).param("uc", ucTag).param("legacy", legacyTag).param("by", actor);
        if (oppRef != null) facts = facts.param("opp", oppRef);
        return facts.update();
    }

    /** Earlier DRAFT versions of one derived artifact kind on an opportunity become SUPERSEDED (approved ones stay). */
    public int supersedeDraftArtifacts(String oppRef, String artifactKind) {
        return jdbc.sql("""
                UPDATE DS_AI_DERIVED_ARTIFACT
                   SET APPROVAL_STATUS = 'SUPERSEDED', UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE OPP_REF = :opp AND ARTIFACT_KIND = :kind AND APPROVAL_STATUS = 'DRAFT'""")
                .param("opp", oppRef).param("kind", artifactKind).update();
    }
}
