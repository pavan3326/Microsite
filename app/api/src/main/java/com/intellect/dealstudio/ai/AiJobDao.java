package com.intellect.dealstudio.ai;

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
 * Persistence for Companion 03 Durable AI Job Runtime (V240).
 */
@Repository
public class AiJobDao {

    private final JdbcClient jdbc;

    public AiJobDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Map<String, Object>> findByIdempotencyKey(String key) {
        return jdbc.sql("SELECT * FROM DS_AI_JOB WHERE IDEMPOTENCY_KEY = :key")
                .param("key", key)
                .query((rs, n) -> jobRow(rs))
                .optional();
    }

    public Optional<Map<String, Object>> findById(long jobId) {
        return jdbc.sql("SELECT * FROM DS_AI_JOB WHERE JOB_ID = :id")
                .param("id", jobId)
                .query((rs, n) -> jobRow(rs))
                .optional();
    }

    public List<Map<String, Object>> list(String scopeType, String scopeRef, String status, String createdBy) {
        return jdbc.sql("""
                SELECT * FROM DS_AI_JOB
                 WHERE (:scopeType IS NULL OR SCOPE_TYPE = :scopeType)
                   AND (:scopeRef IS NULL OR SCOPE_REF = :scopeRef)
                   AND (:status IS NULL OR STATUS = :status)
                   AND (:createdBy IS NULL OR CREATED_BY = :createdBy)
                 ORDER BY CREATED_AT DESC, JOB_ID DESC""")
                .param("scopeType", scopeType)
                .param("scopeRef", scopeRef)
                .param("status", status)
                .param("createdBy", createdBy)
                .query((rs, n) -> jobRow(rs))
                .list();
    }

