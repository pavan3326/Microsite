package com.intellect.dealstudio.bidsetup;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

/**
 * Bid set-up, RFP import and the bid's own scale. Reads of the bid itself go through the bid module's BidDao;
 * this DAO holds what set-up adds: opportunities, templates, the people a role may be given to, imports and the
 * scale copy. Named parameters only; no column name ever comes from a request.
 */
@Repository
public class BidSetupDao {

    private final JdbcClient jdbc;

    public BidSetupDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ------------------------------------------------------------------ records

    public record Opportunity(long id, String ref, String account, String title, String stage, String productLine,
                              String release, String region, String oppType, String timeZone, String buCode,
                              String bidRef) {
    }

    public record TemplateSection(String code, String name, String ownerRole) {
    }

    public record Template(long id, String code, String name, String description, String productLine,
                           List<TemplateSection> sections) {
    }

    public record ScaleCodeRow(String code, String label, BigDecimal score, String moneyRule, String note, int sort) {
    }

    public record Scale(long id, String code, String name, String scopeType, String scopeValue, long version) {
    }

    /** A person holding one role grant, with the grant's scope, to test against a bid's scope. */
    public record Holder(long userId, String login, String name, String roleCode, String buCode, String productLine,
                         String regionCode, String oppType) {
    }

    /** What set-up adds to the bid row. */
    public record SetupFacts(String timeZone, String templateCode, String templateName, String oppRef,
                             String scaleCode, String scaleScopeType) {
    }

    public record ImportRecord(long id, long bidId, String fileName, String fileKind, long fileSize, String sha256,
                               String sheetName, Integer headerRow, Integer colRef, Integer colSection,
                               Integer colRequirement, Integer colPriority, String status, Integer linesCreated,
                               long version, String createdBy) {
    }

    public record Row(long key, int sort, String sourceRows, String ref, String sectionText, String sectionCode,
                      String priority, String requirement, String origin) {
    }

    // ------------------------------------------------------------------ opportunities, templates, scales

    private static final String OPP_SELECT = """
            SELECT o.OPPORTUNITY_ID, o.OPP_REF, o.ACCOUNT_NAME, o.TITLE, o.STAGE_CODE, o.PRODUCT_LINE, o.PRODUCT_RELEASE,
                   o.REGION_CODE, o.OPP_TYPE, o.TIME_ZONE, o.BU_CODE,
                   (SELECT MIN(b.BID_REF) FROM DS_BID_BID b WHERE b.OPPORTUNITY_ID = o.OPPORTUNITY_ID)
              FROM DS_BID_OPPORTUNITY o
            """;

    public List<Opportunity> openOpportunities() {
        return jdbc.sql(OPP_SELECT + " WHERE o.STATUS = 'OPEN' ORDER BY o.ACCOUNT_NAME, o.OPP_REF")
                .query(BidSetupDao::opportunity).list();
    }

    public Optional<Opportunity> opportunity(String ref) {
        return jdbc.sql(OPP_SELECT + " WHERE o.OPP_REF = :r AND o.STATUS = 'OPEN'").param("r", ref).query(BidSetupDao::opportunity).optional();
    }

    /**
     * Holds the opportunity row until the transaction ends, so two people creating a bid for it at once go one after
     * the other and the second sees the first's bid. A no-op when there is no such opportunity.
     */
    public void lockOpportunity(String ref) {
        jdbc.sql("SELECT OPPORTUNITY_ID FROM DS_BID_OPPORTUNITY WHERE OPP_REF = :r FOR UPDATE").param("r", ref)
                .query(Long.class).list();
    }

    /**
     * Holds the bid row until the transaction ends (upload, first scale copy, commit), and answers the bid's scale as
     * it stands once the lock is held.
     */
    public long lockBid(long bidId) {
        return jdbc.sql("SELECT SCALE_ID FROM DS_BID_BID WHERE BID_ID = :b FOR UPDATE").param("b", bidId)
                .query(Long.class).single();
    }

