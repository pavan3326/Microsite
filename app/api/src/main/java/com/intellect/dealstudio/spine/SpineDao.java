package com.intellect.dealstudio.spine;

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
 * Persistence for the Wave 2.5 Unified Information Architecture Spine:
 * Organisations, Contacts, Multi-Product Opportunity Mappings, Opportunity Stakeholders,
 * Prospect Knowledge Book Facts, and Cross-Module Change Impact records.
 */
@Repository
public class SpineDao {

    private final JdbcClient jdbc;

    public SpineDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ------------------------------------------------------------------ Organisations (F01 / F04)

    public List<Map<String, Object>> searchOrganisations(String query) {
        if (query == null || query.isBlank()) {
            return jdbc.sql("SELECT * FROM DS_ORG_ORGANISATION WHERE STATUS = 'ACTIVE' ORDER BY DISPLAY_NAME")
                    .query((rs, n) -> orgRow(rs)).list();
        }
        String q = "%" + query.trim().toLowerCase() + "%";
        return jdbc.sql("""
                SELECT * FROM DS_ORG_ORGANISATION
                 WHERE STATUS = 'ACTIVE'
                   AND (LOWER(DISPLAY_NAME) LIKE :q OR LOWER(LEGAL_NAME) LIKE :q
                        OR LOWER(COALESCE(DOMAIN_NAME, '')) LIKE :q OR LOWER(COALESCE(CRM_ID, '')) LIKE :q)
                 ORDER BY DISPLAY_NAME""")
                .param("q", q).query((rs, n) -> orgRow(rs)).list();
    }

    public Optional<Map<String, Object>> organisation(long orgId) {
        return jdbc.sql("SELECT * FROM DS_ORG_ORGANISATION WHERE ORG_ID = :id")
                .param("id", orgId).query((rs, n) -> orgRow(rs)).optional();
    }

    public List<Map<String, Object>> duplicateOrganisations(String displayName, String domain, String crmId) {
        String name = displayName == null || displayName.isBlank() ? null : displayName.trim().toLowerCase();
        String dom = domain == null || domain.isBlank() ? null : domain.trim().toLowerCase();
        String crm = crmId == null || crmId.isBlank() ? null : crmId.trim().toLowerCase();
        return jdbc.sql("""
                SELECT * FROM DS_ORG_ORGANISATION
                 WHERE STATUS = 'ACTIVE'
                   AND ((:name IS NOT NULL AND (LOWER(DISPLAY_NAME) = :name OR LOWER(LEGAL_NAME) = :name))
                     OR (:dom IS NOT NULL AND LOWER(DOMAIN_NAME) = :dom)
                     OR (:crm IS NOT NULL AND LOWER(CRM_ID) = :crm))
                 ORDER BY ORG_ID""")
                .param("name", name).param("dom", dom).param("crm", crm)
                .query((rs, n) -> orgRow(rs)).list();
    }

