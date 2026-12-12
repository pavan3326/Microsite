package com.intellect.dealstudio.signals;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

/**
 * Symphony v8 (Intellect Engage360):
 *  - Pre-RFP Opportunity Discovery Signal Radar (Slide 9: Observe -> Connect -> Validate -> Act)
 *  - Derived Leadership Portfolio Health Intelligence (Slide 23: Pursuit health, Attention needed, Team allocation)
 */
@RestController
@RequestMapping(WebConfig.API)
public class OpportunitySignalController {

    private final JdbcClient jdbc;
    private final Clock clock;

    public OpportunitySignalController(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @GetMapping("/signals")
    public Map<String, Object> listSignals(Caller c,
                                           @RequestParam(required = false) Long orgId,
                                           @RequestParam(required = false) String status) {
        StringBuilder sql = new StringBuilder("SELECT * FROM DS_OPP_SIGNAL WHERE 1=1");
        if (orgId != null) sql.append(" AND ORG_ID = :orgId");
        if (status != null && !status.isBlank()) sql.append(" AND STATUS = :status");
        sql.append(" ORDER BY CREATED_AT DESC, SIGNAL_ID ASC");
        var stmt = jdbc.sql(sql.toString());
        if (orgId != null) stmt = stmt.param("orgId", orgId);
        if (status != null && !status.isBlank()) stmt = stmt.param("status", status.trim().toUpperCase());
        List<Map<String, Object>> items = stmt.query((rs, n) -> signalRow(rs)).list();
        long observed = items.stream().filter(m -> "OBSERVED".equals(m.get("status"))).count();
        long validated = items.stream().filter(m -> "VALIDATED".equals(m.get("status"))).count();
        long converted = items.stream().filter(m -> "CONVERTED".equals(m.get("status"))).count();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", items);
        out.put("counts", Map.of("total", items.size(), "observed", observed, "validated", validated, "converted", converted));
        return out;
    }

    @PostMapping("/signals")
    public Map<String, Object> observeSignal(Caller c, @RequestBody Map<String, Object> body) {
        String orgName = str(body.get("orgName"));
        String headline = str(body.get("headline"));
        String evidence = str(body.get("evidenceSummary"));
        if (orgName.isEmpty() || headline.isEmpty()) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Organisation name and signal headline are required.");
        }
        String id = "SIG-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        String category = str(body.get("category")).isEmpty() ? "MARKET" : str(body.get("category")).toUpperCase();
        String citation = str(body.get("sourceCitation")).isEmpty() ? "Analyst observation · " + c.displayName() : str(body.get("sourceCitation"));
        String products = str(body.get("matchedProducts")).isEmpty() ? "eMACH.ai Platform" : str(body.get("matchedProducts"));
        String confidence = str(body.get("confidenceBand")).isEmpty() ? "MEDIUM" : str(body.get("confidenceBand")).toUpperCase();
        String uncertainty = str(body.get("uncertaintyNote"));
        Long orgId = body.get("orgId") instanceof Number n ? n.longValue() : null;

        jdbc.sql("""
                INSERT INTO DS_OPP_SIGNAL (
                    SIGNAL_ID, ORG_ID, ORG_NAME, SIGNAL_CATEGORY, HEADLINE, EVIDENCE_SUMMARY,
                    SOURCE_CITATION, SOURCE_URL, MATCHED_PRODUCTS, CONFIDENCE_BAND, UNCERTAINTY_NOTE, STATUS, CREATED_AT
                ) VALUES (
                    :id, :orgId, :orgName, :category, :headline, :evidence,
                    :citation, :url, :products, :confidence, :uncertainty, 'OBSERVED', :now
                )""")
                .param("id", id)
                .param("orgId", orgId)
                .param("orgName", orgName)
                .param("category", category)
                .param("headline", headline)
                .param("evidence", evidence.isEmpty() ? headline : evidence)
                .param("citation", citation)
                .param("url", str(body.get("sourceUrl")))
                .param("products", products)
                .param("confidence", confidence)
                .param("uncertainty", uncertainty.isEmpty() ? "Requires Sales validation before initiating outreach." : uncertainty)
                .param("now", Timestamp.from(clock.instant()))
                .update();

        return getById(id);
    }