    private static Opportunity opportunity(ResultSet rs, int n) throws SQLException {
        return new Opportunity(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                rs.getString(6), rs.getString(7), rs.getString(8), rs.getString(9), rs.getString(10), rs.getString(11),
                rs.getString(12));
    }

    public List<Template> templates() {
        Map<Long, List<TemplateSection>> sections = new LinkedHashMap<>();
        jdbc.sql("""
                SELECT TEMPLATE_ID, SECTION_CODE, SECTION_NAME, OWNER_ROLE FROM DS_BID_TEMPLATE_SECTION
                 ORDER BY TEMPLATE_ID, SORT_ORDER, SECTION_CODE""")
                .query((rs, n) -> sections.computeIfAbsent(rs.getLong(1), k -> new ArrayList<>())
                        .add(new TemplateSection(rs.getString(2), rs.getString(3), rs.getString(4))))
                .list();
        return jdbc.sql("""
                SELECT TEMPLATE_ID, TEMPLATE_CODE, TEMPLATE_NAME, DESCRIPTION, PRODUCT_LINE FROM DS_BID_TEMPLATE
                 ORDER BY SORT_ORDER, TEMPLATE_CODE""")
                .query((rs, n) -> new Template(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getString(5), List.copyOf(sections.getOrDefault(rs.getLong(1), List.of()))))
                .list();
    }

    public Optional<Template> template(String code) {
        return templates().stream().filter(t -> t.code().equals(code)).findFirst();
    }

    /** Library scales: every scale that is not one bid's own copy. */
    public List<Scale> libraryScales() {
        return jdbc.sql("""
                SELECT SCALE_ID, SCALE_CODE, SCALE_NAME, SCOPE_TYPE, SCOPE_VALUE, VERSION_NO FROM DS_BID_RESPONSE_SCALE
                 WHERE SCOPE_TYPE <> 'BID' ORDER BY SCALE_NAME, SCALE_CODE""")
                .query(BidSetupDao::scale).list();
    }

    public Optional<Scale> scale(long id) {
        return jdbc.sql("""
                SELECT SCALE_ID, SCALE_CODE, SCALE_NAME, SCOPE_TYPE, SCOPE_VALUE, VERSION_NO FROM DS_BID_RESPONSE_SCALE
                 WHERE SCALE_ID = :id""").param("id", id).query(BidSetupDao::scale).optional();
    }

    private static Scale scale(ResultSet rs, int n) throws SQLException {
        return new Scale(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getLong(6));
    }

    public List<ScaleCodeRow> scaleCodes(long scaleId) {
        return jdbc.sql("""
                SELECT BANK_CODE, LABEL, SCORE, MONEY_RULE, NOTE, SORT_ORDER FROM DS_BID_SCALE_CODE
                 WHERE SCALE_ID = :s ORDER BY SORT_ORDER, BANK_CODE""")
                .param("s", scaleId)
                .query((rs, n) -> new ScaleCodeRow(rs.getString(1), rs.getString(2), rs.getBigDecimal(3), rs.getString(4),
                        rs.getString(5), rs.getInt(6)))
                .list();
    }

    /** Our fit code to the bank's code. */
    public Map<String, String> scaleFits(long scaleId) {
        Map<String, String> out = new LinkedHashMap<>();
        jdbc.sql("SELECT OUR_FIT, BANK_CODE FROM DS_BID_SCALE_FIT WHERE SCALE_ID = :s")
                .param("s", scaleId).query((rs, n) -> out.put(rs.getString(1), rs.getString(2))).list();
        return out;
    }

