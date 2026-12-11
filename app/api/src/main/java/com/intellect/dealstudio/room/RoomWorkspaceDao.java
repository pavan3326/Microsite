package com.intellect.dealstudio.room;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Relational persistence for Deal Room workspace state (V247).
 *
 * <p>Replaces the single-document JSON blobs ("room" and "room:&lt;id&gt;") in DS_WF_DOCUMENT with
 * per-area tables (brand, infrastructure, NDA, proposal, sandbox, fallback selection, and demo documents),
 * each with row-level locking ({@code FOR UPDATE}) and optimistic concurrency checks ({@code VERSION_NO}).
 */
@Repository
public class RoomWorkspaceDao {

    private static final TypeReference<List<String>> STRING_LIST_TYPE = new TypeReference<>() { };

    private final JdbcClient jdbc;
    private final ObjectMapper json;

    public RoomWorkspaceDao(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    // ------------------------------------------------------------------ Brand

    public Optional<Map<String, Object>> findBrand(String workspaceKey) {
        return jdbc.sql("SELECT * FROM DS_ROOM_WS_BRAND WHERE WORKSPACE_KEY = :key")
                .param("key", workspaceKey)
                .query((rs, n) -> brandRow(rs))
                .optional();
    }

    public Map<String, Object> lockOrSeedBrand(String workspaceKey, Map<String, Object> seed) {
        Optional<Map<String, Object>> existing = lockBrand(workspaceKey);
        if (existing.isPresent()) return existing.get();
        try {
            insertBrand(workspaceKey, seed);
        } catch (DataIntegrityViolationException ignored) {
            // Concurrent insert won; fall through to lock the persisted row.
        }
        return lockBrand(workspaceKey).orElseThrow();
    }

    public boolean updateBrand(String workspaceKey, Map<String, Object> brand, int expectedVersion) {
        return jdbc.sql("""
                UPDATE DS_ROOM_WS_BRAND
                   SET VERSION_NO = :version,
                       BANK_NAME = :bankName,
                       PRIMARY_COLOR = :primaryColor,
                       ACCENT_COLOR = :accentColor,
                       PALETTE_ID = :paletteId,
                       LOGO_TEXT = :logoText,
                       LOGO_DATA_URL = :logoDataUrl,
                       UPDATED_BY = :updatedBy,
                       UPDATED_AT = :updatedAt
                 WHERE WORKSPACE_KEY = :key AND VERSION_NO = :expected""")
                .param("version", toInt(brand.get("version"), expectedVersion + 1))
                .param("bankName", text(brand.get("bankName")))
                .param("primaryColor", text(brand.get("primaryColor")))
                .param("accentColor", text(brand.get("accentColor")))
                .param("paletteId", text(brand.get("paletteId")))
                .param("logoText", text(brand.get("logoText")))
                .param("logoDataUrl", text(brand.get("logoDataUrl")))
                .param("updatedBy", text(brand.get("updatedBy")))
                .param("updatedAt", utc(brand.get("updatedAt")))
                .param("key", workspaceKey)
                .param("expected", expectedVersion)
                .update() == 1;
    }

    private Optional<Map<String, Object>> lockBrand(String workspaceKey) {
        return jdbc.sql("SELECT * FROM DS_ROOM_WS_BRAND WHERE WORKSPACE_KEY = :key FOR UPDATE")
                .param("key", workspaceKey)
                .query((rs, n) -> brandRow(rs))
                .optional();
    }

    private void insertBrand(String workspaceKey, Map<String, Object> brand) {
        jdbc.sql("""
                INSERT INTO DS_ROOM_WS_BRAND (
                    WORKSPACE_KEY, VERSION_NO, BANK_NAME, PRIMARY_COLOR, ACCENT_COLOR,
                    PALETTE_ID, LOGO_TEXT, LOGO_DATA_URL, UPDATED_BY, UPDATED_AT
                ) VALUES (
                    :key, :version, :bankName, :primaryColor, :accentColor,
                    :paletteId, :logoText, :logoDataUrl, :updatedBy, :updatedAt
                )""")
                .param("key", workspaceKey)
                .param("version", toInt(brand.get("version"), 1))
                .param("bankName", text(brand.get("bankName")))
                .param("primaryColor", text(brand.get("primaryColor")))
                .param("accentColor", text(brand.get("accentColor")))
                .param("paletteId", text(brand.get("paletteId")))
                .param("logoText", text(brand.get("logoText")))
                .param("logoDataUrl", text(brand.get("logoDataUrl")))
                .param("updatedBy", text(brand.get("updatedBy")))
                .param("updatedAt", utc(brand.get("updatedAt")))
                .update();
    }

    // ------------------------------------------------------------------ Infrastructure

    public Optional<Map<String, Object>> findInfrastructure(String workspaceKey) {
        return jdbc.sql("SELECT * FROM DS_ROOM_WS_INFRA WHERE WORKSPACE_KEY = :key")
                .param("key", workspaceKey)
                .query((rs, n) -> infraRow(rs))
                .optional();
    }

    public Map<String, Object> lockOrSeedInfrastructure(String workspaceKey, Map<String, Object> seed) {
        Optional<Map<String, Object>> existing = lockInfrastructure(workspaceKey);
        if (existing.isPresent()) return existing.get();
        try {
            insertInfrastructure(workspaceKey, seed);
        } catch (DataIntegrityViolationException ignored) {
            // Concurrent insert won; fall through to lock the persisted row.
        }
        return lockInfrastructure(workspaceKey).orElseThrow();
    }

    public boolean updateInfrastructure(String workspaceKey, Map<String, Object> infra, int expectedVersion) {
        @SuppressWarnings("unchecked")
        Map<String, Object> choices = infra.get("choices") instanceof Map<?, ?> m
                ? (Map<String, Object>) m : Map.of();
        return jdbc.sql("""
                UPDATE DS_ROOM_WS_INFRA
                   SET VERSION_NO = :version,
                       HOSTING = :hosting,
                       REGION = :region,
                       DATABASE_OPT = :databaseOpt,
                       ADVISERS = :advisers,
                       CLIENTS = :clients,
                       RESILIENCE = :resilience,
                       ENVIRONMENTS = :environments,
                       UPDATED_BY = :updatedBy,
                       UPDATED_AT = :updatedAt
                 WHERE WORKSPACE_KEY = :key AND VERSION_NO = :expected""")
                .param("version", toInt(infra.get("version"), expectedVersion + 1))
                .param("hosting", text(choices.get("hosting")))
                .param("region", text(choices.get("region")))
                .param("databaseOpt", text(choices.get("database")))
                .param("advisers", toInt(choices.get("advisers"), 0))
                .param("clients", toInt(choices.get("clients"), 0))
                .param("resilience", text(choices.get("resilience")))
                .param("environments", text(choices.get("environments")))
                .param("updatedBy", text(infra.get("updatedBy")))
                .param("updatedAt", utc(infra.get("updatedAt")))
                .param("key", workspaceKey)
                .param("expected", expectedVersion)
                .update() == 1;
    }

    private Optional<Map<String, Object>> lockInfrastructure(String workspaceKey) {
        return jdbc.sql("SELECT * FROM DS_ROOM_WS_INFRA WHERE WORKSPACE_KEY = :key FOR UPDATE")
                .param("key", workspaceKey)
                .query((rs, n) -> infraRow(rs))
                .optional();
    }

    private void insertInfrastructure(String workspaceKey, Map<String, Object> infra) {
        @SuppressWarnings("unchecked")
        Map<String, Object> choices = infra.get("choices") instanceof Map<?, ?> m
                ? (Map<String, Object>) m : Map.of();
        jdbc.sql("""
                INSERT INTO DS_ROOM_WS_INFRA (
                    WORKSPACE_KEY, VERSION_NO, HOSTING, REGION, DATABASE_OPT,
                    ADVISERS, CLIENTS, RESILIENCE, ENVIRONMENTS, UPDATED_BY, UPDATED_AT
                ) VALUES (
                    :key, :version, :hosting, :region, :databaseOpt,
                    :advisers, :clients, :resilience, :environments, :updatedBy, :updatedAt
                )""")
                .param("key", workspaceKey)
                .param("version", toInt(infra.get("version"), 1))
                .param("hosting", text(choices.get("hosting")))
                .param("region", text(choices.get("region")))
                .param("databaseOpt", text(choices.get("database")))
                .param("advisers", toInt(choices.get("advisers"), 0))
                .param("clients", toInt(choices.get("clients"), 0))
                .param("resilience", text(choices.get("resilience")))
                .param("environments", text(choices.get("environments")))
                .param("updatedBy", text(infra.get("updatedBy")))
                .param("updatedAt", utc(infra.get("updatedAt")))
                .update();
    }

    // ------------------------------------------------------------------ NDA

    public Optional<Map<String, Object>> findNda(String workspaceKey) {
        return jdbc.sql("SELECT * FROM DS_ROOM_WS_NDA WHERE WORKSPACE_KEY = :key")
                .param("key", workspaceKey)
                .query((rs, n) -> ndaRow(rs))
                .optional();
    }

    public Map<String, Object> lockOrSeedNda(String workspaceKey, Map<String, Object> seed) {
        Optional<Map<String, Object>> existing = lockNda(workspaceKey);
        if (existing.isPresent()) return existing.get();
        try {
            insertNda(workspaceKey, seed);
        } catch (DataIntegrityViolationException ignored) {
            // Concurrent insert won; fall through to lock the persisted row.
        }
        return lockNda(workspaceKey).orElseThrow();
    }

    public boolean updateNda(String workspaceKey, Map<String, Object> nda, int expectedVersion) {
        return jdbc.sql("""
                UPDATE DS_ROOM_WS_NDA
                   SET VERSION_NO = :version,
                       ACCEPTED = :accepted,
                       SUMMARY = :summary,
                       ACCEPTED_BY = :acceptedBy,
                       ACCEPTED_AT = :acceptedAt
                 WHERE WORKSPACE_KEY = :key AND VERSION_NO = :expected""")
                .param("version", toInt(nda.get("version"), expectedVersion + 1))
                .param("accepted", Boolean.TRUE.equals(nda.get("accepted")) ? 1 : 0)
                .param("summary", text(nda.get("summary")))
                .param("acceptedBy", text(nda.get("acceptedBy")))
                .param("acceptedAt", utc(nda.get("acceptedAt")))
                .param("key", workspaceKey)
                .param("expected", expectedVersion)
                .update() == 1;
    }

    private Optional<Map<String, Object>> lockNda(String workspaceKey) {
        return jdbc.sql("SELECT * FROM DS_ROOM_WS_NDA WHERE WORKSPACE_KEY = :key FOR UPDATE")
                .param("key", workspaceKey)
                .query((rs, n) -> ndaRow(rs))
                .optional();
    }

    private void insertNda(String workspaceKey, Map<String, Object> nda) {
        jdbc.sql("""
                INSERT INTO DS_ROOM_WS_NDA (
                    WORKSPACE_KEY, VERSION_NO, ACCEPTED, SUMMARY, ACCEPTED_BY, ACCEPTED_AT
                ) VALUES (
                    :key, :version, :accepted, :summary, :acceptedBy, :acceptedAt
                )""")
                .param("key", workspaceKey)
                .param("version", toInt(nda.get("version"), 1))
                .param("accepted", Boolean.TRUE.equals(nda.get("accepted")) ? 1 : 0)
                .param("summary", text(nda.get("summary")))
                .param("acceptedBy", text(nda.get("acceptedBy")))
                .param("acceptedAt", utc(nda.get("acceptedAt")))
                .update();
    }

    // ------------------------------------------------------------------ Proposal

    public Optional<Map<String, Object>> findProposal(String workspaceKey) {
        return jdbc.sql("SELECT * FROM DS_ROOM_WS_PROPOSAL WHERE WORKSPACE_KEY = :key")
                .param("key", workspaceKey)
                .query((rs, n) -> proposalRow(rs))
                .optional();
    }

    public Map<String, Object> lockOrSeedProposal(String workspaceKey, Map<String, Object> seed) {
        Optional<Map<String, Object>> existing = lockProposal(workspaceKey);
        if (existing.isPresent()) return existing.get();
        try {
            insertProposal(workspaceKey, seed);
        } catch (DataIntegrityViolationException ignored) {
            // Concurrent insert won; fall through to lock the persisted row.
        }
        return lockProposal(workspaceKey).orElseThrow();
    }

    public boolean updateProposal(String workspaceKey, Map<String, Object> proposal, int expectedVersion) {
        @SuppressWarnings("unchecked")
        Map<String, Object> changeRequest = proposal.get("changeRequest") instanceof Map<?, ?> m
                ? (Map<String, Object>) m : null;
        @SuppressWarnings("unchecked")
        Map<String, Object> accepted = proposal.get("accepted") instanceof Map<?, ?> m
                ? (Map<String, Object>) m : null;
        return jdbc.sql("""
                UPDATE DS_ROOM_WS_PROPOSAL
                   SET VERSION_NO = :version,
                       STATUS = :status,
                       CHANGE_NOTE = :changeNote,
                       CHANGE_BY = :changeBy,
                       CHANGE_AT = :changeAt,
                       ACCEPTED_NOTE = :acceptedNote,
                       ACCEPTED_BY = :acceptedBy,
                       ACCEPTED_AT = :acceptedAt
                 WHERE WORKSPACE_KEY = :key AND VERSION_NO = :expected""")
                .param("version", toInt(proposal.get("version"), expectedVersion + 1))
                .param("status", text(proposal.get("status")))
                .param("changeNote", changeRequest == null ? null : text(changeRequest.get("note")))
                .param("changeBy", changeRequest == null ? null : text(changeRequest.get("by")))
                .param("changeAt", changeRequest == null ? null : utc(changeRequest.get("at")))
                .param("acceptedNote", accepted == null ? null : text(accepted.get("note")))
                .param("acceptedBy", accepted == null ? null : text(accepted.get("by")))
                .param("acceptedAt", accepted == null ? null : utc(accepted.get("at")))
                .param("key", workspaceKey)
                .param("expected", expectedVersion)
                .update() == 1;
    }

    private Optional<Map<String, Object>> lockProposal(String workspaceKey) {
        return jdbc.sql("SELECT * FROM DS_ROOM_WS_PROPOSAL WHERE WORKSPACE_KEY = :key FOR UPDATE")
                .param("key", workspaceKey)
                .query((rs, n) -> proposalRow(rs))
                .optional();
    }

    private void insertProposal(String workspaceKey, Map<String, Object> proposal) {
        @SuppressWarnings("unchecked")
        Map<String, Object> changeRequest = proposal.get("changeRequest") instanceof Map<?, ?> m
                ? (Map<String, Object>) m : null;
        @SuppressWarnings("unchecked")
        Map<String, Object> accepted = proposal.get("accepted") instanceof Map<?, ?> m
                ? (Map<String, Object>) m : null;
        jdbc.sql("""
                INSERT INTO DS_ROOM_WS_PROPOSAL (
                    WORKSPACE_KEY, VERSION_NO, PROPOSAL_REF, STATUS, VALID_UNTIL, CURRENCY, SUMMARY,
                    CHANGE_NOTE, CHANGE_BY, CHANGE_AT, ACCEPTED_NOTE, ACCEPTED_BY, ACCEPTED_AT
                ) VALUES (
                    :key, :version, :ref, :status, :validUntil, :currency, :summary,
                    :changeNote, :changeBy, :changeAt, :acceptedNote, :acceptedBy, :acceptedAt
                )""")
                .param("key", workspaceKey)
                .param("version", toInt(proposal.get("version"), 2))
                .param("ref", text(proposal.get("ref")))
                .param("status", text(proposal.get("status")))
                .param("validUntil", text(proposal.get("validUntil")))
                .param("currency", text(proposal.get("currency")))
                .param("summary", text(proposal.get("summary")))
                .param("changeNote", changeRequest == null ? null : text(changeRequest.get("note")))
                .param("changeBy", changeRequest == null ? null : text(changeRequest.get("by")))
                .param("changeAt", changeRequest == null ? null : utc(changeRequest.get("at")))
                .param("acceptedNote", accepted == null ? null : text(accepted.get("note")))
                .param("acceptedBy", accepted == null ? null : text(accepted.get("by")))
                .param("acceptedAt", accepted == null ? null : utc(accepted.get("at")))
                .update();
    }

    // ------------------------------------------------------------------ Sandbox

    public Optional<Map<String, Object>> findSandbox(String workspaceKey) {
        return jdbc.sql("SELECT * FROM DS_ROOM_WS_SANDBOX WHERE WORKSPACE_KEY = :key")
                .param("key", workspaceKey)
                .query((rs, n) -> sandboxRow(rs))
                .optional();
    }

    public Map<String, Object> lockOrSeedSandbox(String workspaceKey, Map<String, Object> seed) {
        Optional<Map<String, Object>> existing = lockSandbox(workspaceKey);
        if (existing.isPresent()) return existing.get();
        try {
            insertSandbox(workspaceKey, seed);
        } catch (DataIntegrityViolationException ignored) {
            // Concurrent insert won; fall through to lock the persisted row.
        }
        return lockSandbox(workspaceKey).orElseThrow();
    }

    public boolean updateSandbox(String workspaceKey, Map<String, Object> sandbox, int expectedVersion) {
        @SuppressWarnings("unchecked")
        Map<String, Object> lastLaunch = sandbox.get("lastLaunch") instanceof Map<?, ?> m
                ? (Map<String, Object>) m : null;
        return jdbc.sql("""
                UPDATE DS_ROOM_WS_SANDBOX
                   SET VERSION_NO = :version,
                       LAST_ROLE_ID = :roleId,
                       LAST_ROLE_TITLE = :roleTitle,
                       LAST_LAUNCH_BY = :launchBy,
                       LAST_LAUNCH_AT = :launchAt
                 WHERE WORKSPACE_KEY = :key AND VERSION_NO = :expected""")
                .param("version", toInt(sandbox.get("version"), expectedVersion + 1))
                .param("roleId", lastLaunch == null ? null : text(lastLaunch.get("roleId")))
                .param("roleTitle", lastLaunch == null ? null : text(lastLaunch.get("roleTitle")))
                .param("launchBy", lastLaunch == null ? null : text(lastLaunch.get("by")))
                .param("launchAt", lastLaunch == null ? null : utc(lastLaunch.get("at")))
                .param("key", workspaceKey)
                .param("expected", expectedVersion)
                .update() == 1;
    }

    private Optional<Map<String, Object>> lockSandbox(String workspaceKey) {
        return jdbc.sql("SELECT * FROM DS_ROOM_WS_SANDBOX WHERE WORKSPACE_KEY = :key FOR UPDATE")
                .param("key", workspaceKey)
                .query((rs, n) -> sandboxRow(rs))
                .optional();
    }

    private void insertSandbox(String workspaceKey, Map<String, Object> sandbox) {
        @SuppressWarnings("unchecked")
        Map<String, Object> lastLaunch = sandbox.get("lastLaunch") instanceof Map<?, ?> m
                ? (Map<String, Object>) m : null;
        jdbc.sql("""
                INSERT INTO DS_ROOM_WS_SANDBOX (
                    WORKSPACE_KEY, VERSION_NO, LAST_ROLE_ID, LAST_ROLE_TITLE, LAST_LAUNCH_BY, LAST_LAUNCH_AT
                ) VALUES (
                    :key, :version, :roleId, :roleTitle, :launchBy, :launchAt
                )""")
                .param("key", workspaceKey)
                .param("version", toInt(sandbox.get("version"), 1))
                .param("roleId", lastLaunch == null ? null : text(lastLaunch.get("roleId")))
                .param("roleTitle", lastLaunch == null ? null : text(lastLaunch.get("roleTitle")))
                .param("launchBy", lastLaunch == null ? null : text(lastLaunch.get("by")))
                .param("launchAt", lastLaunch == null ? null : utc(lastLaunch.get("at")))
                .update();
    }

    // ------------------------------------------------------------------ Fallback Selection

    public Optional<Map<String, Object>> findSelection(String workspaceKey) {
        return jdbc.sql("SELECT * FROM DS_ROOM_WS_SELECTION WHERE WORKSPACE_KEY = :key")
                .param("key", workspaceKey)
                .query((rs, n) -> selectionRow(rs))
                .optional();
    }

    public Map<String, Object> lockOrSeedSelection(String workspaceKey, Map<String, Object> seed) {
        Optional<Map<String, Object>> existing = lockSelection(workspaceKey);
        if (existing.isPresent()) return existing.get();
        try {
            insertSelection(workspaceKey, seed);
        } catch (DataIntegrityViolationException ignored) {
            // Concurrent insert won; fall through to lock the persisted row.
        }
        return lockSelection(workspaceKey).orElseThrow();
    }

    public boolean updateSelection(String workspaceKey, Map<String, Object> selection, int expectedVersion) {
        return jdbc.sql("""
                UPDATE DS_ROOM_WS_SELECTION
                   SET VERSION_NO = :version,
                       FEATURE_IDS_JSON = :featureIdsJson,
                       UPDATED_BY = :updatedBy,
                       UPDATED_AT = :updatedAt
                 WHERE WORKSPACE_KEY = :key AND VERSION_NO = :expected""")
                .param("version", toInt(selection.get("version"), expectedVersion + 1))
                .param("featureIdsJson", encode(selection.get("featureIds")))
                .param("updatedBy", text(selection.get("updatedBy")))
                .param("updatedAt", utc(selection.get("updatedAt")))
                .param("key", workspaceKey)
                .param("expected", expectedVersion)
                .update() == 1;
    }

    private Optional<Map<String, Object>> lockSelection(String workspaceKey) {
        return jdbc.sql("SELECT * FROM DS_ROOM_WS_SELECTION WHERE WORKSPACE_KEY = :key FOR UPDATE")
                .param("key", workspaceKey)
                .query((rs, n) -> selectionRow(rs))
                .optional();
    }

    private void insertSelection(String workspaceKey, Map<String, Object> selection) {
        jdbc.sql("""
                INSERT INTO DS_ROOM_WS_SELECTION (
                    WORKSPACE_KEY, VERSION_NO, FEATURE_IDS_JSON, UPDATED_BY, UPDATED_AT
                ) VALUES (
                    :key, :version, :featureIdsJson, :updatedBy, :updatedAt
                )""")
                .param("key", workspaceKey)
                .param("version", toInt(selection.get("version"), 1))
                .param("featureIdsJson", encode(selection.get("featureIds")))
                .param("updatedBy", text(selection.get("updatedBy")))
                .param("updatedAt", utc(selection.get("updatedAt")))
                .update();
    }

    // ------------------------------------------------------------------ Demo / Fallback Documents

    public List<Map<String, Object>> findDocuments(String workspaceKey) {
        return jdbc.sql("""
                SELECT * FROM DS_ROOM_WS_DOCUMENT
                 WHERE WORKSPACE_KEY = :key
                 ORDER BY SORT_ORDER ASC, DOC_ID ASC""")
                .param("key", workspaceKey)
                .query((rs, n) -> documentRow(rs))
                .list();
    }

    public Optional<Map<String, Object>> lockOrSeedDocument(String workspaceKey, String docId,
                                                            List<Map<String, Object>> seedDocs) {
        Optional<Map<String, Object>> existing = lockDocument(workspaceKey, docId);
        if (existing.isPresent()) return existing;
        // Seed all demo docs for this workspace if not yet persisted.
        if (findDocuments(workspaceKey).isEmpty() && seedDocs != null) {
            int order = 0;
            for (Map<String, Object> doc : seedDocs) {
                try {
                    insertDocument(workspaceKey, doc, order++);
                } catch (DataIntegrityViolationException ignored) {
                    // Concurrent seed won.
                }
            }
        }
        return lockDocument(workspaceKey, docId);
    }

    public boolean recordDocumentDownload(String workspaceKey, String docId, int expectedVersion, Instant at) {
        return jdbc.sql("""
                UPDATE DS_ROOM_WS_DOCUMENT
                   SET VERSION_NO = VERSION_NO + 1,
                       DOWNLOADS = DOWNLOADS + 1,
                       LAST_DOWNLOADED_AT = :at
                 WHERE WORKSPACE_KEY = :key AND DOC_ID = :docId AND VERSION_NO = :expected""")
                .param("at", LocalDateTime.ofInstant(at, ZoneOffset.UTC))
                .param("key", workspaceKey)
                .param("docId", docId)
                .param("expected", expectedVersion)
                .update() == 1;
    }

    private Optional<Map<String, Object>> lockDocument(String workspaceKey, String docId) {
        return jdbc.sql("SELECT * FROM DS_ROOM_WS_DOCUMENT WHERE WORKSPACE_KEY = :key AND DOC_ID = :docId FOR UPDATE")
                .param("key", workspaceKey)
                .param("docId", docId)
                .query((rs, n) -> documentRow(rs))
                .optional();
    }

    private void insertDocument(String workspaceKey, Map<String, Object> doc, int sortOrder) {
        jdbc.sql("""
                INSERT INTO DS_ROOM_WS_DOCUMENT (
                    WORKSPACE_KEY, DOC_ID, VERSION_NO, TITLE, CATEGORY, SUMMARY, FILE_NAME,
                    SIZE_LABEL, DOC_UPDATED_AT, REQUIRES_NDA, DOWNLOADS, LAST_DOWNLOADED_AT, SORT_ORDER
                ) VALUES (
                    :key, :docId, 1, :title, :category, :summary, :fileName,
                    :sizeLabel, :docUpdatedAt, :requiresNda, :downloads, :lastDownloadedAt, :sortOrder
                )""")
                .param("key", workspaceKey)
                .param("docId", text(doc.get("id")))
                .param("title", text(doc.get("title")))
                .param("category", text(doc.get("category")))
                .param("summary", text(doc.get("summary")))
                .param("fileName", text(doc.get("fileName")))
                .param("sizeLabel", text(doc.get("sizeLabel")))
                .param("docUpdatedAt", text(doc.get("updatedAt")))
                .param("requiresNda", Boolean.TRUE.equals(doc.get("requiresNda")) ? 1 : 0)
                .param("downloads", toInt(doc.get("downloads"), 0))
                .param("lastDownloadedAt", utc(doc.get("lastDownloadedAt")))
                .param("sortOrder", sortOrder)
                .update();
    }

    // ------------------------------------------------------------------ Row Mappers

    private static Map<String, Object> brandRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("version", rs.getInt("VERSION_NO"));
        m.put("bankName", rs.getString("BANK_NAME"));
        m.put("primaryColor", rs.getString("PRIMARY_COLOR"));
        m.put("accentColor", rs.getString("ACCENT_COLOR"));
        m.put("paletteId", rs.getString("PALETTE_ID"));
        m.put("logoText", rs.getString("LOGO_TEXT"));
        put(m, "logoDataUrl", rs.getString("LOGO_DATA_URL"));
        put(m, "updatedBy", rs.getString("UPDATED_BY"));
        put(m, "updatedAt", iso(rs, "UPDATED_AT"));
        return m;
    }

