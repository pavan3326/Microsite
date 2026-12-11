package com.intellect.dealstudio.artifacts;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.jobs.OutboxService;
import com.intellect.dealstudio.storage.DocumentObjectStorage;

/**
 * Unified Offline Artifact Upload service.
 * Streams offline-completed documents (RFP spreadsheets, Word proposals, pricing workbooks,
 * meeting notes, bid/no-bid decks, security packs, signed SOWs) directly into
 * {@link DocumentObjectStorage} with SHA-256 verification and audit events.
 */
@Service
public class OfflineArtifactService {

    public static final long MAX_BYTES = 25L * 1024 * 1024; // 25 MB

    private static final Set<String> VALID_SCOPES = Set.of("OPPORTUNITY", "BID", "MEETING", "COMMERCIAL", "HANDOVER", "ROOM");
    private static final Set<String> WRITE_ROLES = Set.of("SEL", "FNL", "TCH", "BMG", "FAP", "ADM", "SOP", "PLA", "CED");
    private static final Set<String> ALLOWED_EXT = Set.of(
            "pdf", "doc", "docx", "xls", "xlsx", "csv", "ppt", "pptx",
            "txt", "md", "json", "xml", "png", "jpg", "jpeg", "webp", "zip");

    private final OfflineArtifactDao dao;
    private final DocumentObjectStorage storage;
    private final FieldPolicyService policy;
    private final OutboxService outbox;

    public OfflineArtifactService(OfflineArtifactDao dao, DocumentObjectStorage storage,
                                  FieldPolicyService policy, OutboxService outbox) {
        this.dao = dao;
        this.storage = storage;
        this.policy = policy;
        this.outbox = outbox;
    }

    public List<Map<String, Object>> list(Caller c, String scopeType, String scopeRef) {
        requireRead(c);
        String st = normalizeScope(scopeType);
        String sr = requireText(scopeRef, "scopeRef", "Provide a record reference.");
        return dao.list(st, sr);
    }

    @Transactional
    public Map<String, Object> upload(Caller c, String scopeType, String scopeRef,
                                      String category, String title, String offlineNotes,
                                      MultipartFile file) {
        requireWrite(c);
        String st = normalizeScope(scopeType);
        String sr = requireText(scopeRef, "scopeRef", "Provide a record reference.");
        if (file == null || file.isEmpty()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Choose a file to upload.", "file");
        }
        String cleanFileName = sanitizeFileName(file.getOriginalFilename());
        String ext = extension(cleanFileName);
        if (!ALLOWED_EXT.contains(ext)) {
            throw new ApiException(ErrorCode.IMPORT_FILE_TYPE,
                    "Unsupported file type ." + ext + ". Upload PDF, Office (DOCX/XLSX/PPTX), CSV, TXT, images, or ZIP.",
                    "file");
        }
        String cleanCat = (category == null || category.isBlank()) ? "OFFLINE_PACK" : category.trim().toUpperCase(Locale.ROOT);
        if (cleanCat.length() > 40) cleanCat = cleanCat.substring(0, 40);
        String cleanTitle = (title == null || title.isBlank()) ? cleanFileName : title.trim();
        if (cleanTitle.length() > 200) cleanTitle = cleanTitle.substring(0, 200);
        String cleanNotes = (offlineNotes == null || offlineNotes.isBlank()) ? null : offlineNotes.trim();
        if (cleanNotes != null && cleanNotes.length() > 1000) cleanNotes = cleanNotes.substring(0, 1000);

        String contentType = (file.getContentType() == null || file.getContentType().isBlank())
                ? "application/octet-stream" : file.getContentType();
        if (contentType.length() > 120) contentType = contentType.substring(0, 120);

        String ref = "ART-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        String storageKey = "offline/" + st.toLowerCase(Locale.ROOT) + "/" + safeSegment(sr) + "/" + ref + "-" + cleanFileName;

        DocumentObjectStorage.StoredObject stored;
        try (InputStream in = file.getInputStream()) {
            stored = storage.put(storageKey, in, MAX_BYTES);
        } catch (IOException e) {
            throw new ApiException(ErrorCode.UNEXPECTED, "Could not read uploaded file.");
        }

        try {
            long id = dao.insert(
                    ref, st, sr, cleanCat, cleanTitle, cleanFileName, contentType,
                    stored.sizeBytes(), stored.key(), stored.sha256(), cleanNotes,
                    c.login(), c.displayName());

            outbox.publish("OfflineArtifactUploaded", st, sr, Map.of(
                    "artifactRef", ref,
                    "category", cleanCat,
                    "fileName", cleanFileName,
                    "sizeBytes", stored.sizeBytes(),
                    "sha256", stored.sha256()));

            return dao.find(id).orElseThrow();
        } catch (RuntimeException e) {
            storage.delete(stored.key());
            throw e;
        }
    }