    /** Copies a scale (codes and fit map) as one bid's own; returns the copy's id. */
    public long copyScale(Scale from, String bidRef, String buCode, String regionCode, String actor) {
        KeyHolder k = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_BID_RESPONSE_SCALE (SCALE_CODE, SCALE_NAME, REGION_CODE, BU_CODE, SCOPE_TYPE, SCOPE_VALUE,
                                                   CREATED_BY)
                VALUES (:c, :n, :r, :bu, 'BID', :ref, :by)""")
                .param("c", "BID:" + bidRef).param("n", from.name()).param("r", regionCode).param("bu", buCode)
                .param("ref", bidRef).param("by", actor)
                .update(k, "SCALE_ID");
        long id = k.getKey().longValue();
        jdbc.sql("""
                INSERT INTO DS_BID_SCALE_CODE (SCALE_ID, BANK_CODE, LABEL, SCORE, MONEY_RULE, NOTE, SORT_ORDER)
                SELECT :to, BANK_CODE, LABEL, SCORE, MONEY_RULE, NOTE, SORT_ORDER FROM DS_BID_SCALE_CODE WHERE SCALE_ID = :from""")
                .param("to", id).param("from", from.id()).update();
        jdbc.sql("""
                INSERT INTO DS_BID_SCALE_FIT (SCALE_ID, OUR_FIT, BANK_CODE)
                SELECT :to, OUR_FIT, BANK_CODE FROM DS_BID_SCALE_FIT WHERE SCALE_ID = :from""")
                .param("to", id).param("from", from.id()).update();
        return id;
    }

    public int bumpScale(long scaleId, long expectedVersion, String actor) {
        return jdbc.sql("""
                UPDATE DS_BID_RESPONSE_SCALE SET VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE SCALE_ID = :id AND VERSION_NO = :v""")
                .param("by", actor).param("id", scaleId).param("v", expectedVersion).update();
    }

    public void setFit(long scaleId, String fit, String bankCode) {
        int n = jdbc.sql("UPDATE DS_BID_SCALE_FIT SET BANK_CODE = :c WHERE SCALE_ID = :s AND OUR_FIT = :f")
                .param("c", bankCode).param("s", scaleId).param("f", fit).update();
        if (n == 0) {
            jdbc.sql("INSERT INTO DS_BID_SCALE_FIT (SCALE_ID, OUR_FIT, BANK_CODE) VALUES (:s, :f, :c)")
                    .param("c", bankCode).param("s", scaleId).param("f", fit).update();
        }
    }

    public void setMoneyRule(long scaleId, String bankCode, String rule) {
        jdbc.sql("UPDATE DS_BID_SCALE_CODE SET MONEY_RULE = :r WHERE SCALE_ID = :s AND BANK_CODE = :c")
                .param("r", rule).param("s", scaleId).param("c", bankCode).update();
    }

    public void pointBidAtScale(long bidId, long scaleId) {
        jdbc.sql("UPDATE DS_BID_BID SET SCALE_ID = :s WHERE BID_ID = :b").param("s", scaleId).param("b", bidId).update();
    }

    // ------------------------------------------------------------------ people

    /** Every active grant of these roles, valid today, outside any room. The caller filters by the bid's scope. */
    public List<Holder> holders(Set<String> roles) {
        return jdbc.sql("""
                SELECT u.USER_ID, u.LOGIN, u.DISPLAY_NAME, g.ROLE_CODE, g.BU_CODE, g.PRODUCT_LINE, g.REGION_CODE, g.OPP_TYPE
                  FROM DS_IAM_ROLE_GRANT g JOIN DS_IAM_USER u ON u.USER_ID = g.USER_ID
                 WHERE g.ROLE_CODE IN (:roles) AND u.STATUS = 'ACTIVE' AND g.ROOM_ID IS NULL
                   AND g.VALID_FROM <= CURRENT_TIMESTAMP
                   AND (g.VALID_TO IS NULL OR g.VALID_TO >= TRUNC(CURRENT_TIMESTAMP))
                 ORDER BY u.DISPLAY_NAME, u.LOGIN, g.ROLE_CODE""")
                .param("roles", roles)
                .query((rs, n) -> new Holder(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getString(5), rs.getString(6), rs.getString(7), rs.getString(8)))
                .list();
    }

    // ------------------------------------------------------------------ bids

    public List<String> bidRefsLike(String prefix) {
        return jdbc.sql("SELECT BID_REF FROM DS_BID_BID WHERE BID_REF LIKE :p").param("p", prefix + "%")
                .query(String.class).list();
    }

    public Optional<SetupFacts> setupFacts(long bidId) {
        return jdbc.sql("""
                SELECT b.TIME_ZONE, t.TEMPLATE_CODE, t.TEMPLATE_NAME, o.OPP_REF, s.SCALE_CODE, s.SCOPE_TYPE
                  FROM DS_BID_BID b
                  JOIN DS_BID_RESPONSE_SCALE s ON s.SCALE_ID = b.SCALE_ID
                  LEFT JOIN DS_BID_TEMPLATE t ON t.TEMPLATE_ID = b.TEMPLATE_ID
                  LEFT JOIN DS_BID_OPPORTUNITY o ON o.OPPORTUNITY_ID = b.OPPORTUNITY_ID
                 WHERE b.BID_ID = :b""")
                .param("b", bidId)
                .query((rs, n) -> new SetupFacts(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getString(5), rs.getString(6)))
                .optional();
    }

    public record NewBid(String ref, Opportunity opp, Instant dueAt, String timeZone, long scaleId, long templateId,
                         long bidManagerId, long commercialId, long productId, long finalApproverId, String actor) {
    }

    public long insertBid(NewBid b) {
        KeyHolder k = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_BID_BID (BID_REF, TITLE, ACCOUNT_NAME, PRODUCT_LINE, REGION_CODE, OPP_TYPE, STAGE_CODE,
                                        PRODUCT_RELEASE, DUE_AT, SCALE_ID, TOTAL_LINES, STATUS, BID_MANAGER_ID,
                                        COMMERCIAL_SIGNER_ID, PRODUCT_SIGNER_ID, FINAL_APPROVER_ID, BU_CODE, SCOPE_TYPE,
                                        SCOPE_VALUE, TIME_ZONE, TEMPLATE_ID, OPPORTUNITY_ID, CREATED_BY)
                VALUES (:ref, :title, :acct, :pl, :region, :type, :stage, :rel, :due, :scale, 0, 'OPEN', :mgr, :com, :prv,
                        :fap, :bu, 'PRODUCT_LINE', :pl, :tz, :tpl, :opp, :by)""")
                .param("ref", b.ref()).param("title", b.opp().title()).param("acct", b.opp().account())
                .param("pl", b.opp().productLine()).param("region", b.opp().region()).param("type", b.opp().oppType())
                .param("stage", b.opp().stage()).param("rel", b.opp().release()).param("due", Timestamp.from(b.dueAt()))
                .param("scale", b.scaleId()).param("mgr", b.bidManagerId()).param("com", b.commercialId())
                .param("prv", b.productId()).param("fap", b.finalApproverId()).param("bu", b.opp().buCode())
                .param("tz", b.timeZone()).param("tpl", b.templateId()).param("opp", b.opp().id()).param("by", b.actor())
                .update(k, "BID_ID");
        return k.getKey().longValue();
    }

    public void insertSection(long bidId, String code, String name, long ownerId, int sort, String bu, String pl, String actor) {
        jdbc.sql("""
                INSERT INTO DS_BID_SECTION (BID_ID, SECTION_CODE, SECTION_NAME, OWNER_ID, SORT_ORDER, BU_CODE, SCOPE_TYPE,
                                            SCOPE_VALUE, CREATED_BY)
                VALUES (:b, :c, :n, :o, :s, :bu, 'PRODUCT_LINE', :pl, :by)""")
                .param("b", bidId).param("c", code).param("n", name).param("o", ownerId).param("s", sort)
                .param("bu", bu).param("pl", pl).param("by", actor).update();
    }

    /** Adds a person to the deal team once; a person already on it keeps their first role. */
    public void addToTeam(long bidId, long userId, String teamRole, String actor) {
        jdbc.sql("""
                INSERT INTO DS_BID_TEAM (BID_ID, USER_ID, TEAM_ROLE, ADDED_BY)
                SELECT :b, :u, :r, :by FROM DUAL
                 WHERE NOT EXISTS (SELECT 1 FROM DS_BID_TEAM WHERE BID_ID = :b AND USER_ID = :u)""")
                .param("b", bidId).param("u", userId).param("r", teamRole).param("by", actor).update();
    }

    /**
     * 10-Dec-2026 write sweep: the sales lead reads the bid (DS-BID-01, 08, 10, 11) but was never put on its team, so a
     * new bid answered them with ACCESS-NOT-ON-TEAM. The sales leads already working the opportunity (its deal team,
     * holding an active SEL grant) join the bid team as "Sales lead". Their edit rights still come from field policy.
     */
    public void addSellersOf(long bidId, String oppRef, String actor) {
        jdbc.sql("""
                INSERT INTO DS_BID_TEAM (BID_ID, USER_ID, TEAM_ROLE, ADDED_BY)
                SELECT DISTINCT :b, t.USER_ID, 'Sales lead', :by FROM DS_WF_TEAM t
                 WHERE t.RESOURCE_ID = :opp
                   AND EXISTS (SELECT 1 FROM DS_IAM_ROLE_GRANT g WHERE g.USER_ID = t.USER_ID AND g.ROLE_CODE = 'SEL'
                                  AND g.VALID_FROM <= CURRENT_TIMESTAMP
                                  AND (g.VALID_TO IS NULL OR g.VALID_TO >= TRUNC(CURRENT_TIMESTAMP)))
                   AND NOT EXISTS (SELECT 1 FROM DS_BID_TEAM x WHERE x.BID_ID = :b AND x.USER_ID = t.USER_ID)""")
                .param("b", bidId).param("opp", oppRef).param("by", actor).update();
    }

    /** The bid's blended day rate (DS-BID-03, set by commercial). Not a setup change, so the bid's version stays. */
    public void setDayRate(long bidId, java.math.BigDecimal amount, String currency, String actor) {
        jdbc.sql("""
                UPDATE DS_BID_BID SET DAY_RATE = :a, DAY_RATE_CCY = :c, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE BID_ID = :b""")
                .param("a", amount).param("c", currency).param("by", actor).param("b", bidId).update();
    }

    public int updateBidSetup(long bidId, long expectedVersion, Instant dueAt, String timeZone, long productId,
                              long commercialId, Long finalApproverId, String actor) {
        return jdbc.sql("""
                UPDATE DS_BID_BID SET DUE_AT = :due, TIME_ZONE = :tz, PRODUCT_SIGNER_ID = :prv, COMMERCIAL_SIGNER_ID = :com,
                       FINAL_APPROVER_ID = :fap, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE BID_ID = :b AND VERSION_NO = :v""")
                .param("due", Timestamp.from(dueAt)).param("tz", timeZone).param("prv", productId).param("com", commercialId)
                .param("fap", finalApproverId).param("by", actor).param("b", bidId).param("v", expectedVersion).update();
    }

    public void touchBid(long bidId, String actor) {
        jdbc.sql("UPDATE DS_BID_BID SET VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP WHERE BID_ID = :b")
                .param("by", actor).param("b", bidId).update();
    }

    public void setSectionOwner(long bidId, String code, long ownerId, String actor) {
        jdbc.sql("""
                UPDATE DS_BID_SECTION SET OWNER_ID = :o, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE BID_ID = :b AND SECTION_CODE = :c""")
                .param("o", ownerId).param("by", actor).param("b", bidId).param("c", code).update();
    }

    public record OpenLine(String ref, long lineId) {
    }

    /** Lines of a section still with their previous owner and not yet signed or approved: they move with the section. */
    public List<OpenLine> movableLines(long bidId, String sectionCode, long previousOwnerId) {
        return jdbc.sql("""
                SELECT l.LINE_REF, l.LINE_ID FROM DS_BID_REQUIREMENT_LINE l JOIN DS_BID_SECTION s ON s.SECTION_ID = l.SECTION_ID
                 WHERE l.BID_ID = :b AND s.SECTION_CODE = :c AND l.OWNER_ID = :o AND l.STATUS IN ('DRAFTED','IN_EDIT','RETURNED')
                 ORDER BY l.SORT_ORDER""")
                .param("b", bidId).param("c", sectionCode).param("o", previousOwnerId)
                .query((rs, n) -> new OpenLine(rs.getString(1), rs.getLong(2))).list();
    }

    public void moveLine(long lineId, long ownerId, String actor) {
        jdbc.sql("""
                UPDATE DS_BID_REQUIREMENT_LINE SET OWNER_ID = :o, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by,
                       UPDATED_AT = SYSTIMESTAMP WHERE LINE_ID = :id""")
                .param("o", ownerId).param("by", actor).param("id", lineId).update();
    }

    public int lineCount(long bidId) {
        return jdbc.sql("SELECT COUNT(*) FROM DS_BID_REQUIREMENT_LINE WHERE BID_ID = :b").param("b", bidId)
                .query(Integer.class).single();
    }

    public Map<String, Long> sectionIds(long bidId) {
        Map<String, Long> out = new LinkedHashMap<>();
        jdbc.sql("SELECT SECTION_CODE, SECTION_ID FROM DS_BID_SECTION WHERE BID_ID = :b ORDER BY SORT_ORDER")
                .param("b", bidId).query((rs, n) -> out.put(rs.getString(1), rs.getLong(2))).list();
        return out;
    }

    public long insertLine(long bidId, long sectionId, String ref, int sort, String priority, String text, Long ownerId,
                           String bu, String pl, String actor) {
        KeyHolder k = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_BID_REQUIREMENT_LINE (BID_ID, SECTION_ID, LINE_REF, SORT_ORDER, PRIORITY, REQUIREMENT_TEXT,
                                                     STATUS, OWNER_ID, BU_CODE, SCOPE_TYPE, SCOPE_VALUE, CREATED_BY)
                VALUES (:b, :s, :ref, :sort, :pri, :txt, 'DRAFTED', :o, :bu, 'PRODUCT_LINE', :pl, :by)""")
                .param("b", bidId).param("s", sectionId).param("ref", ref).param("sort", sort).param("pri", priority)
                .param("txt", text).param("o", ownerId).param("bu", bu).param("pl", pl).param("by", actor)
                .update(k, "LINE_ID");
        return k.getKey().longValue();
    }

    /** Puts the library's proposal on a line just created by the import (LibraryMatcher). */
    public void applyMatch(long lineId, LibraryMatcher.Match m) {
        jdbc.sql("""
                UPDATE DS_BID_REQUIREMENT_LINE SET ANSWER_TEXT = :ans, OUR_FIT = :fit, BAND = :band, ORIGIN = 'LIBRARY',
                       SOURCE_WHERE = :sw, SOURCE_RELEASE = :sr, SOURCE_PASSAGE = :sp WHERE LINE_ID = :id""")
                .param("ans", m.answer()).param("fit", m.fit()).param("band", m.band()).param("sw", m.sourceWhere())
                .param("sr", m.sourceRelease()).param("sp", m.sourcePassage()).param("id", lineId).update();
    }

    public void setSectionTotal(long bidId, String code, int total) {
        jdbc.sql("UPDATE DS_BID_SECTION SET TOTAL_LINES = :t WHERE BID_ID = :b AND SECTION_CODE = :c")
                .param("t", total).param("b", bidId).param("c", code).update();
    }

    public void setBidTotal(long bidId, int total, String actor) {
        jdbc.sql("""
                UPDATE DS_BID_BID SET TOTAL_LINES = :t, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by,
                       UPDATED_AT = SYSTIMESTAMP WHERE BID_ID = :b""")
                .param("t", total).param("by", actor).param("b", bidId).update();
    }

    // ------------------------------------------------------------------ imports

    private static final String IMPORT_SELECT = """
            SELECT IMPORT_ID, BID_ID, FILE_NAME, FILE_KIND, FILE_SIZE, FILE_SHA256, SHEET_NAME, HEADER_ROW, COL_REF,
                   COL_SECTION, COL_REQUIREMENT, COL_PRIORITY, STATUS, LINES_CREATED, VERSION_NO, CREATED_BY
              FROM DS_BID_IMPORT
            """;

    /** The bid's current import: the newest one that was not replaced. */
    public Optional<ImportRecord> currentImport(long bidId) {
        return jdbc.sql(IMPORT_SELECT + " WHERE BID_ID = :b AND STATUS <> 'REPLACED' ORDER BY IMPORT_ID DESC")
                .param("b", bidId).query(BidSetupDao::importRecord).list().stream().findFirst();
    }

    public Optional<ImportRecord> importRecord(long bidId, long importId) {
        return jdbc.sql(IMPORT_SELECT + " WHERE BID_ID = :b AND IMPORT_ID = :i")
                .param("b", bidId).param("i", importId).query(BidSetupDao::importRecord).optional();
    }

    private static ImportRecord importRecord(ResultSet rs, int n) throws SQLException {
        return new ImportRecord(rs.getLong(1), rs.getLong(2), rs.getString(3), rs.getString(4), rs.getLong(5),
                rs.getString(6), rs.getString(7), (Integer) rs.getObject(8, Integer.class),
                (Integer) rs.getObject(9, Integer.class), (Integer) rs.getObject(10, Integer.class),
                (Integer) rs.getObject(11, Integer.class), (Integer) rs.getObject(12, Integer.class), rs.getString(13),
                (Integer) rs.getObject(14, Integer.class), rs.getLong(15), rs.getString(16));
    }

    public byte[] importContent(long importId) {
        return jdbc.sql("SELECT FILE_CONTENT FROM DS_BID_IMPORT WHERE IMPORT_ID = :i").param("i", importId)
                .query((rs, n) -> rs.getBytes(1)).single();
    }

    public void replaceOpenImports(long bidId, String actor) {
        jdbc.sql("""
                UPDATE DS_BID_IMPORT SET STATUS = 'REPLACED', VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by,
                       UPDATED_AT = SYSTIMESTAMP WHERE BID_ID = :b AND STATUS IN ('UPLOADED','MAPPED')""")
                .param("by", actor).param("b", bidId).update();
    }

    public long insertImport(long bidId, String fileName, String kind, long size, String sha, byte[] content,
                             String sheet, Integer headerRow, String actor) {
        KeyHolder k = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_BID_IMPORT (BID_ID, FILE_NAME, FILE_KIND, FILE_SIZE, FILE_SHA256, FILE_CONTENT, SHEET_NAME,
                                           HEADER_ROW, CREATED_BY)
                VALUES (:b, :fn, :k, :sz, :sha, :c, :sheet, :h, :by)""")
                .param("b", bidId).param("fn", fileName).param("k", kind).param("sz", size).param("sha", sha)
                .param("c", content).param("sheet", sheet).param("h", headerRow).param("by", actor)
                .update(k, "IMPORT_ID");
        return k.getKey().longValue();
    }

    /** Moves the import on one version; 0 when the version is stale or the import is not in one of the states. */
    public int bumpImport(long importId, long expectedVersion, Set<String> fromStatus, String toStatus, String actor) {
        return jdbc.sql("""
                UPDATE DS_BID_IMPORT SET STATUS = :to, VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE IMPORT_ID = :i AND VERSION_NO = :v AND STATUS IN (:from)""")
                .param("to", toStatus).param("by", actor).param("i", importId).param("v", expectedVersion)
                .param("from", fromStatus).update();
    }

    public void setMapping(long importId, int headerRow, int ref, Integer section, int requirement, Integer priority) {
        jdbc.sql("""
                UPDATE DS_BID_IMPORT SET HEADER_ROW = :h, COL_REF = :r, COL_SECTION = :s, COL_REQUIREMENT = :q, COL_PRIORITY = :p
                 WHERE IMPORT_ID = :i""")
                .param("h", headerRow).param("r", ref).param("s", section).param("q", requirement).param("p", priority)
                .param("i", importId).update();
    }

    public void markCommitted(long importId, int lines, String actor) {
        jdbc.sql("""
                UPDATE DS_BID_IMPORT SET LINES_CREATED = :n, COMMITTED_BY = :by, COMMITTED_AT = SYSTIMESTAMP
                 WHERE IMPORT_ID = :i""").param("n", lines).param("by", actor).param("i", importId).update();
    }

    public List<Row> rows(long importId) {
        return jdbc.sql("""
                SELECT ROW_KEY, SORT_ORDER, SOURCE_ROWS, LINE_REF, SECTION_TEXT, SECTION_CODE, PRIORITY, REQUIREMENT_TEXT, ORIGIN
                  FROM DS_BID_IMPORT_ROW WHERE IMPORT_ID = :i ORDER BY SORT_ORDER""")
                .param("i", importId)
                .query((rs, n) -> new Row(rs.getLong(1), rs.getInt(2), rs.getString(3), rs.getString(4), rs.getString(5),
                        rs.getString(6), rs.getString(7), rs.getString(8), rs.getString(9)))
                .list();
    }

    public void deleteRows(long importId) {
        jdbc.sql("DELETE FROM DS_BID_IMPORT_ROW WHERE IMPORT_ID = :i").param("i", importId).update();
    }

    /** Writes the rows as given (keys and order included), replacing what was there. */
    public void replaceRows(long importId, List<Row> rows) {
        deleteRows(importId);
        for (Row r : rows) {
            jdbc.sql("""
                    INSERT INTO DS_BID_IMPORT_ROW (IMPORT_ID, ROW_KEY, SORT_ORDER, SOURCE_ROWS, LINE_REF, SECTION_TEXT,
                                                   SECTION_CODE, PRIORITY, REQUIREMENT_TEXT, ORIGIN)
                    VALUES (:i, :k, :s, :src, :ref, :st, :sc, :p, :txt, :o)""")
                    .param("i", importId).param("k", r.key()).param("s", r.sort()).param("src", r.sourceRows())
                    .param("ref", r.ref()).param("st", r.sectionText()).param("sc", r.sectionCode())
                    .param("p", r.priority()).param("txt", r.requirement()).param("o", r.origin())
                    .update();
        }
    }

    public Map<String, Integer> expectedCounts(long importId) {
        Map<String, Integer> out = new LinkedHashMap<>();
        jdbc.sql("SELECT SECTION_CODE, EXPECTED_LINES FROM DS_BID_IMPORT_COUNT WHERE IMPORT_ID = :i")
                .param("i", importId).query((rs, n) -> out.put(rs.getString(1), rs.getInt(2))).list();
        return out;
    }

    public void replaceCounts(long importId, Map<String, Integer> counts) {
        jdbc.sql("DELETE FROM DS_BID_IMPORT_COUNT WHERE IMPORT_ID = :i").param("i", importId).update();
        counts.forEach((code, n) -> jdbc.sql("""
                INSERT INTO DS_BID_IMPORT_COUNT (IMPORT_ID, SECTION_CODE, EXPECTED_LINES) VALUES (:i, :c, :n)""")
                .param("i", importId).param("c", code).param("n", n).update());
    }
}