    private static Map<String, Object> infraRow(ResultSet rs) throws SQLException {
        Map<String, Object> choices = new LinkedHashMap<>();
        choices.put("hosting", rs.getString("HOSTING"));
        choices.put("region", rs.getString("REGION"));
        choices.put("database", rs.getString("DATABASE_OPT"));
        choices.put("advisers", rs.getInt("ADVISERS"));
        choices.put("clients", rs.getInt("CLIENTS"));
        choices.put("resilience", rs.getString("RESILIENCE"));
        choices.put("environments", rs.getString("ENVIRONMENTS"));

        Map<String, Object> m = new LinkedHashMap<>();
        m.put("version", rs.getInt("VERSION_NO"));
        m.put("choices", choices);
        put(m, "updatedBy", rs.getString("UPDATED_BY"));
        put(m, "updatedAt", iso(rs, "UPDATED_AT"));
        return m;
    }

    private static Map<String, Object> ndaRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("version", rs.getInt("VERSION_NO"));
        m.put("accepted", rs.getInt("ACCEPTED") == 1);
        put(m, "summary", rs.getString("SUMMARY"));
        put(m, "acceptedBy", rs.getString("ACCEPTED_BY"));
        put(m, "acceptedAt", iso(rs, "ACCEPTED_AT"));
        return m;
    }

    private static Map<String, Object> proposalRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("version", rs.getInt("VERSION_NO"));
        m.put("ref", rs.getString("PROPOSAL_REF"));
        m.put("status", rs.getString("STATUS"));
        put(m, "validUntil", rs.getString("VALID_UNTIL"));
        m.put("currency", rs.getString("CURRENCY"));
        put(m, "summary", rs.getString("SUMMARY"));

        String changeNote = rs.getString("CHANGE_NOTE");
        String changeBy = rs.getString("CHANGE_BY");
        String changeAt = iso(rs, "CHANGE_AT");
        if (changeNote != null || changeBy != null || changeAt != null) {
            Map<String, Object> cr = new LinkedHashMap<>();
            put(cr, "note", changeNote);
            put(cr, "by", changeBy);
            put(cr, "at", changeAt);
            m.put("changeRequest", cr);
        }

        String accBy = rs.getString("ACCEPTED_BY");
        String accAt = iso(rs, "ACCEPTED_AT");
        String accNote = rs.getString("ACCEPTED_NOTE");
        if (accBy != null || accAt != null) {
            Map<String, Object> acc = new LinkedHashMap<>();
            put(acc, "by", accBy);
            put(acc, "at", accAt);
            if (accNote != null && !accNote.isBlank()) acc.put("note", accNote);
            m.put("accepted", acc);
        }
        return m;
    }

    private static Map<String, Object> sandboxRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("version", rs.getInt("VERSION_NO"));
        String roleId = rs.getString("LAST_ROLE_ID");
        if (roleId != null) {
            Map<String, Object> launch = new LinkedHashMap<>();
            launch.put("roleId", roleId);
            put(launch, "roleTitle", rs.getString("LAST_ROLE_TITLE"));
            put(launch, "by", rs.getString("LAST_LAUNCH_BY"));
            put(launch, "at", iso(rs, "LAST_LAUNCH_AT"));
            m.put("lastLaunch", launch);
        }
        return m;
    }

    private Map<String, Object> selectionRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("featureIds", new ArrayList<>(decode(rs.getString("FEATURE_IDS_JSON"), STRING_LIST_TYPE, List.of())));
        m.put("version", rs.getInt("VERSION_NO"));
        put(m, "updatedBy", rs.getString("UPDATED_BY"));
        put(m, "updatedAt", iso(rs, "UPDATED_AT"));
        return m;
    }

    private static Map<String, Object> documentRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getString("DOC_ID"));
        m.put("version", rs.getInt("VERSION_NO"));
        m.put("title", rs.getString("TITLE"));
        m.put("category", rs.getString("CATEGORY"));
        put(m, "summary", rs.getString("SUMMARY"));
        m.put("fileName", rs.getString("FILE_NAME"));
        put(m, "sizeLabel", rs.getString("SIZE_LABEL"));
        put(m, "updatedAt", rs.getString("DOC_UPDATED_AT"));
        m.put("requiresNda", rs.getInt("REQUIRES_NDA") == 1);
        m.put("downloads", rs.getInt("DOWNLOADS"));
        put(m, "lastDownloadedAt", iso(rs, "LAST_DOWNLOADED_AT"));
        return m;
    }

    // ------------------------------------------------------------------ Helpers

    private String encode(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException("Could not encode room workspace JSON payload", e);
        }
    }

    private <T> T decode(String raw, TypeReference<T> type, T fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        try {
            return json.readValue(raw, type);
        } catch (Exception e) {
            throw new IllegalStateException("Could not decode room workspace JSON payload", e);
        }
    }

    private static String iso(ResultSet rs, String col) throws SQLException {
        LocalDateTime t = rs.getObject(col, LocalDateTime.class);
        return t == null ? null : t.toInstant(ZoneOffset.UTC).toString();
    }

    private static LocalDateTime utc(Object iso) {
        if (iso == null || iso.toString().isBlank()) return null;
        return LocalDateTime.ofInstant(Instant.parse(iso.toString()), ZoneOffset.UTC);
    }

    private static int toInt(Object value, int fallback) {
        return value instanceof Number n ? n.intValue() : fallback;
    }

    private static String text(Object value) {
        return value == null ? null : value.toString();
    }

    private static void put(Map<String, Object> m, String key, Object value) {
        if (value != null) m.put(key, value);
    }
}