    public DownloadResult download(Caller c, long artifactId) {
        requireRead(c);
        Map<String, Object> meta = dao.find(artifactId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Uploaded file not found."));
        String key = String.valueOf(meta.get("storageKey"));
        DocumentObjectStorage.StoredStream stream = storage.open(key)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Stored file payload is no longer available."));
        return new DownloadResult(
                String.valueOf(meta.get("fileName")),
                String.valueOf(meta.get("contentType")),
                stream);
    }

    @Transactional
    public void delete(Caller c, long artifactId) {
        requireWrite(c);
        Map<String, Object> meta = dao.find(artifactId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Uploaded file not found."));
        int updated = dao.markDeleted(artifactId);
        if (updated != 1) {
            throw new ApiException(ErrorCode.NOT_FOUND, "Uploaded file not found.");
        }
        String storageKey = meta.get("storageKey") == null ? "" : String.valueOf(meta.get("storageKey"));
        if (!storageKey.isBlank()) {
            if (TransactionSynchronizationManager.isSynchronizationActive()) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        storage.delete(storageKey);
                    }
                });
            } else {
                storage.delete(storageKey);
            }
        }
    }

    public record DownloadResult(String fileName, String contentType, DocumentObjectStorage.StoredStream stream) {}

    private void requireRead(Caller c) {
        if (c == null || c.roles().isEmpty()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Sign in with an authorised Deal Studio role.");
        }
        policy.requireAnyScreen(List.of("DS-STU-01", "DS-SEL-04", "DS-SEL-05", "DS-SEL-08", "DS-BID-01", "DS-BID-11", "DS-MTG-01"), c.roles());
    }

    private void requireWrite(Caller c) {
        requireRead(c);
        boolean allowed = c.roles().stream().anyMatch(WRITE_ROLES::contains);
        if (!allowed) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Your role has read-only access to uploaded files.");
        }
    }

    private static String normalizeScope(String scopeType) {
        String st = requireText(scopeType, "scopeType", "Provide a workspace scope.").toUpperCase(Locale.ROOT);
        if (!VALID_SCOPES.contains(st)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Unsupported workspace scope.", "scopeType");
        }
        return st;
    }

    private static String requireText(String v, String field, String detail) {
        if (v == null || v.trim().isEmpty()) throw new ApiException(ErrorCode.VAL_REQ, detail, field);
        return v.trim();
    }

    private static String sanitizeFileName(String raw) {
        String base = raw == null ? "offline-upload.bin" : raw.replace("\\", "/");
        int slash = base.lastIndexOf('/');
        if (slash >= 0) base = base.substring(slash + 1);
        base = base.replaceAll("[^A-Za-z0-9._-]", "_").trim();
        if (base.isEmpty() || base.equals(".") || base.equals("..")) base = "offline-upload.bin";
        return base.length() > 180 ? base.substring(base.length() - 180) : base;
    }

    private static String safeSegment(String raw) {
        return raw.replaceAll("[^A-Za-z0-9._-]", "_");
    }

    private static String extension(String fileName) {
        int dot = fileName.lastIndexOf('.');
        return dot > 0 && dot < fileName.length() - 1
                ? fileName.substring(dot + 1).toLowerCase(Locale.ROOT)
                : "";
    }
}
