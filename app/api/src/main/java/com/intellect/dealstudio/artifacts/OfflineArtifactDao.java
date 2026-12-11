package com.intellect.dealstudio.artifacts;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

/**
 * Persistence for unified offline artifact uploads (V231).
 */
@Repository
public class OfflineArtifactDao {

    private final JdbcClient jdbc;

    public OfflineArtifactDao(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> list(String scopeType, String scopeRef) {
        return jdbc.sql("""
                SELECT * FROM DS_OFFLINE_ARTIFACT
                 WHERE SCOPE_TYPE = :scopeType
                   AND SCOPE_REF = :scopeRef
                   AND STATUS = 'ACTIVE'
                 ORDER BY UPLOADED_AT DESC, ARTIFACT_ID DESC""")
                .param("scopeType", scopeType)
                .param("scopeRef", scopeRef)
                .query((rs, n) -> row(rs))
                .list();
    }

    public Optional<Map<String, Object>> find(long artifactId) {
        return jdbc.sql("""
                SELECT * FROM DS_OFFLINE_ARTIFACT
                 WHERE ARTIFACT_ID = :id AND STATUS = 'ACTIVE'""")
                .param("id", artifactId)
                .query((rs, n) -> row(rs))
                .optional();
    }

    public long insert(String ref, String scopeType, String scopeRef, String category, String title,
                       String fileName, String contentType, long sizeBytes, String storageKey,
                       String sha256, String offlineNotes, String uploadedBy, String uploadedByName) {
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_OFFLINE_ARTIFACT
                  (ARTIFACT_REF, SCOPE_TYPE, SCOPE_REF, CATEGORY, TITLE, FILE_NAME, CONTENT_TYPE,
                   SIZE_BYTES, STORAGE_KEY, SHA256_HASH, OFFLINE_NOTES, UPLOADED_BY, UPLOADED_BY_NAME, STATUS)
                VALUES
                  (:ref, :scopeType, :scopeRef, :category, :title, :fileName, :contentType,
                   :sizeBytes, :storageKey, :sha256, :notes, :by, :byName, 'ACTIVE')""")
                .param("ref", ref)
                .param("scopeType", scopeType)
                .param("scopeRef", scopeRef)
                .param("category", category)
                .param("title", title)
                .param("fileName", fileName)
                .param("contentType", contentType)
                .param("sizeBytes", sizeBytes)
                .param("storageKey", storageKey)
                .param("sha256", sha256)
                .param("notes", offlineNotes)
                .param("by", uploadedBy)
                .param("byName", uploadedByName)
                .update(kh, "ARTIFACT_ID");
        return kh.getKey().longValue();
    }

    public int markDeleted(long artifactId) {
        return jdbc.sql("UPDATE DS_OFFLINE_ARTIFACT SET STATUS = 'DELETED' WHERE ARTIFACT_ID = :id AND STATUS = 'ACTIVE'")
                .param("id", artifactId)
                .update();
    }

    /** All non-blank object storage keys currently referenced by active offline artifacts. */
    public Set<String> allActiveStorageKeys() {
        List<String> keys = jdbc.sql("""
                SELECT DISTINCT STORAGE_KEY FROM DS_OFFLINE_ARTIFACT
                 WHERE STATUS = 'ACTIVE' AND STORAGE_KEY IS NOT NULL""")
                .query(String.class).list();
        Set<String> result = new LinkedHashSet<>();
        for (String key : keys) {
            if (key != null && !key.isBlank()) {
                result.add(key);
            }
        }
        return result;
    }

    private static Map<String, Object> row(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("ARTIFACT_ID"));
        m.put("ref", rs.getString("ARTIFACT_REF"));
        m.put("scopeType", rs.getString("SCOPE_TYPE"));
        m.put("scopeRef", rs.getString("SCOPE_REF"));
        m.put("category", rs.getString("CATEGORY"));
        m.put("title", rs.getString("TITLE"));
        m.put("fileName", rs.getString("FILE_NAME"));
        m.put("contentType", rs.getString("CONTENT_TYPE"));
        m.put("sizeBytes", rs.getLong("SIZE_BYTES"));
        m.put("storageKey", rs.getString("STORAGE_KEY"));
        m.put("sha256Hash", rs.getString("SHA256_HASH"));
        m.put("offlineNotes", rs.getString("OFFLINE_NOTES"));
        m.put("uploadedBy", rs.getString("UPLOADED_BY"));
        m.put("uploadedByName", rs.getString("UPLOADED_BY_NAME"));
        Timestamp ts = rs.getTimestamp("UPLOADED_AT");
        m.put("uploadedAt", ts == null ? null : ts.toInstant().toString());
        return m;
    }
}
