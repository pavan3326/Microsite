package com.intellect.dealstudio.ai.usecase.context;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Read-only queries the AI use-case framework needs that the existing DAOs do not expose
 * (AI use-case framework, 11-Dec-2026). Shape follows SpineDao / BidSetupDao (JdbcClient, Map rows).
 *
 * Nothing here writes. Scope checks are by key: every query is bound to an organisation, opportunity or bid
 * already resolved server-side from the durable job.
 */
@Repository
public class UseCaseContextDao {

    private final JdbcClient jdbc;

    public UseCaseContextDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Bid by its ref (BID scope). */
    public Optional<Long> bidIdByRef(String bidRef) {
        return jdbc.sql("SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = :r")
                .param("r", bidRef).query(Long.class).list().stream().findFirst();
    }

    /**
     * The bid that answers a canonical opportunity: first the spine link (DS_BID_BID.OPP_REF, V220), then the
     * bid set-up opportunity (DS_BID_OPPORTUNITY.OPP_REF, V110). Lowest bid id wins (one bid per opportunity).
     */
    public Optional<Long> bidIdForOpportunity(String oppRef) {
        // ORDER BY + first row instead of MIN(): an empty MIN() returns one NULL row.
        Optional<Long> spine = jdbc.sql("SELECT BID_ID FROM DS_BID_BID WHERE OPP_REF = :o ORDER BY BID_ID")
                .param("o", oppRef).query(Long.class).list().stream().findFirst();
        if (spine.isPresent()) return spine;
        return jdbc.sql("""
                SELECT b.BID_ID FROM DS_BID_BID b
                  JOIN DS_BID_OPPORTUNITY o ON o.OPPORTUNITY_ID = b.OPPORTUNITY_ID
                 WHERE o.OPP_REF = :o ORDER BY b.BID_ID""")
                .param("o", oppRef).query(Long.class).list().stream().findFirst();
    }

    /** Opportunity ref and organisation of a bid (BID scope resolution). */
    public Optional<Map<String, Object>> bidLinks(long bidId) {
        return jdbc.sql("SELECT BID_REF, OPP_REF, ORG_ID, ACCOUNT_NAME FROM DS_BID_BID WHERE BID_ID = :b")
                .param("b", bidId).query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("bidRef", rs.getString("BID_REF"));
                    m.put("oppRef", rs.getString("OPP_REF"));
                    m.put("orgId", rs.getObject("ORG_ID") == null ? null : rs.getLong("ORG_ID"));
                    m.put("accountName", rs.getString("ACCOUNT_NAME"));
                    return m;
                }).optional();
    }

    /** Organisation aliases (ALIASES_JSON, a JSON array of strings); SpineDao.orgRow does not expose it. */
    public String organisationAliasesJson(long orgId) {
        return jdbc.sql("SELECT ALIASES_JSON FROM DS_ORG_ORGANISATION WHERE ORG_ID = :id")
                .param("id", orgId).query(String.class).list().stream().findFirst().orElse("[]");
    }

    /**
     * Every RFP file name uploaded on a bid (research wave A03/A05, 12-Dec-2026, BR-08). The RFP_ROWS locator carries
     * the file name ("Ashcombe_Hale_RFP_requirements.csv / row 46") and bank file names usually embed the client's
     * name joined by "_" or "-", which the dictionary's name terms cannot match. The masker adds the whole file name
     * as one term so it leaves as [[FILE_n]] and is restored on the way back.
     */
    public List<String> rfpImportFileNames(long bidId) {
        return jdbc.sql("SELECT DISTINCT FILE_NAME FROM DS_BID_IMPORT WHERE BID_ID = :b AND FILE_NAME IS NOT NULL")
                .param("b", bidId).query(String.class).list();
    }

    /** The import to read: the one named in the job input (must belong to the bid), else the bid's current one. */
    public Optional<Map<String, Object>> rfpImport(long bidId, Long importId) {
        String sql = """
                SELECT IMPORT_ID, BID_ID, FILE_NAME, FILE_KIND, FILE_SHA256, SHEET_NAME, HEADER_ROW, STATUS, VERSION_NO
                  FROM DS_BID_IMPORT
                 WHERE BID_ID = :b""" + (importId != null ? " AND IMPORT_ID = :i" : " AND STATUS <> 'REPLACED'")
                + " ORDER BY IMPORT_ID DESC";
        var q = jdbc.sql(sql).param("b", bidId);
        if (importId != null) q = q.param("i", importId);
        List<Map<String, Object>> list = q.query((rs, n) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("importId", rs.getLong("IMPORT_ID"));
            m.put("bidId", rs.getLong("BID_ID"));
            m.put("fileName", rs.getString("FILE_NAME"));
            m.put("fileKind", rs.getString("FILE_KIND"));
            m.put("fileSha256", rs.getString("FILE_SHA256"));
            m.put("sheetName", rs.getString("SHEET_NAME"));
            m.put("headerRow", rs.getObject("HEADER_ROW"));
            m.put("status", rs.getString("STATUS"));
            m.put("version", rs.getLong("VERSION_NO"));
            return m;
        }).list();
        return list.stream().findFirst();
    }

    /** Rows of one import in the bank's order, with their primary key for provenance. */
    public List<Map<String, Object>> rfpRows(long importId) {
        return jdbc.sql("""
                SELECT IMPORT_ROW_ID, ROW_KEY, SORT_ORDER, SOURCE_ROWS, LINE_REF, SECTION_TEXT, SECTION_CODE, PRIORITY,
                       REQUIREMENT_TEXT, ORIGIN
                  FROM DS_BID_IMPORT_ROW WHERE IMPORT_ID = :i ORDER BY SORT_ORDER, ROW_KEY""")
                .param("i", importId)
                .query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("importRowId", rs.getLong("IMPORT_ROW_ID"));
                    m.put("rowKey", rs.getLong("ROW_KEY"));
                    m.put("sourceRows", rs.getString("SOURCE_ROWS"));
                    m.put("lineRef", rs.getString("LINE_REF"));
                    m.put("sectionText", rs.getString("SECTION_TEXT"));
                    m.put("sectionCode", rs.getString("SECTION_CODE"));
                    m.put("priority", rs.getString("PRIORITY"));
                    m.put("requirementText", rs.getString("REQUIREMENT_TEXT"));
                    m.put("origin", rs.getString("ORIGIN"));
                    return m;
                }).list();
    }

    /** Contact phones/emails of an organisation for masking (SpineDao.contacts filters ACTIVE; masking takes all). */
    public List<Map<String, Object>> allContactsForMasking(long orgId) {
        List<Map<String, Object>> out = new ArrayList<>();
        jdbc.sql("SELECT FULL_NAME, EMAIL, PHONE FROM DS_ORG_CONTACT WHERE ORG_ID = :o ORDER BY CONTACT_ID")
                .param("o", orgId).query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("fullName", rs.getString("FULL_NAME"));
                    m.put("email", rs.getString("EMAIL"));
                    m.put("phone", rs.getString("PHONE"));
                    return out.add(m);
                }).list();
        return out;
    }
}
