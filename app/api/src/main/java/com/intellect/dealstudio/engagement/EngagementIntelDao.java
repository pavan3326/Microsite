package com.intellect.dealstudio.engagement;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

/**
 * Persistence for Companion 04: Engagement & Relationship Intelligence (V246).
 */
@Repository
public class EngagementIntelDao {

    private final JdbcClient jdbc;

    public EngagementIntelDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> listTypes() {
        return jdbc.sql("""
                SELECT TYPE_CODE, CATEGORY, DISPLAY_NAME, DEFAULT_TEAM, ACTIVE, SORT_ORDER
                  FROM DS_ENG_TYPE_CONFIG
                 WHERE ACTIVE = 1
                 ORDER BY SORT_ORDER ASC, TYPE_CODE ASC""")
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("code", rs.getString("TYPE_CODE"));
                    m.put("category", rs.getString("CATEGORY"));
                    m.put("displayName", rs.getString("DISPLAY_NAME"));
                    m.put("defaultTeam", rs.getString("DEFAULT_TEAM"));
                    return m;
                }).list();
    }

    public Optional<Map<String, Object>> findType(String typeCode) {
        return jdbc.sql("SELECT TYPE_CODE, CATEGORY, DISPLAY_NAME, DEFAULT_TEAM FROM DS_ENG_TYPE_CONFIG WHERE TYPE_CODE = :c")
                .param("c", typeCode)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("code", rs.getString("TYPE_CODE"));
                    m.put("category", rs.getString("CATEGORY"));
                    m.put("displayName", rs.getString("DISPLAY_NAME"));
                    m.put("defaultTeam", rs.getString("DEFAULT_TEAM"));
                    return m;
                }).optional();
    }

    public long insertEngagement(
            String ref, long orgId, String typeCode, String title, String description,
            String objective, String agenda, String status, String ownerTeam, String ownerLogin,
            Instant originalPlannedAt, Instant currentPlannedAt, Instant actualAt, Instant completedAt,
            String channel, String confidentiality, String sourceType, String externalSourceId,
            String notesOrTranscript, String demoModules, String customerFeedback, String actor) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_ENG_RECORD
                  (ENG_REF, ORG_ID, TYPE_CODE, TITLE, DESCRIPTION, OBJECTIVE, AGENDA, STATUS,
                   OWNER_TEAM, OWNER_LOGIN, ORIGINAL_PLANNED_AT, CURRENT_PLANNED_AT, ACTUAL_AT, COMPLETED_AT,
                   CHANNEL, CONFIDENTIALITY, SOURCE_TYPE, EXTERNAL_SOURCE_ID, NOTES_OR_TRANSCRIPT,
                   DEMO_MODULES, CUSTOMER_FEEDBACK, AI_ANALYSIS_STATUS, CREATED_BY, UPDATED_BY)
                VALUES
                  (:ref, :orgId, :type, :title, :desc, :obj, :agenda, :status,
                   :team, :owner, :origPlan, :currPlan, :actual, :comp,
                   :chan, :conf, :srcType, :extId, :notes,
                   :modules, :fb, 'NOT_RUN', :by, :by)""")
                .param("ref", ref)
                .param("orgId", orgId)
                .param("type", typeCode)
                .param("title", truncate(title, 230))
                .param("desc", truncate(description, 1950))
                .param("obj", truncate(objective, 580))
                .param("agenda", truncate(agenda, 980))
                .param("status", status)
                .param("team", ownerTeam)
                .param("owner", ownerLogin)
                .param("origPlan", toTs(originalPlannedAt))
                .param("currPlan", toTs(currentPlannedAt))
                .param("actual", toTs(actualAt))
                .param("comp", toTs(completedAt))
                .param("chan", channel)
                .param("conf", confidentiality)
                .param("srcType", sourceType)
                .param("extId", truncate(externalSourceId, 115))
                .param("notes", notesOrTranscript)
                .param("modules", truncate(demoModules, 580))
                .param("fb", truncate(customerFeedback, 980))
                .param("by", actor)
                .update(kh, "ENG_ID");
        return kh.getKey().longValue();
    }

    public Optional<Map<String, Object>> findById(long engId) {
        return jdbc.sql("""
                SELECT e.*, t.CATEGORY AS TYPE_CATEGORY, t.DISPLAY_NAME AS TYPE_LABEL,
                       o.ORG_REF, o.DISPLAY_NAME AS ORG_NAME
                  FROM DS_ENG_RECORD e
                  JOIN DS_ENG_TYPE_CONFIG t ON t.TYPE_CODE = e.TYPE_CODE
                  JOIN DS_ORG_ORGANISATION o ON o.ORG_ID = e.ORG_ID
                 WHERE e.ENG_ID = :id""")
                .param("id", engId)
                .query((rs, n) -> engRow(rs))
                .optional();
    }

    public List<Map<String, Object>> listFiltered(
            String oppRef, Long orgId, Long contactId, String typeCode,
            String team, String status, String search) {
        String like = (search == null || search.isBlank()) ? null : "%" + search.trim().toLowerCase() + "%";
        return jdbc.sql("""
                SELECT DISTINCT e.*, t.CATEGORY AS TYPE_CATEGORY, t.DISPLAY_NAME AS TYPE_LABEL,
                       o.ORG_REF, o.DISPLAY_NAME AS ORG_NAME
                  FROM DS_ENG_RECORD e
                  JOIN DS_ENG_TYPE_CONFIG t ON t.TYPE_CODE = e.TYPE_CODE
                  JOIN DS_ORG_ORGANISATION o ON o.ORG_ID = e.ORG_ID
                  LEFT JOIN DS_ENG_OPPORTUNITY eo ON eo.ENG_ID = e.ENG_ID
                  LEFT JOIN DS_ENG_STAKEHOLDER es ON es.ENG_ID = e.ENG_ID
                 WHERE (:oppRef IS NULL OR eo.OPP_REF = :oppRef)
                   AND (:orgId IS NULL OR e.ORG_ID = :orgId)
                   AND (:contactId IS NULL OR es.CONTACT_ID = :contactId)
                   AND (:typeCode IS NULL OR e.TYPE_CODE = :typeCode)
                   AND (:team IS NULL OR e.OWNER_TEAM = :team)
                   AND (:status IS NULL OR e.STATUS = :status)
                   AND (:q IS NULL OR LOWER(e.TITLE) LIKE :q OR LOWER(COALESCE(e.DESCRIPTION, '')) LIKE :q OR LOWER(t.DISPLAY_NAME) LIKE :q)
                 ORDER BY COALESCE(e.ACTUAL_AT, e.CURRENT_PLANNED_AT, e.CREATED_AT) DESC, e.ENG_ID DESC""")
                .param("oppRef", oppRef)
                .param("orgId", orgId)
                .param("contactId", contactId)
                .param("typeCode", typeCode)
                .param("team", team)
                .param("status", status)
                .param("q", like)
                .query((rs, n) -> engRow(rs))
                .list();
    }

    public List<Map<String, Object>> listClientShareable(String oppRef) {
        return jdbc.sql("""
                SELECT e.*, t.CATEGORY AS TYPE_CATEGORY, t.DISPLAY_NAME AS TYPE_LABEL,
                       o.ORG_REF, o.DISPLAY_NAME AS ORG_NAME
                  FROM DS_ENG_RECORD e
                  JOIN DS_ENG_TYPE_CONFIG t ON t.TYPE_CODE = e.TYPE_CODE
                  JOIN DS_ORG_ORGANISATION o ON o.ORG_ID = e.ORG_ID
                  JOIN DS_ENG_OPPORTUNITY eo ON eo.ENG_ID = e.ENG_ID
                 WHERE eo.OPP_REF = :oppRef
                   AND e.CONFIDENTIALITY = 'CLIENT_SHAREABLE'
                   AND e.STATUS <> 'DRAFT'
                 ORDER BY COALESCE(e.ACTUAL_AT, e.CURRENT_PLANNED_AT, e.CREATED_AT) ASC""")
                .param("oppRef", oppRef)
                .query((rs, n) -> engRow(rs))
                .list();
    }

    public int reschedule(long engId, long expectedVersion, Instant newPlannedAt, String actor) {
        return jdbc.sql("""
                UPDATE DS_ENG_RECORD
                   SET ORIGINAL_PLANNED_AT = COALESCE(ORIGINAL_PLANNED_AT, CURRENT_PLANNED_AT),
                       CURRENT_PLANNED_AT = :newAt,
                       STATUS = 'RESCHEDULED',
                       VERSION_NO = VERSION_NO + 1,
                       UPDATED_BY = :by,
                       UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE ENG_ID = :id AND VERSION_NO = :ev""")
                .param("newAt", toTs(newPlannedAt))
                .param("by", actor)
                .param("id", engId)
                .param("ev", expectedVersion)
                .update();
    }

    public void insertScheduleHistory(long engId, Instant prevPlannedAt, Instant newPlannedAt,
                                      String actionType, String reason, String actor) {
        jdbc.sql("""
                INSERT INTO DS_ENG_SCHEDULE_HIST
                  (ENG_ID, PREV_PLANNED_AT, NEW_PLANNED_AT, ACTION_TYPE, REASON, CHANGED_BY)
                VALUES
                  (:id, :prev, :next, :act, :reason, :by)""")
                .param("id", engId)
                .param("prev", toTs(prevPlannedAt))
                .param("next", toTs(newPlannedAt))
                .param("act", actionType)
                .param("reason", truncate(reason, 380))
                .param("by", actor)
                .update();
    }

    public List<Map<String, Object>> scheduleHistory(long engId) {
        return jdbc.sql("SELECT * FROM DS_ENG_SCHEDULE_HIST WHERE ENG_ID = :id ORDER BY CHANGED_AT DESC")
                .param("id", engId)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getLong("HIST_ID"));
                    m.put("prevPlannedAt", ts(rs.getTimestamp("PREV_PLANNED_AT")));
                    m.put("newPlannedAt", ts(rs.getTimestamp("NEW_PLANNED_AT")));
                    m.put("actionType", rs.getString("ACTION_TYPE"));
                    m.put("reason", rs.getString("REASON"));
                    m.put("changedBy", rs.getString("CHANGED_BY"));
                    m.put("changedAt", ts(rs.getTimestamp("CHANGED_AT")));
                    return m;
                }).list();
    }

    public void updateAiStatus(long engId, String aiStatus, Long aiJobId) {
        jdbc.sql("""
                UPDATE DS_ENG_RECORD
                   SET AI_ANALYSIS_STATUS = :st,
                       AI_JOB_ID = COALESCE(:jid, AI_JOB_ID),
                       UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE ENG_ID = :id""")
                .param("st", aiStatus)
                .param("jid", aiJobId)
                .param("id", engId)
                .update();
    }

    public void linkOpportunity(long engId, String oppRef, String visibilityScope) {
        Integer exists = jdbc.sql("SELECT COUNT(*) FROM DS_ENG_OPPORTUNITY WHERE ENG_ID = :id AND OPP_REF = :opp")
                .param("id", engId).param("opp", oppRef).query(Integer.class).single();
        if (exists == null || exists == 0) {
            jdbc.sql("INSERT INTO DS_ENG_OPPORTUNITY (ENG_ID, OPP_REF, VISIBILITY_SCOPE) VALUES (:id, :opp, :vis)")
                    .param("id", engId).param("opp", oppRef).param("vis", visibilityScope).update();
        }
    }

    public List<String> linkedOpportunities(long engId) {
        return jdbc.sql("SELECT OPP_REF FROM DS_ENG_OPPORTUNITY WHERE ENG_ID = :id ORDER BY OPP_REF")
                .param("id", engId).query(String.class).list();
    }

    public void linkProduct(long engId, String productCode, String productName, String moduleNotes) {
        Integer exists = jdbc.sql("SELECT COUNT(*) FROM DS_ENG_PRODUCT WHERE ENG_ID = :id AND PRODUCT_CODE = :pc")
                .param("id", engId).param("pc", productCode).query(Integer.class).single();
        if (exists == null || exists == 0) {
            jdbc.sql("INSERT INTO DS_ENG_PRODUCT (ENG_ID, PRODUCT_CODE, PRODUCT_NAME, MODULE_NOTES) VALUES (:id, :pc, :pn, :mn)")
                    .param("id", engId).param("pc", productCode).param("pn", productName)
                    .param("mn", truncate(moduleNotes, 280)).update();
        }
    }

    public List<Map<String, Object>> linkedProducts(long engId) {
        return jdbc.sql("SELECT PRODUCT_CODE, PRODUCT_NAME, MODULE_NOTES FROM DS_ENG_PRODUCT WHERE ENG_ID = :id ORDER BY PRODUCT_CODE")
                .param("id", engId)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("productCode", rs.getString("PRODUCT_CODE"));
                    m.put("productName", rs.getString("PRODUCT_NAME"));
                    m.put("moduleNotes", rs.getString("MODULE_NOTES"));
                    return m;
                }).list();
    }

    public void linkStakeholder(long engId, long contactId, String role, boolean attended) {
        Integer exists = jdbc.sql("SELECT COUNT(*) FROM DS_ENG_STAKEHOLDER WHERE ENG_ID = :id AND CONTACT_ID = :cid")
                .param("id", engId).param("cid", contactId).query(Integer.class).single();
        if (exists == null || exists == 0) {
            jdbc.sql("INSERT INTO DS_ENG_STAKEHOLDER (ENG_ID, CONTACT_ID, PARTICIPANT_ROLE, ATTENDED) VALUES (:id, :cid, :role, :att)")
                    .param("id", engId).param("cid", contactId).param("role", role).param("att", attended ? 1 : 0).update();
        }
    }

    public List<Map<String, Object>> linkedStakeholders(long engId) {
        return jdbc.sql("""
                SELECT es.CONTACT_ID, es.PARTICIPANT_ROLE, es.ATTENDED,
                       c.FULL_NAME, c.JOB_TITLE, c.EMAIL
                  FROM DS_ENG_STAKEHOLDER es
                  JOIN DS_ORG_CONTACT c ON c.CONTACT_ID = es.CONTACT_ID
                 WHERE es.ENG_ID = :id
                 ORDER BY c.FULL_NAME""")
                .param("id", engId)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("contactId", rs.getLong("CONTACT_ID"));
                    m.put("fullName", rs.getString("FULL_NAME"));
                    m.put("jobTitle", rs.getString("JOB_TITLE"));
                    m.put("email", rs.getString("EMAIL"));
                    m.put("participantRole", rs.getString("PARTICIPANT_ROLE"));
                    m.put("attended", rs.getInt("ATTENDED") == 1);
                    return m;
                }).list();
    }

    public long insertOutcome(long engId, String kind, String summary, String ownerLogin,
                              Instant dueAt, String visibility, Long factId, String actor) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_ENG_OUTCOME
                  (ENG_ID, OUTCOME_KIND, SUMMARY, OWNER_LOGIN, DUE_AT, STATUS, VISIBILITY, FACT_ID, CREATED_BY)
                VALUES
                  (:id, :kind, :sum, :owner, :due, 'OPEN', :vis, :fid, :by)""")
                .param("id", engId)
                .param("kind", kind)
                .param("sum", truncate(summary, 580))
                .param("owner", ownerLogin)
                .param("due", toTs(dueAt))
                .param("vis", visibility)
                .param("fid", factId)
                .param("by", actor)
                .update(kh, "OUTCOME_ID");
        return kh.getKey().longValue();
    }

    public List<Map<String, Object>> outcomes(long engId, boolean clientOnly) {
        return jdbc.sql("""
                SELECT * FROM DS_ENG_OUTCOME
                 WHERE ENG_ID = :id
                   AND (:clientOnly = 0 OR VISIBILITY = 'CLIENT_SHAREABLE')
                 ORDER BY CREATED_AT DESC, OUTCOME_ID DESC""")
                .param("id", engId)
                .param("clientOnly", clientOnly ? 1 : 0)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getLong("OUTCOME_ID"));
                    m.put("engId", rs.getLong("ENG_ID"));
                    m.put("kind", rs.getString("OUTCOME_KIND"));
                    m.put("summary", rs.getString("SUMMARY"));
                    m.put("ownerLogin", rs.getString("OWNER_LOGIN"));
                    m.put("dueAt", ts(rs.getTimestamp("DUE_AT")));
                    m.put("status", rs.getString("STATUS"));
                    m.put("visibility", rs.getString("VISIBILITY"));
                    Object fid = rs.getObject("FACT_ID");
                    m.put("factId", fid == null ? null : ((Number) fid).longValue());
                    m.put("createdBy", rs.getString("CREATED_BY"));
                    m.put("createdAt", ts(rs.getTimestamp("CREATED_AT")));
                    return m;
                }).list();
    }

    private static Map<String, Object> engRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("ENG_ID"));
        m.put("ref", rs.getString("ENG_REF"));
        m.put("orgId", rs.getLong("ORG_ID"));
        m.put("orgRef", rs.getString("ORG_REF"));
        m.put("orgName", rs.getString("ORG_NAME"));
        m.put("typeCode", rs.getString("TYPE_CODE"));
        m.put("typeCategory", rs.getString("TYPE_CATEGORY"));
        m.put("typeLabel", rs.getString("TYPE_LABEL"));
        m.put("title", rs.getString("TITLE"));
        m.put("description", rs.getString("DESCRIPTION"));
        m.put("objective", rs.getString("OBJECTIVE"));
        m.put("agenda", rs.getString("AGENDA"));
        m.put("status", rs.getString("STATUS"));
        m.put("ownerTeam", rs.getString("OWNER_TEAM"));
        m.put("ownerLogin", rs.getString("OWNER_LOGIN"));
        m.put("originalPlannedAt", ts(rs.getTimestamp("ORIGINAL_PLANNED_AT")));
        m.put("currentPlannedAt", ts(rs.getTimestamp("CURRENT_PLANNED_AT")));
        m.put("actualAt", ts(rs.getTimestamp("ACTUAL_AT")));
        m.put("completedAt", ts(rs.getTimestamp("COMPLETED_AT")));
        m.put("channel", rs.getString("CHANNEL"));
        m.put("confidentiality", rs.getString("CONFIDENTIALITY"));
        m.put("sourceType", rs.getString("SOURCE_TYPE"));
        m.put("notesOrTranscript", rs.getString("NOTES_OR_TRANSCRIPT"));
        m.put("demoModules", rs.getString("DEMO_MODULES"));
        m.put("customerFeedback", rs.getString("CUSTOMER_FEEDBACK"));
        m.put("aiAnalysisStatus", rs.getString("AI_ANALYSIS_STATUS"));
        Object aj = rs.getObject("AI_JOB_ID");
        m.put("aiJobId", aj == null ? null : ((Number) aj).longValue());
        m.put("version", rs.getLong("VERSION_NO"));
        m.put("createdBy", rs.getString("CREATED_BY"));
        m.put("updatedBy", rs.getString("UPDATED_BY"));
        m.put("createdAt", ts(rs.getTimestamp("CREATED_AT")));
        return m;
    }

    private static Timestamp toTs(Instant i) {
        return i == null ? null : Timestamp.from(i);
    }

    private static String ts(Timestamp t) {
        return t == null ? null : t.toInstant().toString();
    }

    private static String truncate(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max);
    }
}