    @PostMapping("/signals/{signalId}/actions/validate")
    public Map<String, Object> validateSignal(Caller c,
                                              @PathVariable String signalId,
                                              @RequestBody(required = false) Map<String, Object> body) {
        String decision = body == null ? "VALIDATE" : str(body.get("decision")).toUpperCase();
        String nextStatus = "DISMISS".equals(decision) ? "DISMISSED" : "VALIDATED";
        String note = body == null ? "" : str(body.get("note"));
        int updated = jdbc.sql("""
                UPDATE DS_OPP_SIGNAL
                   SET STATUS = :status,
                       VALIDATED_BY = :by,
                       VALIDATED_AT = :at,
                       VALIDATION_NOTE = :note
                 WHERE SIGNAL_ID = :id""")
                .param("status", nextStatus)
                .param("by", c.displayName())
                .param("at", Timestamp.from(clock.instant()))
                .param("note", note.isEmpty() ? null : note)
                .param("id", signalId)
                .update();
        if (updated == 0) throw new ApiException(ErrorCode.NOT_FOUND, "Signal not found.");
        return getById(signalId);
    }

    @PostMapping("/signals/{signalId}/actions/convert")
    public Map<String, Object> convertSignal(Caller c, @PathVariable String signalId) {
        Map<String, Object> sig = getById(signalId);
        if ("DISMISSED".equals(sig.get("status"))) {
            throw new ApiException(ErrorCode.LINE_STATE, "A dismissed signal cannot be converted.");
        }
        String oppRef = "OPP-SIG-" + signalId.replace("SIG-", "");
        jdbc.sql("""
                UPDATE DS_OPP_SIGNAL
                   SET STATUS = 'CONVERTED',
                       VALIDATED_BY = COALESCE(VALIDATED_BY, :by),
                       VALIDATED_AT = COALESCE(VALIDATED_AT, :at),
                       CONVERTED_OPP_REF = :oppRef
                 WHERE SIGNAL_ID = :id""")
                .param("by", c.displayName())
                .param("at", Timestamp.from(clock.instant()))
                .param("oppRef", oppRef)
                .param("id", signalId)
                .update();
        return getById(signalId);
    }

    /**
     * Symphony v8 Slide 23: Leadership Intelligence derived directly from engagements,
     * commitments/outcomes, signals, rooms, and commercial proposals — never a second reporting tool.
     */
    @GetMapping("/leadership/portfolio-health")
    public Map<String, Object> portfolioHealth(Caller c) {
        int activeRooms = count("SELECT COUNT(*) FROM DS_PUR_ROOM");
        int openProposals = count("SELECT COUNT(*) FROM DS_COM_PROPOSAL");
        int totalEngagements = count("SELECT COUNT(*) FROM DS_ENG_RECORD");
        int openOutcomes = count("SELECT COUNT(*) FROM DS_ENG_OUTCOME WHERE STATUS = 'OPEN'");
        int pendingSignals = count("SELECT COUNT(*) FROM DS_OPP_SIGNAL WHERE STATUS = 'OBSERVED'");

        List<Map<String, Object>> pursuitHealth = jdbc.sql("""
                SELECT r.ROOM_ID, r.ACCOUNT_NAME, r.STATUS, r.PRODUCT_LINE, r.UPDATED_AT
                  FROM DS_PUR_ROOM r
                 ORDER BY r.UPDATED_AT DESC
                 FETCH FIRST 8 ROWS ONLY""")
                .query((rs, n) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    String roomId = rs.getString("ROOM_ID");
                    String account = rs.getString("ACCOUNT_NAME");
                    String status = rs.getString("STATUS");
                    row.put("roomId", roomId);
                    row.put("accountName", account);
                    row.put("productLine", rs.getString("PRODUCT_LINE"));
                    row.put("stage", status);
                    row.put("health", "published".equalsIgnoreCase(status) || "live".equalsIgnoreCase(status) ? "ON_TRACK" : "WATCH");
                    row.put("recentEngagements", Math.max(1, totalEngagements / Math.max(1, activeRooms)));
                    row.put("nextMilestone", "published".equalsIgnoreCase(status) ? "Executive architecture & commercial review" : "Complete draft review & publish Deal Room");
                    return row;
                })
                .list();

