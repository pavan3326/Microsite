package com.intellect.dealstudio.ai.usecase.context;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Read-only queries for the context sources added with A08, A09, A11, A12, A13 and the Deal Room Concierge
 * (branch feat/ai-usecases-delivery, 12-Dec-2026). Kept apart from {@link UseCaseContextDao} so the framework DAO
 * stays stable while several use-case branches land; shape follows it (JdbcClient, Map rows, no writes).
 *
 * Every query is bound to a key the server already resolved from the durable job (bid id, opportunity ref) or,
 * for the concierge, to one room ref that the room service authenticated (spec v0.2 section 02 "never trust tenant
 * or role supplied by a browser", DE-09 "separate runtime identity and retrieval").
 */
@Repository
public class DeliveryContextDao {

    private final JdbcClient jdbc;

    public DeliveryContextDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ------------------------------------------------------------------ A08 / A09: requirements and evidence

    /** The bid's requirement lines in the bank's order (DS_BID_REQUIREMENT_LINE + its section). */
    public List<Map<String, Object>> requirementLines(long bidId) {
        return jdbc.sql("""
                SELECT l.LINE_ID, l.LINE_REF, l.PRIORITY, l.REQUIREMENT_TEXT, l.STATUS, s.SECTION_CODE, s.SECTION_NAME
                  FROM DS_BID_REQUIREMENT_LINE l
                  JOIN DS_BID_SECTION s ON s.SECTION_ID = l.SECTION_ID
                 WHERE l.BID_ID = :b
                 ORDER BY s.SORT_ORDER, s.SECTION_CODE, l.SORT_ORDER, l.LINE_ID""")
                .param("b", bidId)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("lineId", rs.getLong("LINE_ID"));
                    m.put("lineRef", rs.getString("LINE_REF"));
                    m.put("priority", rs.getString("PRIORITY"));
                    m.put("requirementText", rs.getString("REQUIREMENT_TEXT"));
                    m.put("status", rs.getString("STATUS"));
                    m.put("sectionCode", rs.getString("SECTION_CODE"));
                    m.put("sectionName", rs.getString("SECTION_NAME"));
                    return m;
                }).list();
    }

    /** Bid ref for locators. */
    public Optional<String> bidRef(long bidId) {
        return jdbc.sql("SELECT BID_REF FROM DS_BID_BID WHERE BID_ID = :b").param("b", bidId)
                .query(String.class).optional();
    }

    /**
     * APPROVED answer-library entries for the given product lines (DS_LIB_ANSWER.PRODUCT_LINE carries the same
     * code as DS_OPP_PRODUCT.PRODUCT_CODE, e.g. EMACH_WEALTH). Draft, in-review and retired answers are never
     * evidence (spec v0.2 DE-04 "prior approved responses").
     */
    public List<Map<String, Object>> approvedAnswers(List<String> productLines) {
        if (productLines.isEmpty()) return List.of();
        return jdbc.sql("""
                SELECT ANSWER_ID, ANSWER_REF, KIND, TOPIC, QUESTION, ANSWER_TEXT, PRODUCT_LINE, SOURCE_RELEASE,
                       SOURCE_TEXT, REVIEW_DUE
                  FROM DS_LIB_ANSWER
                 WHERE STATUS = 'APPROVED' AND PRODUCT_LINE IN (:p)
                 ORDER BY PRODUCT_LINE, ANSWER_REF""")
                .param("p", productLines)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("answerId", rs.getLong("ANSWER_ID"));
                    m.put("answerRef", rs.getString("ANSWER_REF"));
                    m.put("kind", rs.getString("KIND"));
                    m.put("topic", rs.getString("TOPIC"));
                    m.put("question", rs.getString("QUESTION"));
                    m.put("answerText", rs.getString("ANSWER_TEXT"));
                    m.put("productLine", rs.getString("PRODUCT_LINE"));
                    m.put("sourceRelease", rs.getString("SOURCE_RELEASE"));
                    m.put("sourceText", rs.getString("SOURCE_TEXT"));
                    m.put("reviewDue", date(rs, "REVIEW_DUE"));
                    return m;
                }).list();
    }

    /**
     * CONFIRMED proof points (legal cleared) still inside their use-until date for the given product lines.
     * CLIENT_NAME is never selected: only the disclosed CLIENT_LABEL may leave the library (spec v0.2 AI-31
     * "check disclosure permissions").
     */
    public List<Map<String, Object>> confirmedProofs(List<String> productLines, LocalDate today) {
        if (productLines.isEmpty()) return List.of();
        return jdbc.sql("""
                SELECT PROOF_ID, PROOF_REF, KIND, TITLE, SUMMARY, CLIENT_LABEL, SEGMENT, USE_UNTIL, PRODUCT_LINE
                  FROM DS_LIB_PROOF
                 WHERE STATUS = 'CONFIRMED' AND USE_UNTIL >= :d AND PRODUCT_LINE IN (:p)
                 ORDER BY PRODUCT_LINE, PROOF_REF""")
                .param("d", java.sql.Date.valueOf(today)).param("p", productLines)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("proofId", rs.getLong("PROOF_ID"));
                    m.put("proofRef", rs.getString("PROOF_REF"));
                    m.put("kind", rs.getString("KIND"));
                    m.put("title", rs.getString("TITLE"));
                    m.put("summary", rs.getString("SUMMARY"));
                    m.put("clientLabel", rs.getString("CLIENT_LABEL"));
                    m.put("segment", rs.getString("SEGMENT"));
                    m.put("useUntil", date(rs, "USE_UNTIL"));
                    m.put("productLine", rs.getString("PRODUCT_LINE"));
                    return m;
                }).list();
    }

    /** Open (PROPOSED / ACCEPTED), non-stale A08 fitment findings of an opportunity (V264 rows only). */
    public List<Map<String, Object>> openFitment(String oppRef) {
        return jdbc.sql("""
                SELECT FITMENT_ID, FITMENT_REF, PRODUCT_CODE, REQUIREMENT_CODE, REQUIREMENT_TEXT, FIT_STATUS, FIT_CLASS,
                       RATIONALE, SOURCE_TABLE, SOURCE_ID, SOURCE_LOCATOR, EVIDENCE_REFS, DETAIL_JSON, REVIEW_STATUS
                  FROM DS_AI_RFP_FITMENT
                 WHERE OPP_REF = :o AND RUN_ID IS NOT NULL AND IS_STALE = 0
                   AND REVIEW_STATUS IN ('PROPOSED', 'ACCEPTED')
                 ORDER BY SOURCE_ID, PRODUCT_CODE, FITMENT_ID""")
                .param("o", oppRef)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("fitmentId", rs.getLong("FITMENT_ID"));
                    m.put("fitmentRef", rs.getString("FITMENT_REF"));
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
                    return m;
                }).list();
    }

    // ------------------------------------------------------------------ A12: engagement

    /**
     * Engagements linked to the opportunity (DS_ENG_RECORD via DS_ENG_OPPORTUNITY). RESTRICTED records are never
     * read; notes / transcripts are not selected (DE-08 "avoid surveillance or personal inference", AI-50
     * "minimise data"; transcript analysis is the separate ENGAGEMENT_ANALYSIS job).
     */
    public List<Map<String, Object>> engagements(String oppRef) {
        return jdbc.sql("""
                SELECT e.ENG_ID, e.ENG_REF, e.TYPE_CODE, e.TITLE, e.OBJECTIVE, e.STATUS, e.OWNER_TEAM, e.CHANNEL,
                       e.CONFIDENTIALITY, e.ORIGINAL_PLANNED_AT, e.CURRENT_PLANNED_AT, e.ACTUAL_AT, e.COMPLETED_AT,
                       e.DEMO_MODULES, e.CUSTOMER_FEEDBACK, e.VERSION_NO
                  FROM DS_ENG_RECORD e
                  JOIN DS_ENG_OPPORTUNITY o ON o.ENG_ID = e.ENG_ID
                 WHERE o.OPP_REF = :o AND e.CONFIDENTIALITY <> 'RESTRICTED'
                 ORDER BY COALESCE(e.ACTUAL_AT, e.CURRENT_PLANNED_AT, e.CREATED_AT), e.ENG_ID""")
                .param("o", oppRef)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("engId", rs.getLong("ENG_ID"));
                    m.put("engRef", rs.getString("ENG_REF"));
                    m.put("typeCode", rs.getString("TYPE_CODE"));
                    m.put("title", rs.getString("TITLE"));
                    m.put("objective", rs.getString("OBJECTIVE"));
                    m.put("status", rs.getString("STATUS"));
                    m.put("ownerTeam", rs.getString("OWNER_TEAM"));
                    m.put("channel", rs.getString("CHANNEL"));
                    m.put("confidentiality", rs.getString("CONFIDENTIALITY"));
                    m.put("originalPlannedAt", ts(rs, "ORIGINAL_PLANNED_AT"));
                    m.put("currentPlannedAt", ts(rs, "CURRENT_PLANNED_AT"));
                    m.put("actualAt", ts(rs, "ACTUAL_AT"));
                    m.put("completedAt", ts(rs, "COMPLETED_AT"));
                    m.put("demoModules", rs.getString("DEMO_MODULES"));
                    m.put("customerFeedback", rs.getString("CUSTOMER_FEEDBACK"));
                    return m;
                }).list();
    }

    /** Outcomes (decisions, actions, questions ...) of one engagement; owner login is not exposed. */
    public List<Map<String, Object>> engagementOutcomes(long engId) {
        return jdbc.sql("""
                SELECT OUTCOME_ID, OUTCOME_KIND, SUMMARY, STATUS, DUE_AT, VISIBILITY
                  FROM DS_ENG_OUTCOME WHERE ENG_ID = :e ORDER BY OUTCOME_ID""")
                .param("e", engId)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("outcomeId", rs.getLong("OUTCOME_ID"));
                    m.put("kind", rs.getString("OUTCOME_KIND"));
                    m.put("summary", rs.getString("SUMMARY"));
                    m.put("status", rs.getString("STATUS"));
                    m.put("dueAt", ts(rs, "DUE_AT"));
                    m.put("visibility", rs.getString("VISIBILITY"));
                    return m;
                }).list();
    }

    /**
     * Deal Room activity of the opportunity's pursuit rooms, AGGREGATED here (spec v0.2 DE-08 "aggregate permitted
     * events deterministically"; AI-43 "reconcile counts to analytics"). One row per room, event kind and label,
     * with the count, distinct visitors and first / last time. Visitor names are never returned.
     */
    public List<Map<String, Object>> roomActivity(String oppRef, Timestamp from, Timestamp to) {
        return jdbc.sql("""
                SELECT e.PURSUIT_ROOM_ID, e.EVENT_KIND, e.LABEL, COUNT(*) AS EVENTS,
                       COUNT(DISTINCT e.PERSON_NAME) AS VISITORS, MIN(e.OCCURRED_AT) AS FIRST_AT,
                       MAX(e.OCCURRED_AT) AS LAST_AT, MIN(e.EVENT_NO) AS FIRST_EVENT_NO
                  FROM DS_PUR_ROOM_EVENT e
                  JOIN DS_PUR_ROOM r ON r.ROOM_ID = e.PURSUIT_ROOM_ID
                 WHERE r.OPP_REF = :o
                   AND (:f IS NULL OR e.OCCURRED_AT >= :f)
                   AND (:t IS NULL OR e.OCCURRED_AT < :t)
                 GROUP BY e.PURSUIT_ROOM_ID, e.EVENT_KIND, e.LABEL
                 ORDER BY COUNT(*) DESC, e.EVENT_KIND, e.LABEL""")
                .param("o", oppRef).param("f", from).param("t", to)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("pursuitRoomId", rs.getString("PURSUIT_ROOM_ID"));
                    m.put("eventKind", rs.getString("EVENT_KIND"));
                    m.put("label", rs.getString("LABEL"));
                    m.put("events", rs.getLong("EVENTS"));
                    m.put("visitors", rs.getLong("VISITORS"));
                    m.put("firstAt", ts(rs, "FIRST_AT"));
                    m.put("lastAt", ts(rs, "LAST_AT"));
                    m.put("firstEventNo", rs.getLong("FIRST_EVENT_NO"));
                    return m;
                }).list();
    }

    /** Explicit buyer questions in the opportunity's Deal Rooms; the asker's name is not returned (minimise data). */
    public List<Map<String, Object>> roomQuestions(String oppRef) {
        return jdbc.sql("""
                SELECT q.QUESTION_ID, q.QUESTION_NO, q.TOPIC, q.QUESTION_TEXT, q.ASKED_AT, q.ANSWERED_AT, r.ROOM_REF
                  FROM DS_ROOM_QUESTION q
                  JOIN DS_ROOM_ROOM r ON r.ROOM_ID = q.ROOM_ID
                 WHERE r.OPP_REF = :o
                 ORDER BY r.ROOM_REF, q.QUESTION_NO""")
                .param("o", oppRef)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("questionId", rs.getLong("QUESTION_ID"));
                    m.put("questionNo", rs.getLong("QUESTION_NO"));
                    m.put("topic", rs.getString("TOPIC"));
                    m.put("questionText", rs.getString("QUESTION_TEXT"));
                    m.put("askedAt", ts(rs, "ASKED_AT"));
                    m.put("answered", rs.getTimestamp("ANSWERED_AT") != null);
                    m.put("roomRef", rs.getString("ROOM_REF"));
                    return m;
                }).list();
    }

    // ------------------------------------------------------------------ A13: outcome and handover

    /** Pursuit outcome fields of the opportunity (bid verdict, win themes, close outcome and reason). */
    public Optional<Map<String, Object>> pursuitOutcome(String oppRef) {
        return jdbc.sql("""
                SELECT OPP_NO, OPP_REF, ACCOUNT_NAME, STAGE, OUTCOME, COMPETITOR, PAIN_POINTS, BID_VERDICT, BID_WIN_THEMES,
                       BID_COMPETITIVE_EDGE, CLOSE_OUTCOME, CLOSE_DATE, CLOSE_LOST_REASON, CLOSE_COMPETITOR, CLOSE_SUMMARY
                  FROM DS_PUR_OPPORTUNITY WHERE OPP_REF = :o""")
                .param("o", oppRef)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("oppNo", rs.getLong("OPP_NO"));
                    m.put("oppRef", rs.getString("OPP_REF"));
                    m.put("accountName", rs.getString("ACCOUNT_NAME"));
                    m.put("stage", rs.getString("STAGE"));
                    m.put("outcome", rs.getString("OUTCOME"));
                    m.put("competitor", rs.getString("COMPETITOR"));
                    m.put("painPoints", rs.getString("PAIN_POINTS"));
                    m.put("bidVerdict", rs.getString("BID_VERDICT"));
                    m.put("winThemes", rs.getString("BID_WIN_THEMES"));
                    m.put("competitiveEdge", rs.getString("BID_COMPETITIVE_EDGE"));
                    m.put("closeOutcome", rs.getString("CLOSE_OUTCOME"));
                    m.put("closeDate", rs.getString("CLOSE_DATE"));
                    m.put("closeLostReason", rs.getString("CLOSE_LOST_REASON"));
                    m.put("closeCompetitor", rs.getString("CLOSE_COMPETITOR"));
                    m.put("closeSummary", rs.getString("CLOSE_SUMMARY"));
                    return m;
                }).optional();
    }

    /** The pursuit handover record (DS_PUR_HANDOVER), if one exists. */
    public Optional<Map<String, Object>> handover(String oppRef) {
        return jdbc.sql("""
                SELECT OPP_REF, STAGE, OUTCOME, STATUS, DELIVERY_LEAD, KICKOFF_DATE, NOTES, BASELINED_AT
                  FROM DS_PUR_HANDOVER WHERE OPP_REF = :o""")
                .param("o", oppRef)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("oppRef", rs.getString("OPP_REF"));
                    m.put("stage", rs.getString("STAGE"));
                    m.put("outcome", rs.getString("OUTCOME"));
                    m.put("status", rs.getString("STATUS"));
                    m.put("deliveryLead", rs.getString("DELIVERY_LEAD"));
                    m.put("kickoffDate", rs.getString("KICKOFF_DATE"));
                    m.put("notes", rs.getString("NOTES"));
                    m.put("baselinedAt", ts(rs, "BASELINED_AT"));
                    return m;
                }).optional();
    }

    /** The latest FROZEN solution baseline of the opportunity (DS_HND_BASELINE), without its snapshot body. */
    public Optional<Map<String, Object>> latestBaseline(String oppRef) {
        return jdbc.sql("""
                SELECT BASELINE_ID, BASELINE_REF, VERSION_NO, STATUS, DELIVERY_LEAD, KICKOFF_DATE, HANDOVER_NOTES,
                       OPEN_IMPACTS_AT_FREEZE, PRODUCT_COUNT, FROZEN_AT, DELIVERY_ACCEPTED_AT
                  FROM DS_HND_BASELINE WHERE OPP_REF = :o AND STATUS = 'FROZEN'
                 ORDER BY VERSION_NO DESC""")
                .param("o", oppRef)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("baselineId", rs.getLong("BASELINE_ID"));
                    m.put("baselineRef", rs.getString("BASELINE_REF"));
                    m.put("version", rs.getLong("VERSION_NO"));
                    m.put("status", rs.getString("STATUS"));
                    m.put("deliveryLead", rs.getString("DELIVERY_LEAD"));
                    m.put("kickoffDate", rs.getString("KICKOFF_DATE"));
                    m.put("handoverNotes", rs.getString("HANDOVER_NOTES"));
                    m.put("openImpactsAtFreeze", rs.getLong("OPEN_IMPACTS_AT_FREEZE"));
                    m.put("productCount", rs.getLong("PRODUCT_COUNT"));
                    m.put("frozenAt", ts(rs, "FROZEN_AT"));
                    m.put("deliveryAccepted", rs.getTimestamp("DELIVERY_ACCEPTED_AT") != null);
                    return m;
                }).list().stream().findFirst();
    }

    /** Commitments of one baseline (DS_HND_COMMITMENT). */
    public List<Map<String, Object>> commitments(long baselineId) {
        return jdbc.sql("""
                SELECT COMMITMENT_ID, CATEGORY, STATEMENT, OWNER_NAME, DUE_DATE, STATUS
                  FROM DS_HND_COMMITMENT WHERE BASELINE_ID = :b ORDER BY COMMITMENT_ID""")
                .param("b", baselineId)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("commitmentId", rs.getLong("COMMITMENT_ID"));
                    m.put("category", rs.getString("CATEGORY"));
                    m.put("statement", rs.getString("STATEMENT"));
                    m.put("ownerName", rs.getString("OWNER_NAME"));
                    m.put("dueDate", rs.getString("DUE_DATE"));
                    m.put("status", rs.getString("STATUS"));
                    return m;
                }).list();
    }

    /** Recorded lessons for the same account or the same competitor (DS_ENG_LESSON), newest first. */
    public List<Map<String, Object>> lessons(String accountName, String competitor) {
        return jdbc.sql("""
                SELECT LESSON_NO, LESSON_ID, ENTRY_KIND, OUTCOME, ACCOUNT_NAME, REASON, LESSON_TEXT, STAGE, COMPETITOR,
                       APPLIED, DESTINATION
                  FROM DS_ENG_LESSON
                 WHERE (ACCOUNT_NAME = :a) OR (:c IS NOT NULL AND COMPETITOR = :c)
                 ORDER BY RECORDED_AT DESC, LESSON_NO DESC""")
                .param("a", accountName).param("c", competitor)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("lessonNo", rs.getLong("LESSON_NO"));
                    m.put("lessonId", rs.getString("LESSON_ID"));
                    m.put("entryKind", rs.getString("ENTRY_KIND"));
                    m.put("outcome", rs.getString("OUTCOME"));
                    m.put("accountName", rs.getString("ACCOUNT_NAME"));
                    m.put("reason", rs.getString("REASON"));
                    m.put("lessonText", rs.getString("LESSON_TEXT"));
                    m.put("stage", rs.getString("STAGE"));
                    m.put("competitor", rs.getString("COMPETITOR"));
                    m.put("applied", "Y".equals(rs.getString("APPLIED")));
                    m.put("destination", rs.getString("DESTINATION"));
                    return m;
                }).list();
    }

    // ------------------------------------------------------------------ Concierge: published room snapshot

    /** A room by ref with its live published version (DS_ROOM_ROOM). */
    public Optional<Map<String, Object>> room(String roomRef) {
        return jdbc.sql("""
                SELECT ROOM_ID, ROOM_REF, STATUS, LIVE_VERSION, ORG_ID, OPP_REF, BID_ID
                  FROM DS_ROOM_ROOM WHERE ROOM_REF = :r""")
                .param("r", roomRef)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("roomId", rs.getLong("ROOM_ID"));
                    m.put("roomRef", rs.getString("ROOM_REF"));
                    m.put("status", rs.getString("STATUS"));
                    m.put("liveVersion", rs.getObject("LIVE_VERSION") == null ? null : rs.getLong("LIVE_VERSION"));
                    m.put("orgId", rs.getObject("ORG_ID") == null ? null : rs.getLong("ORG_ID"));
                    m.put("oppRef", rs.getString("OPP_REF"));
                    m.put("bidId", rs.getObject("BID_ID") == null ? null : rs.getLong("BID_ID"));
                    return m;
                }).optional();
    }

    /** The PUBLISHED snapshot JSON of exactly one room version (never a queued or another room's version). */
    public Optional<String> publishedSnapshot(long roomId, long version) {
        return jdbc.sql("""
                SELECT CONTENT_JSON FROM DS_ROOM_SNAPSHOT
                 WHERE ROOM_ID = :r AND VERSION_NO = :v AND STATUS = 'PUBLISHED'""")
                .param("r", roomId).param("v", version)
                .query(String.class).optional();
    }

    // ------------------------------------------------------------------ helpers

    private static String ts(ResultSet rs, String col) throws SQLException {
        Timestamp t = rs.getTimestamp(col);
        return t == null ? null : t.toLocalDateTime().toString();
    }

    private static String date(ResultSet rs, String col) throws SQLException {
        java.sql.Date d = rs.getDate(col);
        return d == null ? null : d.toLocalDate().toString();
    }
}
