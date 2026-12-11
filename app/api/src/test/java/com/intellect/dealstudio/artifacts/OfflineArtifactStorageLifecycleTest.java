package com.intellect.dealstudio.artifacts;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;

import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;
import com.intellect.dealstudio.jobs.OutboxService;
import com.intellect.dealstudio.storage.DocumentObjectStorage;

/**
 * Verifies transactional object-storage cleanup in {@link OfflineArtifactService}:
 * - Failed DB inserts clean up the uploaded blob immediately so no orphan is left behind.
 * - Deleting an artifact defers object removal until after transaction commit so rollbacks preserve the blob.
 */
@SpringBootTest
@ActiveProfiles("local")
class OfflineArtifactStorageLifecycleTest {

    @TempDir
    static Path storageRoot;

    @DynamicPropertySource
    static void registerProps(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url",
                () -> "jdbc:h2:mem:offlinelifecycle;MODE=Oracle;DB_CLOSE_DELAY=-1;DEFAULT_NULL_ORDERING=HIGH");
        registry.add("dealstudio.storage.mode", () -> "local");
        registry.add("dealstudio.storage.local-dir", () -> storageRoot.toAbsolutePath().toString());
        registry.add("dealstudio.jobs.enabled", () -> "false");
    }

    @Autowired OfflineArtifactService artifacts;
    @Autowired OfflineArtifactDao dao;
    @Autowired DocumentObjectStorage storage;
    @Autowired FieldPolicyService policy;
    @Autowired OutboxService outbox;
    @Autowired CallerService callers;
    @Autowired TransactionTemplate tx;

    @Test
    void uploadCleansUpStoredObjectWhenDbInsertFails() {
        Caller sel = callers.load("sam.okafor");
        OfflineArtifactDao failingDao = new OfflineArtifactDao(null) {
            @Override
            public long insert(String ref, String scopeType, String scopeRef, String category, String title,
                               String fileName, String contentType, long sizeBytes, String storageKey,
                               String sha256, String offlineNotes, String uploadedBy, String uploadedByName) {
                throw new DataAccessResourceFailureException("Simulated DB insert failure");
            }
        };
        OfflineArtifactService serviceWithFailingDao = new OfflineArtifactService(failingDao, storage, policy, outbox);
        MockMultipartFile file = new MockMultipartFile(
                "file", "Failed_Insert.pdf", "application/pdf",
                "Payload that must be cleaned up".getBytes(StandardCharsets.UTF_8));

        assertThatThrownBy(() -> serviceWithFailingDao.upload(
                sel, "HANDOVER", "OPP-FAIL-1", "SIGNED_SOW", "Failed Insert", null, file))
                .isInstanceOf(DataAccessResourceFailureException.class)
                .hasMessageContaining("Simulated DB insert failure");

        List<DocumentObjectStorage.ListedObject> remaining = storage.list("offline/handover/OPP-FAIL-1");
        assertThat(remaining).isEmpty();
    }

    @Test
    void deleteDefersStorageRemovalUntilTransactionCommit() throws Exception {
        Caller sel = callers.load("sam.okafor");
        byte[] payload = "Commit-deferred delete payload".getBytes(StandardCharsets.UTF_8);
        MockMultipartFile file = new MockMultipartFile(
                "file", "Deferred_Delete.pdf", "application/pdf", payload);

        Map<String, Object> uploaded = artifacts.upload(
                sel, "HANDOVER", "OPP-DEFER-1", "SIGNED_SOW", "Deferred Delete", null, file);
        long id = ((Number) uploaded.get("id")).longValue();
        String storageKey = String.valueOf(uploaded.get("storageKey"));
        assertThat(storage.open(storageKey)).isPresent();

        // Roll back a delete transaction: DB row remains ACTIVE and stored blob must NOT be deleted.
        tx.executeWithoutResult(status -> {
            artifacts.delete(sel, id);
            status.setRollbackOnly();
        });
        assertThat(dao.find(id)).isPresent();
        try (DocumentObjectStorage.StoredStream stream = storage.open(storageKey).orElseThrow()) {
            assertThat(stream.content().readAllBytes()).isEqualTo(payload);
        }

        // Commit a delete transaction: DB row is soft-deleted and stored blob is deleted after commit.
        artifacts.delete(sel, id);
        assertThat(dao.find(id)).isEmpty();
        assertThat(storage.open(storageKey)).isEmpty();
    }
}
