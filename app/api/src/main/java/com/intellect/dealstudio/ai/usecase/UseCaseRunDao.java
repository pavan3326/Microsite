package com.intellect.dealstudio.ai.usecase;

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
 * Persistence for the AI use-case framework (V260): context packs, runs and result reviews.
 * AI use-case framework, 11-Dec-2026. Shape follows AiWorkflowArtifactsDao (JdbcClient, KeyHolder, Map rows).
 *
 * There is deliberately no method that stores a masking map (spec v0.2 BR-08): packs hold the masked prompt
 * and a pseudonym COUNT only.
 */
@Repository
public class UseCaseRunDao {

    private final JdbcClient jdbc;

    public UseCaseRunDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public long insertRun(String ref, long jobId, UseCaseDefinition def, String oppRef, String actor) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_USECASE_RUN (RUN_REF, JOB_ID, USECASE_CODE, USECASE_VERSION, SPEC_REF, OPP_REF, STATUS, CREATED_BY)
                VALUES (:ref, :job, :code, :ver, :spec, :opp, 'RUNNING', :by)""")
                .param("ref", ref).param("job", jobId).param("code", def.code()).param("ver", def.version())
                .param("spec", truncate(def.specRef(), 120)).param("opp", oppRef).param("by", actor)
                .update(kh, "RUN_ID");
        return kh.getKey().longValue();
    }

    public long insertPack(String ref, long jobId, String code, String version, String recipeHash, String itemRefsJson,
                           int itemCount, int omittedCount, String maskingPolicy, int pseudonymCount,
                           String maskedPrompt, int tokenEstimate, String providerCode, ExecutionMode mode,
                           String routeReason, String actor) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_CONTEXT_PACK
                  (PACK_REF, JOB_ID, USECASE_CODE, USECASE_VERSION, RECIPE_HASH, ITEM_REFS_JSON, ITEM_COUNT, OMITTED_COUNT,
                   MASKING_POLICY, PSEUDONYM_COUNT, MASKED_PROMPT, TOKEN_ESTIMATE, PROVIDER_CODE, EXECUTION_MODE,
                   ROUTE_REASON, CREATED_BY)
                VALUES (:ref, :job, :code, :ver, :hash, :refs, :n, :om, :mask, :pc, :prompt, :tok, :prov, :mode, :why, :by)""")
                .param("ref", ref).param("job", jobId).param("code", code).param("ver", version)
                .param("hash", recipeHash).param("refs", itemRefsJson).param("n", itemCount).param("om", omittedCount)
                .param("mask", maskingPolicy).param("pc", pseudonymCount).param("prompt", maskedPrompt)
                .param("tok", tokenEstimate).param("prov", providerCode).param("mode", mode.name())
                .param("why", truncate(routeReason, 400)).param("by", actor)
                .update(kh, "PACK_ID");
        return kh.getKey().longValue();
    }

    public void attachPack(long runId, long packId, String providerCode, ExecutionMode mode) {
        jdbc.sql("UPDATE DS_AI_USECASE_RUN SET PACK_ID = :p, PROVIDER_CODE = :prov, EXECUTION_MODE = :mode WHERE RUN_ID = :id")
                .param("p", packId).param("prov", providerCode).param("mode", mode.name()).param("id", runId).update();
    }

    public void finishRun(long runId, String status, String providerCode, String modelLabel, ExecutionMode mode,
                          int attempts, int inputTokens, int outputTokens, int created, String errorCode,
                          String errorMessage, String warningsJson, String resultJson) {
        jdbc.sql("""
                UPDATE DS_AI_USECASE_RUN
                   SET STATUS = :st, PROVIDER_CODE = COALESCE(:prov, PROVIDER_CODE), MODEL_LABEL = :model,
                       EXECUTION_MODE = :mode, ATTEMPTS = :att, INPUT_TOKENS = :in, OUTPUT_TOKENS = :out,
                       OUTPUTS_CREATED = :created, ERROR_CODE = :ec, ERROR_MESSAGE = :em, WARNINGS_JSON = :warn,
                       RESULT_JSON = :res, COMPLETED_AT = CURRENT_TIMESTAMP
                 WHERE RUN_ID = :id""")
                .param("st", status).param("prov", providerCode).param("model", truncate(modelLabel, 80))
                .param("mode", mode == null ? null : mode.name()).param("att", attempts).param("in", inputTokens)
                .param("out", outputTokens).param("created", created).param("ec", errorCode)
                .param("em", truncate(errorMessage, 1000)).param("warn", warningsJson).param("res", resultJson)
                .param("id", runId).update();
    }

    public long insertReview(String ref, long runId, long jobId, String code, String oppRef, String kind,
                             String landsIn, String summary) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_AI_USECASE_REVIEW (REVIEW_REF, RUN_ID, JOB_ID, USECASE_CODE, OPP_REF, REVIEW_KIND, STATUS, LANDS_IN, SUMMARY)
                VALUES (:ref, :run, :job, :code, :opp, :kind, 'PENDING', :lands, :sum)""")
                .param("ref", ref).param("run", runId).param("job", jobId).param("code", code).param("opp", oppRef)
                .param("kind", kind).param("lands", truncate(landsIn, 200)).param("sum", truncate(summary, 1000))
                .update(kh, "REVIEW_ID");
        return kh.getKey().longValue();
    }

    public List<Map<String, Object>> runsForJob(long jobId) {
        return jdbc.sql("SELECT * FROM DS_AI_USECASE_RUN WHERE JOB_ID = :j ORDER BY RUN_ID")
                .param("j", jobId).query((rs, n) -> runRow(rs)).list();
    }

    public Map<String, Object> run(long runId) {
        return jdbc.sql("SELECT * FROM DS_AI_USECASE_RUN WHERE RUN_ID = :id")
                .param("id", runId).query((rs, n) -> runRow(rs)).single();
    }

    public Map<String, Object> packForRun(long runId) {
        return jdbc.sql("""
                SELECT p.* FROM DS_AI_CONTEXT_PACK p JOIN DS_AI_USECASE_RUN r ON r.PACK_ID = p.PACK_ID
                 WHERE r.RUN_ID = :id""")
                .param("id", runId).query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getLong("PACK_ID"));
                    m.put("ref", rs.getString("PACK_REF"));
                    m.put("useCaseCode", rs.getString("USECASE_CODE"));
                    m.put("useCaseVersion", rs.getString("USECASE_VERSION"));
                    m.put("recipeHash", rs.getString("RECIPE_HASH"));
                    m.put("itemRefsJson", rs.getString("ITEM_REFS_JSON"));
                    m.put("itemCount", rs.getInt("ITEM_COUNT"));
                    m.put("omittedCount", rs.getInt("OMITTED_COUNT"));
                    m.put("maskingPolicy", rs.getString("MASKING_POLICY"));
                    m.put("pseudonymCount", rs.getInt("PSEUDONYM_COUNT"));
                    m.put("maskedPrompt", rs.getString("MASKED_PROMPT"));
                    m.put("tokenEstimate", rs.getInt("TOKEN_ESTIMATE"));
                    m.put("providerCode", rs.getString("PROVIDER_CODE"));
                    m.put("executionMode", rs.getString("EXECUTION_MODE"));
                    m.put("routeReason", rs.getString("ROUTE_REASON"));
                    return m;
                }).single();
    }

    public List<Map<String, Object>> reviewsForRun(long runId) {
        return jdbc.sql("SELECT * FROM DS_AI_USECASE_REVIEW WHERE RUN_ID = :id ORDER BY REVIEW_ID")
                .param("id", runId).query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getLong("REVIEW_ID"));
                    m.put("ref", rs.getString("REVIEW_REF"));
                    m.put("runId", rs.getLong("RUN_ID"));
                    m.put("jobId", rs.getLong("JOB_ID"));
                    m.put("useCaseCode", rs.getString("USECASE_CODE"));
                    m.put("oppRef", rs.getString("OPP_REF"));
                    m.put("kind", rs.getString("REVIEW_KIND"));
                    m.put("status", rs.getString("STATUS"));
                    m.put("landsIn", rs.getString("LANDS_IN"));
                    m.put("summary", rs.getString("SUMMARY"));
                    m.put("createdAt", ts(rs.getTimestamp("CREATED_AT")));
                    return m;
                }).list();
    }

    private static Map<String, Object> runRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("RUN_ID"));
        m.put("ref", rs.getString("RUN_REF"));
        m.put("jobId", rs.getLong("JOB_ID"));
        Object pack = rs.getObject("PACK_ID");
        m.put("packId", pack == null ? null : ((Number) pack).longValue());
        m.put("useCaseCode", rs.getString("USECASE_CODE"));
        m.put("useCaseVersion", rs.getString("USECASE_VERSION"));
        m.put("specRef", rs.getString("SPEC_REF"));
        m.put("oppRef", rs.getString("OPP_REF"));
        m.put("providerCode", rs.getString("PROVIDER_CODE"));
        m.put("modelLabel", rs.getString("MODEL_LABEL"));
        m.put("executionMode", rs.getString("EXECUTION_MODE"));
        m.put("status", rs.getString("STATUS"));
        m.put("attempts", rs.getInt("ATTEMPTS"));
        m.put("inputTokens", rs.getInt("INPUT_TOKENS"));
        m.put("outputTokens", rs.getInt("OUTPUT_TOKENS"));
        m.put("outputsCreated", rs.getInt("OUTPUTS_CREATED"));
        m.put("errorCode", rs.getString("ERROR_CODE"));
        m.put("errorMessage", rs.getString("ERROR_MESSAGE"));
        m.put("warningsJson", rs.getString("WARNINGS_JSON"));
        m.put("resultJson", rs.getString("RESULT_JSON"));
        m.put("createdAt", ts(rs.getTimestamp("CREATED_AT")));
        m.put("completedAt", ts(rs.getTimestamp("COMPLETED_AT")));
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