    public Map<String, Object> insertOrganisation(String ref, String legalName, String displayName, String countryCode,
                                                  String websiteUrl, String domain, String crmId, Long ownerId,
                                                  String buCode, String actor) {
        KeyHolder key = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_ORG_ORGANISATION (ORG_REF, LEGAL_NAME, DISPLAY_NAME, COUNTRY_CODE, WEBSITE_URL,
                                                 DOMAIN_NAME, CRM_ID, OWNER_ID, BU_CODE, CREATED_BY)
                VALUES (:ref, :legal, :display, :country, :web, :dom, :crm, :owner, :bu, :by)""")
                .param("ref", ref).param("legal", legalName).param("display", displayName)
                .param("country", countryCode).param("web", websiteUrl).param("dom", domain)
                .param("crm", crmId).param("owner", ownerId).param("bu", buCode == null ? "WEALTH" : buCode)
                .param("by", actor)
                .update(key, new String[] { "ORG_ID" });
        long id = key.getKey().longValue();
        return organisation(id).orElseThrow();
    }

    // ------------------------------------------------------------------ Contacts (F09)

    public List<Map<String, Object>> contacts(long orgId) {
        return jdbc.sql("SELECT * FROM DS_ORG_CONTACT WHERE ORG_ID = :org AND STATUS = 'ACTIVE' ORDER BY FULL_NAME")
                .param("org", orgId).query((rs, n) -> contactRow(rs)).list();
    }

    public Optional<Map<String, Object>> contact(long contactId) {
        return jdbc.sql("SELECT * FROM DS_ORG_CONTACT WHERE CONTACT_ID = :id")
                .param("id", contactId).query((rs, n) -> contactRow(rs)).optional();
    }

    public Optional<Map<String, Object>> contactByEmail(long orgId, String email) {
        if (email == null || email.isBlank()) return Optional.empty();
        return jdbc.sql("SELECT * FROM DS_ORG_CONTACT WHERE ORG_ID = :org AND LOWER(EMAIL) = LOWER(:email) AND STATUS = 'ACTIVE' FETCH FIRST 1 ROWS ONLY")
                .param("org", orgId).param("email", email.trim()).query((rs, n) -> contactRow(rs)).optional();
    }

    public Map<String, Object> insertContact(String ref, long orgId, String fullName, String jobTitle, String department,
                                             String email, String phone, String locale, String actor) {
        KeyHolder key = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_ORG_CONTACT (CONTACT_REF, ORG_ID, FULL_NAME, JOB_TITLE, DEPARTMENT, EMAIL, PHONE, LOCALE, CREATED_BY)
                VALUES (:ref, :org, :name, :title, :dept, :email, :phone, :loc, :by)""")
                .param("ref", ref).param("org", orgId).param("name", fullName).param("title", jobTitle)
                .param("dept", department).param("email", email).param("phone", phone)
                .param("loc", locale == null || locale.isBlank() ? "en-GB" : locale).param("by", actor)
                .update(key, new String[] { "CONTACT_ID" });
        return contact(key.getKey().longValue()).orElseThrow();
    }

    // ------------------------------------------------------------------ Opportunity Links

    public Optional<Map<String, Object>> opportunitySummary(String oppRef) {
        return jdbc.sql("""
                SELECT OPP_REF, ORG_ID, ACCOUNT_NAME, CONTACT_NAME, TOPIC, PRODUCT_PILLAR, STAGE, OUTCOME,
                       OWNER_NAME, EST_REVENUE, CURRENCY_CODE, VERSION_NO
                  FROM DS_PUR_OPPORTUNITY WHERE OPP_REF = :ref""")
                .param("ref", oppRef).query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("ref", rs.getString("OPP_REF"));
                    m.put("orgId", rs.getObject("ORG_ID") == null ? null : rs.getLong("ORG_ID"));
                    m.put("accountName", rs.getString("ACCOUNT_NAME"));
                    m.put("contactName", rs.getString("CONTACT_NAME"));
                    m.put("topic", rs.getString("TOPIC"));
                    m.put("productPillar", rs.getString("PRODUCT_PILLAR"));
                    m.put("stage", rs.getString("STAGE"));
                    m.put("outcome", rs.getString("OUTCOME"));
                    m.put("ownerName", rs.getString("OWNER_NAME"));
                    m.put("estRevenue", rs.getObject("EST_REVENUE"));
                    m.put("currency", rs.getString("CURRENCY_CODE"));
                    m.put("version", rs.getLong("VERSION_NO"));
                    return m;
                }).optional();
    }

    public void linkOpportunityOrg(String oppRef, long orgId) {
        jdbc.sql("UPDATE DS_PUR_OPPORTUNITY SET ORG_ID = :org WHERE OPP_REF = :ref")
                .param("org", orgId).param("ref", oppRef).update();
    }

    public void linkRoom(String roomRef, Long orgId, String oppRef) {
        jdbc.sql("UPDATE DS_PUR_ROOM SET ORG_ID = COALESCE(:org, ORG_ID), OPP_REF = COALESCE(:opp, OPP_REF) WHERE ROOM_ID = :ref")
                .param("org", orgId).param("opp", oppRef).param("ref", roomRef).update();
        jdbc.sql("UPDATE DS_ROOM_ROOM SET ORG_ID = COALESCE(:org, ORG_ID), OPP_REF = COALESCE(:opp, OPP_REF) WHERE ROOM_REF = :ref")
                .param("org", orgId).param("opp", oppRef).param("ref", roomRef).update();
    }

    public List<Map<String, Object>> linkedRooms(String oppRef) {
        return jdbc.sql("""
                SELECT ROOM_REF, TITLE, BANK_NAME, STATUS, LIVE_VERSION
                  FROM DS_ROOM_ROOM WHERE OPP_REF = :opp ORDER BY ROOM_ID""")
                .param("opp", oppRef).query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("roomRef", rs.getString("ROOM_REF"));
                    m.put("title", rs.getString("TITLE"));
                    m.put("bank", rs.getString("BANK_NAME"));
                    m.put("status", rs.getString("STATUS"));
                    m.put("liveVersion", rs.getObject("LIVE_VERSION"));
                    return m;
                }).list();
    }

    public List<Map<String, Object>> linkedBids(String oppRef) {
        return jdbc.sql("""
                SELECT BID_REF, TITLE, ACCOUNT_NAME, STAGE_CODE, PRODUCT_LINE
                  FROM DS_BID_BID WHERE OPP_REF = :opp ORDER BY BID_ID""")
                .param("opp", oppRef).query((rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("bidRef", rs.getString("BID_REF"));
                    m.put("title", rs.getString("TITLE"));
                    m.put("accountName", rs.getString("ACCOUNT_NAME"));
                    m.put("stage", rs.getString("STAGE_CODE"));
                    m.put("productLine", rs.getString("PRODUCT_LINE"));
                    return m;
                }).list();
    }

    // ------------------------------------------------------------------ Multi-Product Opportunity Mapping (F05)

    public List<Map<String, Object>> opportunityProducts(String oppRef) {
        return jdbc.sql("SELECT * FROM DS_OPP_PRODUCT WHERE OPP_REF = :opp ORDER BY OPP_PRODUCT_ID")
                .param("opp", oppRef).query((rs, n) -> oppProductRow(rs)).list();
    }

    public Optional<Map<String, Object>> opportunityProduct(long id) {
        return jdbc.sql("SELECT * FROM DS_OPP_PRODUCT WHERE OPP_PRODUCT_ID = :id")
                .param("id", id).query((rs, n) -> oppProductRow(rs)).optional();
    }

    public void demotePrimaryProducts(String oppRef, String actor) {
        jdbc.sql("""
                UPDATE DS_OPP_PRODUCT SET ASSOC_ROLE = 'SECONDARY', VERSION_NO = VERSION_NO + 1,
                       UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE OPP_REF = :opp AND ASSOC_ROLE = 'PRIMARY'""")
                .param("by", actor).param("opp", oppRef).update();
    }

    public Map<String, Object> insertOpportunityProduct(String oppRef, String productCode, String productName,
                                                        String candidateVersion, String assocRole, String scopeStatus,
                                                        Long fitmentOwnerId, String justification, String actor) {
        KeyHolder key = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_OPP_PRODUCT (OPP_REF, PRODUCT_CODE, PRODUCT_NAME, CANDIDATE_VERSION, ASSOC_ROLE,
                                            SCOPE_STATUS, FITMENT_OWNER_ID, JUSTIFICATION, CREATED_BY)
                VALUES (:opp, :code, :name, :ver, :role, :status, :owner, :just, :by)""")
                .param("opp", oppRef).param("code", productCode).param("name", productName)
                .param("ver", candidateVersion).param("role", assocRole).param("status", scopeStatus)
                .param("owner", fitmentOwnerId).param("just", justification).param("by", actor)
                .update(key, new String[] { "OPP_PRODUCT_ID" });
        return opportunityProduct(key.getKey().longValue()).orElseThrow();
    }

    public int updateOpportunityProduct(long id, long expectedVersion, String assocRole, String scopeStatus,
                                        String candidateVersion, String justification, String actor) {
        return jdbc.sql("""
                UPDATE DS_OPP_PRODUCT
                   SET ASSOC_ROLE = :role, SCOPE_STATUS = :status, CANDIDATE_VERSION = :ver,
                       JUSTIFICATION = :just, VERSION_NO = VERSION_NO + 1,
                       UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE OPP_PRODUCT_ID = :id AND VERSION_NO = :ev""")
                .param("role", assocRole).param("status", scopeStatus).param("ver", candidateVersion)
                .param("just", justification).param("by", actor).param("id", id).param("ev", expectedVersion)
                .update();
    }

    // ------------------------------------------------------------------ Opportunity Stakeholders (F09)

    public List<Map<String, Object>> stakeholders(String oppRef) {
        return jdbc.sql("""
                SELECT s.*, c.CONTACT_REF, c.FULL_NAME, c.JOB_TITLE, c.DEPARTMENT, c.EMAIL, c.PHONE, c.LOCALE,
                       (SELECT MAX(g.STATUS) FROM DS_IAM_GUEST g
                          JOIN DS_ROOM_ROOM r ON r.ROOM_ID = g.ROOM_ID
                         WHERE r.OPP_REF = s.OPP_REF AND LOWER(g.EMAIL) = LOWER(c.EMAIL)) AS GUEST_INVITE_STATE
                  FROM DS_OPP_STAKEHOLDER s
                  JOIN DS_ORG_CONTACT c ON c.CONTACT_ID = s.CONTACT_ID
                 WHERE s.OPP_REF = :opp
                 ORDER BY s.STAKEHOLDER_ID""")
                .param("opp", oppRef).query((rs, n) -> stakeholderRow(rs)).list();
    }

    public Optional<Map<String, Object>> stakeholder(long stakeholderId) {
        return jdbc.sql("""
                SELECT s.*, c.CONTACT_REF, c.FULL_NAME, c.JOB_TITLE, c.DEPARTMENT, c.EMAIL, c.PHONE, c.LOCALE,
                       (SELECT MAX(g.STATUS) FROM DS_IAM_GUEST g
                          JOIN DS_ROOM_ROOM r ON r.ROOM_ID = g.ROOM_ID
                         WHERE r.OPP_REF = s.OPP_REF AND LOWER(g.EMAIL) = LOWER(c.EMAIL)) AS GUEST_INVITE_STATE
                  FROM DS_OPP_STAKEHOLDER s
                  JOIN DS_ORG_CONTACT c ON c.CONTACT_ID = s.CONTACT_ID
                 WHERE s.STAKEHOLDER_ID = :id""")
                .param("id", stakeholderId).query((rs, n) -> stakeholderRow(rs)).optional();
    }

    public Map<String, Object> insertStakeholder(String oppRef, long contactId, String pursuitRole,
                                                 String authorityStatus, String authorityType, String influence,
                                                 String sentiment, Long relationshipOwnerId, String sourceType,
                                                 String notesInternal, String actor) {
        KeyHolder key = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_OPP_STAKEHOLDER (OPP_REF, CONTACT_ID, PURSUIT_ROLE, AUTHORITY_STATUS, AUTHORITY_TYPE,
                                                INFLUENCE, SENTIMENT, RELATIONSHIP_OWNER_ID, SOURCE_TYPE,
                                                LAST_CONFIRMED_AT, NOTES_INTERNAL, CREATED_BY)
                VALUES (:opp, :cid, :role, :auth, :atype, :inf, :sent, :owner, :src,
                        CASE WHEN :auth = 'CONFIRMED' THEN SYSTIMESTAMP ELSE NULL END, :notes, :by)""")
                .param("opp", oppRef).param("cid", contactId).param("role", pursuitRole)
                .param("auth", authorityStatus).param("atype", authorityType).param("inf", influence)
                .param("sent", sentiment).param("owner", relationshipOwnerId).param("src", sourceType)
                .param("notes", notesInternal).param("by", actor)
                .update(key, new String[] { "STAKEHOLDER_ID" });
        return stakeholder(key.getKey().longValue()).orElseThrow();
    }

    public int updateStakeholder(long id, long expectedVersion, String pursuitRole, String authorityStatus,
                                 String authorityType, String influence, String sentiment, String notesInternal,
                                 String actor) {
        return jdbc.sql("""
                UPDATE DS_OPP_STAKEHOLDER
                   SET PURSUIT_ROLE = :role, AUTHORITY_STATUS = :auth, AUTHORITY_TYPE = :atype,
                       INFLUENCE = :inf, SENTIMENT = :sent, NOTES_INTERNAL = :notes,
                       LAST_CONFIRMED_AT = CASE WHEN :auth = 'CONFIRMED' THEN SYSTIMESTAMP ELSE LAST_CONFIRMED_AT END,
                       VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE STAKEHOLDER_ID = :id AND VERSION_NO = :ev""")
                .param("role", pursuitRole).param("auth", authorityStatus).param("atype", authorityType)
                .param("inf", influence).param("sent", sentiment).param("notes", notesInternal)
                .param("by", actor).param("id", id).param("ev", expectedVersion)
                .update();
    }

    // ------------------------------------------------------------------ Prospect Knowledge Book Facts (F10)

    public List<Map<String, Object>> factsForOpportunity(long orgId, String oppRef) {
        return jdbc.sql("""
                SELECT * FROM DS_KNW_FACT
                 WHERE ORG_ID = :org AND (OPP_REF IS NULL OR OPP_REF = :opp)
                 ORDER BY FACT_ID DESC""")
                .param("org", orgId).param("opp", oppRef).query((rs, n) -> factRow(rs)).list();
    }

    public Optional<Map<String, Object>> fact(long factId) {
        return jdbc.sql("SELECT * FROM DS_KNW_FACT WHERE FACT_ID = :id")
                .param("id", factId).query((rs, n) -> factRow(rs)).optional();
    }

    public Map<String, Object> insertFact(String ref, long orgId, String oppRef, String category, String statement,
                                          String factKind, String sourceRef, String sourceLocator, String visibility,
                                          Long ownerId, String actor) {
        KeyHolder key = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_KNW_FACT (FACT_REF, ORG_ID, OPP_REF, CATEGORY, STATEMENT, FACT_KIND,
                                         SOURCE_REF, SOURCE_LOCATOR, STATUS, VISIBILITY, OWNER_ID, CREATED_BY)
                VALUES (:ref, :org, :opp, :cat, :stmt, :kind, :src, :loc, 'SUGGESTED', :vis, :owner, :by)""")
                .param("ref", ref).param("org", orgId).param("opp", oppRef).param("cat", category)
                .param("stmt", statement).param("kind", factKind).param("src", sourceRef)
                .param("loc", sourceLocator).param("vis", visibility).param("owner", ownerId).param("by", actor)
                .update(key, new String[] { "FACT_ID" });
        return fact(key.getKey().longValue()).orElseThrow();
    }

    public int updateFactStatus(long factId, long expectedVersion, String status, String visibility, String actor) {
        return jdbc.sql("""
                UPDATE DS_KNW_FACT
                   SET STATUS = :status, VISIBILITY = :vis,
                       VERIFIED_BY = CASE WHEN :status = 'VERIFIED' THEN :by ELSE VERIFIED_BY END,
                       VERIFIED_AT = CASE WHEN :status = 'VERIFIED' THEN SYSTIMESTAMP ELSE VERIFIED_AT END,
                       VERSION_NO = VERSION_NO + 1, UPDATED_BY = :by, UPDATED_AT = SYSTIMESTAMP
                 WHERE FACT_ID = :id AND VERSION_NO = :ev""")
                .param("status", status).param("vis", visibility).param("by", actor)
                .param("id", factId).param("ev", expectedVersion)
                .update();
    }

    // ------------------------------------------------------------------ Change Impact Records (F34)

    public List<Map<String, Object>> impacts(String oppRef) {
        return jdbc.sql("SELECT * FROM DS_CHG_IMPACT WHERE OPP_REF = :opp ORDER BY IMPACT_ID DESC")
                .param("opp", oppRef).query((rs, n) -> impactRow(rs)).list();
    }

    public Map<String, Object> insertImpact(String oppRef, String eventType, String sourceType, String sourceId,
                                            String targetType, String targetId, String summary, Long ownerId,
                                            String actor) {
        KeyHolder key = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_CHG_IMPACT (OPP_REF, EVENT_TYPE, SOURCE_OBJECT_TYPE, SOURCE_OBJECT_ID,
                                           TARGET_OBJECT_TYPE, TARGET_OBJECT_ID, SUMMARY, STATUS, OWNER_ID, CREATED_BY)
                VALUES (:opp, :ev, :st, :sid, :tt, :tid, :sum, 'OPEN', :owner, :by)""")
                .param("opp", oppRef).param("ev", eventType).param("st", sourceType).param("sid", sourceId)
                .param("tt", targetType).param("tid", targetId).param("sum", summary).param("owner", ownerId)
                .param("by", actor)
                .update(key, new String[] { "IMPACT_ID" });
        long id = key.getKey().longValue();
        return jdbc.sql("SELECT * FROM DS_CHG_IMPACT WHERE IMPACT_ID = :id").param("id", id)
                .query((rs, n) -> impactRow(rs)).single();
    }

    public int resolveImpact(long impactId, String status, String actor) {
        return jdbc.sql("""
                UPDATE DS_CHG_IMPACT
                   SET STATUS = :status, RESOLVED_BY = :by, RESOLVED_AT = SYSTIMESTAMP
                 WHERE IMPACT_ID = :id""")
                .param("status", status).param("by", actor).param("id", impactId).update();
    }

    // ------------------------------------------------------------------ Row Mappers

    private static Map<String, Object> orgRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("ORG_ID"));
        m.put("ref", rs.getString("ORG_REF"));
        m.put("legalName", rs.getString("LEGAL_NAME"));
        m.put("displayName", rs.getString("DISPLAY_NAME"));
        m.put("countryCode", rs.getString("COUNTRY_CODE"));
        m.put("websiteUrl", rs.getString("WEBSITE_URL"));
        m.put("domain", rs.getString("DOMAIN_NAME"));
        m.put("crmId", rs.getString("CRM_ID"));
        m.put("status", rs.getString("STATUS"));
        m.put("buCode", rs.getString("BU_CODE"));
        m.put("version", rs.getLong("VERSION_NO"));
        return m;
    }

    private static Map<String, Object> contactRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("CONTACT_ID"));
        m.put("ref", rs.getString("CONTACT_REF"));
        m.put("orgId", rs.getLong("ORG_ID"));
        m.put("fullName", rs.getString("FULL_NAME"));
        m.put("jobTitle", rs.getString("JOB_TITLE"));
        m.put("department", rs.getString("DEPARTMENT"));
        m.put("email", rs.getString("EMAIL"));
        m.put("phone", rs.getString("PHONE"));
        m.put("locale", rs.getString("LOCALE"));
        m.put("status", rs.getString("STATUS"));
        m.put("version", rs.getLong("VERSION_NO"));
        return m;
    }

    private static Map<String, Object> oppProductRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("OPP_PRODUCT_ID"));
        m.put("oppRef", rs.getString("OPP_REF"));
        m.put("productCode", rs.getString("PRODUCT_CODE"));
        m.put("productName", rs.getString("PRODUCT_NAME"));
        m.put("candidateVersion", rs.getString("CANDIDATE_VERSION"));
        m.put("assocRole", rs.getString("ASSOC_ROLE"));
        m.put("scopeStatus", rs.getString("SCOPE_STATUS"));
        m.put("fitmentOwnerId", rs.getObject("FITMENT_OWNER_ID"));
        m.put("justification", rs.getString("JUSTIFICATION"));
        m.put("version", rs.getLong("VERSION_NO"));
        return m;
    }

    private static Map<String, Object> stakeholderRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("STAKEHOLDER_ID"));
        m.put("oppRef", rs.getString("OPP_REF"));
        m.put("contactId", rs.getLong("CONTACT_ID"));
        m.put("contactRef", rs.getString("CONTACT_REF"));
        m.put("fullName", rs.getString("FULL_NAME"));
        m.put("jobTitle", rs.getString("JOB_TITLE"));
        m.put("department", rs.getString("DEPARTMENT"));
        m.put("email", rs.getString("EMAIL"));
        m.put("pursuitRole", rs.getString("PURSUIT_ROLE"));
        m.put("authorityStatus", rs.getString("AUTHORITY_STATUS"));
        m.put("authorityType", rs.getString("AUTHORITY_TYPE"));
        m.put("influence", rs.getString("INFLUENCE"));
        m.put("sentiment", rs.getString("SENTIMENT"));
        m.put("sourceType", rs.getString("SOURCE_TYPE"));
        m.put("invitationState", rs.getString("GUEST_INVITE_STATE") == null ? "NOT_INVITED" : rs.getString("GUEST_INVITE_STATE"));
        m.put("notesInternal", rs.getString("NOTES_INTERNAL"));
        m.put("lastConfirmedAt", iso(rs.getTimestamp("LAST_CONFIRMED_AT")));
        m.put("version", rs.getLong("VERSION_NO"));
        return m;
    }

    private static Map<String, Object> factRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("FACT_ID"));
        m.put("ref", rs.getString("FACT_REF"));
        m.put("orgId", rs.getLong("ORG_ID"));
        m.put("oppRef", rs.getString("OPP_REF"));
        m.put("scope", rs.getString("OPP_REF") == null ? "ORGANISATION" : "OPPORTUNITY");
        m.put("category", rs.getString("CATEGORY"));
        m.put("statement", rs.getString("STATEMENT"));
        m.put("factKind", rs.getString("FACT_KIND"));
        m.put("sourceRef", rs.getString("SOURCE_REF"));
        m.put("sourceLocator", rs.getString("SOURCE_LOCATOR"));
        m.put("status", rs.getString("STATUS"));
        m.put("visibility", rs.getString("VISIBILITY"));
        m.put("verifiedBy", rs.getString("VERIFIED_BY"));
        m.put("verifiedAt", iso(rs.getTimestamp("VERIFIED_AT")));
        m.put("version", rs.getLong("VERSION_NO"));
        return m;
    }

    private static Map<String, Object> impactRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("IMPACT_ID"));
        m.put("oppRef", rs.getString("OPP_REF"));
        m.put("eventType", rs.getString("EVENT_TYPE"));
        m.put("sourceObjectType", rs.getString("SOURCE_OBJECT_TYPE"));
        m.put("sourceObjectId", rs.getString("SOURCE_OBJECT_ID"));
        m.put("targetObjectType", rs.getString("TARGET_OBJECT_TYPE"));
        m.put("targetObjectId", rs.getString("TARGET_OBJECT_ID"));
        m.put("summary", rs.getString("SUMMARY"));
        m.put("status", rs.getString("STATUS"));
        m.put("createdBy", rs.getString("CREATED_BY"));
        m.put("createdAt", iso(rs.getTimestamp("CREATED_AT")));
        m.put("resolvedBy", rs.getString("RESOLVED_BY"));
        m.put("resolvedAt", iso(rs.getTimestamp("RESOLVED_AT")));
        return m;
    }

    private static String iso(Timestamp ts) {
        return ts == null ? null : Instant.ofEpochMilli(ts.getTime()).toString();
    }
}