    public long insertJob(String jobRef, String runId, Long parentJobId, String jobType, String title,
                          String scopeType, String scopeRef, Long orgId, String oppRef, String productCode,
                          String idempotencyKey, String payloadHash, String inputJson, int inputRevision,
                          Integer totalUnits, String resultRoute, int budgetMaxUnits,
                          String createdBy, String createdByName) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_JOB
                  (JOB_REF, RUN_ID, PARENT_JOB_ID, JOB_TYPE, TITLE, SCOPE_TYPE, SCOPE_REF,
                   ORG_ID, OPP_REF, PRODUCT_CODE, IDEMPOTENCY_KEY, PAYLOAD_HASH, INPUT_JSON,
                   INPUT_REVISION, STATUS, CURRENT_PHASE, COMPLETED_UNITS, TOTAL_UNITS,
                   CANCEL_REQUESTED, ATTEMPT_NO, MAX_ATTEMPTS, RESULT_ROUTE, BUDGET_MAX_UNITS,
                   BUDGET_USED_UNITS, CREATED_BY, CREATED_BY_NAME)
                VALUES
                  (:jobRef, :runId, :parentId, :jobType, :title, :scopeType, :scopeRef,
                   :orgId, :oppRef, :prodCode, :idemKey, :payloadHash, :inputJson,
                   :inputRev, 'QUEUED', 'Queued for execution', 0, :totalUnits,
                   0, 1, 3, :resultRoute, :budgetMax,
                   0, :by, :byName)""")
                .param("jobRef", jobRef)
                .param("runId", runId)
                .param("parentId", parentJobId)
                .param("jobType", jobType)
                .param("title", title)
                .param("scopeType", scopeType)
                .param("scopeRef", scopeRef)
                .param("orgId", orgId)
                .param("oppRef", oppRef)
                .param("prodCode", productCode)
                .param("idemKey", idempotencyKey)
                .param("payloadHash", payloadHash)
                .param("inputJson", inputJson)
                .param("inputRev", inputRevision)
                .param("totalUnits", totalUnits)
                .param("resultRoute", resultRoute)
                .param("budgetMax", budgetMaxUnits)
                .param("by", createdBy)
                .param("byName", createdByName)
                .update(kh, "JOB_ID");
        return kh.getKey().longValue();
    }

    public void insertStep(long jobId, int order, String stepKey, String stepLabel, String status, String checkpointJson) {
        jdbc.sql("""
                INSERT INTO DS_AI_JOB_STEP
                  (JOB_ID, STEP_ORDER, STEP_KEY, STEP_LABEL, STATUS, CHECKPOINT_JSON, ATTEMPT_NO)
                VALUES
                  (:jobId, :ord, :key, :label, :status, :chk, 0)""")
                .param("jobId", jobId)
                .param("ord", order)
                .param("key", stepKey)
                .param("label", stepLabel)
                .param("status", status)
                .param("chk", checkpointJson)
                .update();
    }

    public List<Map<String, Object>> steps(long jobId) {
        return jdbc.sql("""
                SELECT * FROM DS_AI_JOB_STEP
                 WHERE JOB_ID = :jobId
                 ORDER BY STEP_ORDER""")
                .param("jobId", jobId)
                .query((rs, n) -> stepRow(rs))
                .list();
    }

    public long insertEvent(long jobId, String eventType, String phase, String message) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_JOB_EVENT (JOB_ID, EVENT_TYPE, PHASE, MESSAGE)
                VALUES (:jobId, :type, :phase, :msg)""")
                .param("jobId", jobId)
                .param("type", eventType)
                .param("phase", phase)
                .param("msg", message)
                .update(kh, "EVENT_SEQ");
        return kh.getKey().longValue();
    }

    public List<Map<String, Object>> eventsAfter(long afterSeq, int limit) {
        return jdbc.sql("""
                SELECT e.EVENT_SEQ, e.JOB_ID, j.JOB_REF, j.SCOPE_TYPE, j.SCOPE_REF, j.STATUS,
                       e.EVENT_TYPE, e.PHASE, e.MESSAGE, e.CREATED_AT
                  FROM DS_AI_JOB_EVENT e
                  JOIN DS_AI_JOB j ON j.JOB_ID = e.JOB_ID
                 WHERE e.EVENT_SEQ > :afterSeq
                 ORDER BY e.EVENT_SEQ ASC
                 FETCH FIRST :lim ROWS ONLY""")
                .param("afterSeq", afterSeq)
                .param("lim", limit)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("eventSeq", rs.getLong("EVENT_SEQ"));
                    m.put("jobId", rs.getLong("JOB_ID"));
                    m.put("jobRef", rs.getString("JOB_REF"));
                    m.put("scopeType", rs.getString("SCOPE_TYPE"));
                    m.put("scopeRef", rs.getString("SCOPE_REF"));
                    m.put("status", rs.getString("STATUS"));
                    m.put("eventType", rs.getString("EVENT_TYPE"));
                    m.put("phase", rs.getString("PHASE"));
                    m.put("message", rs.getString("MESSAGE"));
                    m.put("createdAt", ts(rs.getTimestamp("CREATED_AT")));
                    return m;
                }).list();
    }

    public long latestEventSeq() {
        Long seq = jdbc.sql("SELECT COALESCE(MAX(EVENT_SEQ), 0) FROM DS_AI_JOB_EVENT")
                .query(Long.class).single();
        return seq == null ? 0L : seq;
    }

    public Optional<Long> findNextQueuedJobId() {
        return jdbc.sql("""
                SELECT JOB_ID FROM DS_AI_JOB
                 WHERE STATUS = 'QUEUED'
                 ORDER BY CREATED_AT ASC, JOB_ID ASC
                 FETCH FIRST 1 ROWS ONLY""")
                .query(Long.class).optional();
    }

    public int claimLease(long jobId, String leaseOwner, Instant expiresAt) {
        return jdbc.sql("""
                UPDATE DS_AI_JOB
                   SET STATUS = 'RUNNING',
                       LEASE_OWNER = :owner,
                       LEASE_EXPIRES_AT = :exp,
                       STARTED_AT = COALESCE(STARTED_AT, CURRENT_TIMESTAMP),
                       UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE JOB_ID = :id AND STATUS = 'QUEUED'""")
                .param("owner", leaseOwner)
                .param("exp", Timestamp.from(expiresAt))
                .param("id", jobId)
                .update();
    }

    public void renewLease(long jobId, String leaseOwner, Instant expiresAt, String phase, int completedUnits, int budgetUsed) {
        jdbc.sql("""
                UPDATE DS_AI_JOB
                   SET LEASE_EXPIRES_AT = :exp,
                       CURRENT_PHASE = :phase,
                       COMPLETED_UNITS = :units,
                       BUDGET_USED_UNITS = :budget,
                       UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE JOB_ID = :id AND LEASE_OWNER = :owner""")
                .param("exp", Timestamp.from(expiresAt))
                .param("phase", phase)
                .param("units", completedUnits)
                .param("budget", budgetUsed)
                .param("id", jobId)
                .param("owner", leaseOwner)
                .update();
    }

    /** RT-01: Recover jobs whose worker crashed mid-step and let their lease expire. */
    public List<Long> findExpiredLeases(Instant now) {
        return jdbc.sql("""
                SELECT JOB_ID FROM DS_AI_JOB
                 WHERE STATUS = 'RUNNING'
                   AND LEASE_EXPIRES_AT IS NOT NULL
                   AND LEASE_EXPIRES_AT < :now""")
                .param("now", Timestamp.from(now))
                .query(Long.class).list();
    }

    public int requeueExpiredJob(long jobId) {
        jdbc.sql("""
                UPDATE DS_AI_JOB_STEP
                   SET STATUS = 'PENDING'
                 WHERE JOB_ID = :id AND STATUS = 'RUNNING'""")
                .param("id", jobId)
                .update();
        return jdbc.sql("""
                UPDATE DS_AI_JOB
                   SET STATUS = 'QUEUED',
                       LEASE_OWNER = NULL,
                       LEASE_EXPIRES_AT = NULL,
                       ATTEMPT_NO = ATTEMPT_NO + 1,
                       CURRENT_PHASE = 'Recovered after worker restart; resuming from last checkpoint',
                       UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE JOB_ID = :id AND STATUS = 'RUNNING'""")
                .param("id", jobId)
                .update();
    }

    public void forceExpireLeaseForTest(long jobId) {
        jdbc.sql("""
                UPDATE DS_AI_JOB
                   SET LEASE_EXPIRES_AT = :past
                 WHERE JOB_ID = :id""")
                .param("past", Timestamp.from(Instant.now().minusSeconds(600)))
                .param("id", jobId)
                .update();
    }

    public void markStepRunning(long stepId) {
        jdbc.sql("""
                UPDATE DS_AI_JOB_STEP
                   SET STATUS = 'RUNNING',
                       ATTEMPT_NO = ATTEMPT_NO + 1,
                       STARTED_AT = CURRENT_TIMESTAMP
                 WHERE STEP_ID = :id""")
                .param("id", stepId)
                .update();
    }

    public void markStepCompleted(long stepId, String checkpointJson) {
        jdbc.sql("""
                UPDATE DS_AI_JOB_STEP
                   SET STATUS = 'COMPLETED',
                       CHECKPOINT_JSON = :chk,
                       COMPLETED_AT = CURRENT_TIMESTAMP
                 WHERE STEP_ID = :id""")
                .param("chk", checkpointJson)
                .param("id", stepId)
                .update();
    }

    public void markStepFailed(long stepId, String errorMessage) {
        jdbc.sql("""
                UPDATE DS_AI_JOB_STEP
                   SET STATUS = 'FAILED',
                       ERROR_MESSAGE = :err,
                       COMPLETED_AT = CURRENT_TIMESTAMP
                 WHERE STEP_ID = :id""")
                .param("err", errorMessage)
                .param("id", stepId)
                .update();
    }

    public void markStepCancelled(long stepId) {
        jdbc.sql("""
                UPDATE DS_AI_JOB_STEP
                   SET STATUS = 'CANCELLED',
                       COMPLETED_AT = CURRENT_TIMESTAMP
                 WHERE STEP_ID = :id AND STATUS IN ('PENDING', 'RUNNING')""")
                .param("id", stepId)
                .update();
    }

    public void finishJob(long jobId, String status, String phase, int completedUnits, int budgetUsed,
                          String resultRef, String resultSummary, int reviewCount,
                          String errorCode, String errorMessage, String nextAction) {
        jdbc.sql("""
                UPDATE DS_AI_JOB
                   SET STATUS = :status,
                       CURRENT_PHASE = :phase,
                       COMPLETED_UNITS = :units,
                       BUDGET_USED_UNITS = :budget,
                       LEASE_OWNER = NULL,
                       LEASE_EXPIRES_AT = NULL,
                       RESULT_REF = COALESCE(:resRef, RESULT_REF),
                       RESULT_SUMMARY = :resSummary,
                       REVIEW_COUNT = :revCount,
                       ERROR_CODE = :errCode,
                       ERROR_MESSAGE = :errMsg,
                       NEXT_ACTION = :nextAction,
                       UPDATED_AT = CURRENT_TIMESTAMP,
                       COMPLETED_AT = CURRENT_TIMESTAMP
                 WHERE JOB_ID = :id""")
                .param("status", status)
                .param("phase", phase)
                .param("units", completedUnits)
                .param("budget", budgetUsed)
                .param("resRef", resultRef)
                .param("resSummary", resultSummary)
                .param("revCount", reviewCount)
                .param("errCode", errorCode)
                .param("errMsg", errorMessage)
                .param("nextAction", nextAction)
                .param("id", jobId)
                .update();
    }

    public int requestCancel(long jobId) {
        return jdbc.sql("""
                UPDATE DS_AI_JOB
                   SET CANCEL_REQUESTED = 1,
                       UPDATED_AT = CURRENT_TIMESTAMP
                 WHERE JOB_ID = :id AND STATUS IN ('QUEUED', 'RUNNING', 'WAITING_INPUT')""")
                .param("id", jobId)
                .update();
    }

    public boolean isCancelRequested(long jobId) {
        Integer flag = jdbc.sql("SELECT CANCEL_REQUESTED FROM DS_AI_JOB WHERE JOB_ID = :id")
                .param("id", jobId)
                .query(Integer.class)
                .optional().orElse(0);
        return flag != null && flag == 1;
    }

    private static Map<String, Object> jobRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("JOB_ID"));
        m.put("ref", rs.getString("JOB_REF"));
        m.put("runId", rs.getString("RUN_ID"));
        Object parent = rs.getObject("PARENT_JOB_ID");
        m.put("parentJobId", parent == null ? null : ((Number) parent).longValue());
        m.put("jobType", rs.getString("JOB_TYPE"));
        m.put("title", rs.getString("TITLE"));
        m.put("scopeType", rs.getString("SCOPE_TYPE"));
        m.put("scopeRef", rs.getString("SCOPE_REF"));
        Object orgId = rs.getObject("ORG_ID");
        m.put("orgId", orgId == null ? null : ((Number) orgId).longValue());
        m.put("oppRef", rs.getString("OPP_REF"));
        m.put("productCode", rs.getString("PRODUCT_CODE"));
        m.put("idempotencyKey", rs.getString("IDEMPOTENCY_KEY"));
        m.put("payloadHash", rs.getString("PAYLOAD_HASH"));
        m.put("inputJson", rs.getString("INPUT_JSON"));
        m.put("inputRevision", rs.getInt("INPUT_REVISION"));
        m.put("status", rs.getString("STATUS"));
        m.put("currentPhase", rs.getString("CURRENT_PHASE"));
        m.put("completedUnits", rs.getInt("COMPLETED_UNITS"));
        Object total = rs.getObject("TOTAL_UNITS");
        m.put("totalUnits", total == null ? null : ((Number) total).intValue());
        m.put("cancelRequested", rs.getInt("CANCEL_REQUESTED") == 1);
        m.put("attemptNo", rs.getInt("ATTEMPT_NO"));
        m.put("maxAttempts", rs.getInt("MAX_ATTEMPTS"));
        m.put("resultRef", rs.getString("RESULT_REF"));
        m.put("resultRoute", rs.getString("RESULT_ROUTE"));
        m.put("resultSummary", rs.getString("RESULT_SUMMARY"));
        m.put("reviewCount", rs.getInt("REVIEW_COUNT"));
        m.put("errorCode", rs.getString("ERROR_CODE"));
        m.put("errorMessage", rs.getString("ERROR_MESSAGE"));
        m.put("nextAction", rs.getString("NEXT_ACTION"));
        m.put("budgetMaxUnits", rs.getInt("BUDGET_MAX_UNITS"));
        m.put("budgetUsedUnits", rs.getInt("BUDGET_USED_UNITS"));
        m.put("createdBy", rs.getString("CREATED_BY"));
        m.put("createdByName", rs.getString("CREATED_BY_NAME"));
        m.put("createdAt", ts(rs.getTimestamp("CREATED_AT")));
        m.put("startedAt", ts(rs.getTimestamp("STARTED_AT")));
        m.put("updatedAt", ts(rs.getTimestamp("UPDATED_AT")));
        m.put("completedAt", ts(rs.getTimestamp("COMPLETED_AT")));
        return m;
    }

    private static Map<String, Object> stepRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("STEP_ID"));
        m.put("jobId", rs.getLong("JOB_ID"));
        m.put("stepOrder", rs.getInt("STEP_ORDER"));
        m.put("stepKey", rs.getString("STEP_KEY"));
        m.put("stepLabel", rs.getString("STEP_LABEL"));
        m.put("status", rs.getString("STATUS"));
        m.put("checkpointJson", rs.getString("CHECKPOINT_JSON"));
        m.put("attemptNo", rs.getInt("ATTEMPT_NO"));
        m.put("errorMessage", rs.getString("ERROR_MESSAGE"));
        m.put("startedAt", ts(rs.getTimestamp("STARTED_AT")));
        m.put("completedAt", ts(rs.getTimestamp("COMPLETED_AT")));
        return m;
    }

    private static String ts(Timestamp t) {
        return t == null ? null : t.toInstant().toString();
    }
}