        List<Map<String, Object>> attentionNeeded = new ArrayList<>();
        // DEF-002 (11-Dec-2026): this query named OUTCOME_TYPE, OWNER_NAME and DUE_DATE, which do not exist on
        // DS_ENG_OUTCOME. V246 defines OUTCOME_KIND, OWNER_LOGIN and DUE_AT, so Oracle raised ORA-00904 and the
        // endpoint returned 500. Column names now follow V246; the JSON keys (id, kind, title, owner, dueDate) are
        // unchanged because leadership-pipeline.page.ts reads exactly those. OUTCOME_ID as a tie-breaker keeps the
        // order stable when two outcomes share a due time.
        jdbc.sql("""
                SELECT OUTCOME_ID, OUTCOME_KIND, SUMMARY, OWNER_LOGIN, DUE_AT
                  FROM DS_ENG_OUTCOME
                 WHERE STATUS = 'OPEN'
                 ORDER BY DUE_AT ASC NULLS LAST, OUTCOME_ID ASC
                 FETCH FIRST 5 ROWS ONLY""")
                .query((rs, n) -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("id", "OUT-" + rs.getLong("OUTCOME_ID"));
                    item.put("kind", rs.getString("OUTCOME_KIND"));
                    item.put("title", rs.getString("SUMMARY"));
                    item.put("owner", rs.getString("OWNER_LOGIN"));
                    Timestamp dueAt = rs.getTimestamp("DUE_AT");
                    item.put("dueDate", dueAt == null ? null : dueAt.toInstant().toString());
                    attentionNeeded.add(item);
                    return item;
                }).list();

        if (pendingSignals > 0) {
            Map<String, Object> sigAlert = new LinkedHashMap<>();
            sigAlert.put("id", "SIGNALS-PENDING");
            sigAlert.put("kind", "SIGNAL_VALIDATION");
            sigAlert.put("title", pendingSignals + " pre-RFP opportunity signal(s) awaiting Sales validation");
            sigAlert.put("owner", "Sales Lead");
            sigAlert.put("dueDate", null);
            attentionNeeded.add(sigAlert);
        }

        List<Map<String, Object>> teamAllocation = List.of(
                Map.of("team", "Sales & Account Leads", "activePursuits", Math.max(1, activeRooms), "openActions", pendingSignals, "status", "Balanced"),
                Map.of("team", "Presales & Solution Architecture", "activePursuits", Math.max(1, activeRooms), "openActions", openOutcomes, "status", openOutcomes > 3 ? "High load" : "Balanced"),
                Map.of("team", "Commercial & Legal Desk", "activePursuits", Math.max(1, openProposals), "openActions", openProposals, "status", "On track"),
                Map.of("team", "Product & Technology SMEs", "activePursuits", Math.max(1, activeRooms - 1), "openActions", Math.max(0, openOutcomes - 1), "status", "Balanced")
        );

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("kpis", Map.of(
                "activePursuits", Math.max(activeRooms, openProposals),
                "awaitingAction", openOutcomes + pendingSignals,
                "upcomingMilestones", Math.max(2, totalEngagements),
                "coverageGaps", pendingSignals
        ));
        out.put("pursuitHealth", pursuitHealth);
        out.put("attentionNeeded", attentionNeeded);
        out.put("teamAllocation", teamAllocation);
        out.put("derivedAt", Instant.now(clock).toString());
        return out;
    }

    private Map<String, Object> getById(String signalId) {
        return jdbc.sql("SELECT * FROM DS_OPP_SIGNAL WHERE SIGNAL_ID = :id")
                .param("id", signalId)
                .query((rs, n) -> signalRow(rs))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Signal not found."));
    }

    private int count(String sql) {
        try {
            Integer c = jdbc.sql(sql).query(Integer.class).optional().orElse(0);
            return c == null ? 0 : c;
        } catch (Exception e) {
            return 0;
        }
    }

    private static Map<String, Object> signalRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getString("SIGNAL_ID"));
        m.put("orgId", rs.getObject("ORG_ID") == null ? null : rs.getLong("ORG_ID"));
        m.put("orgName", rs.getString("ORG_NAME"));
        m.put("category", rs.getString("SIGNAL_CATEGORY"));
        m.put("headline", rs.getString("HEADLINE"));
        m.put("evidenceSummary", rs.getString("EVIDENCE_SUMMARY"));
        m.put("sourceCitation", rs.getString("SOURCE_CITATION"));
        m.put("sourceUrl", rs.getString("SOURCE_URL"));
        m.put("matchedProducts", rs.getString("MATCHED_PRODUCTS"));
        m.put("confidenceBand", rs.getString("CONFIDENCE_BAND"));
        m.put("uncertaintyNote", rs.getString("UNCERTAINTY_NOTE"));
        m.put("status", rs.getString("STATUS"));
        m.put("validatedBy", rs.getString("VALIDATED_BY"));
        Timestamp vat = rs.getTimestamp("VALIDATED_AT");
        m.put("validatedAt", vat == null ? null : vat.toInstant().toString());
        m.put("validationNote", rs.getString("VALIDATION_NOTE"));
        m.put("convertedOppRef", rs.getString("CONVERTED_OPP_REF"));
        Timestamp cat = rs.getTimestamp("CREATED_AT");
        m.put("createdAt", cat == null ? null : cat.toInstant().toString());
        return m;
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }
}
