package com.intellect.dealstudio.jobs;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.artifacts.OfflineArtifactService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;
import com.intellect.dealstudio.pursuit.PursuitDao;
import com.intellect.dealstudio.pursuit.PursuitService;
import com.intellect.dealstudio.storage.DocumentObjectStorage;
import org.springframework.mock.web.MockMultipartFile;

/**
 * Verifies {@link StorageOrphanReconciliationJob} and the admin maintenance endpoint:
 * - Active documents referenced by DS_PUR_ROOM_DOC.STORAGE_KEY or active DS_OFFLINE_ARTIFACT.STORAGE_KEY are preserved even when older than the grace window.
 * - Unreferenced objects within the grace window (simulating in-flight uploads) are preserved.
 * - Objects outside managed prefixes (rooms/ and offline/) are left untouched.
 * - Stale unreferenced objects (purged rooms, soft-deleted offline artifacts, or interrupted .upload-*.tmp files) are removed and audited.
 */
@SpringBootTest
@ActiveProfiles("local")
@AutoConfigureMockMvc
class StorageOrphanReconciliationTest {

    private static final String API = "/api/ds/v1";

    @TempDir
    static Path storageRoot;

    @DynamicPropertySource
    static void registerProps(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url",
                () -> "jdbc:h2:mem:storageorphan;MODE=Oracle;DB_CLOSE_DELAY=-1;DEFAULT_NULL_ORDERING=HIGH");
        registry.add("dealstudio.storage.mode", () -> "local");
        registry.add("dealstudio.storage.local-dir", () -> storageRoot.toAbsolutePath().toString());
        registry.add("dealstudio.storage.orphan-grace-minutes", () -> "60");
        registry.add("dealstudio.jobs.enabled", () -> "false");
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired PursuitService pursuit;
    @Autowired PursuitDao pursuitDao;
    @Autowired OfflineArtifactService offlineArtifacts;
    @Autowired CallerService callers;
    @Autowired DocumentObjectStorage objectStorage;
    @Autowired StorageOrphanReconciliationJob reconciliationJob;
    @Autowired JdbcClient jdbc;
    @Autowired Clock clock;

    @Test
    @SuppressWarnings("unchecked")
    void scheduledJobPreservesActiveAndRecentObjectsWhilePurgingStaleOrphans() throws Exception {
        Caller sel = callers.load("sam.okafor");
        Instant threeHoursAgo = clock.instant().minus(Duration.ofHours(3));
        Instant tenMinutesAgo = clock.instant().minus(Duration.ofMinutes(10));

        // 1. Create a real room and upload an active document referenced in DS_PUR_ROOM_DOC.
        Map<String, Object> room = pursuit.createRoom(sel, "orphan-test-room-1", Map.of(
                "accountName", "Meridian Wealth Partners",
                "websiteUrl", "https://meridian.example",
                "templateId", "tpl-uk-private-wealth",
                "engagementType", "new-logo",
                "expiryDays", 30,
                "primaryColor", "#1B365D",
                "accentColor", "#C49A6C"));
        String roomId = String.valueOf(room.get("id"));
        String version = String.valueOf(room.get("version"));

        byte[] activeBytes = "Active proposal payload".getBytes(StandardCharsets.UTF_8);
        Map<String, Object> updated = pursuit.addDocumentStream(
                sel, roomId, version,
                "Active Proposal", "submission", "Referenced in DB",
                "Meridian_Proposal.pdf", "application/pdf", false,
                new ByteArrayInputStream(activeBytes));
        List<Map<String, Object>> docs = (List<Map<String, Object>>) updated.get("documents");
        String activeDocId = String.valueOf(docs.get(0).get("id"));
        String activeKey = String.valueOf(pursuitDao.roomDocument(roomId, activeDocId).orElseThrow().get("storageKey"));

        // Age the active document beyond the 60-minute grace window to prove DB references protect it.
        Files.setLastModifiedTime(storageRoot.resolve(activeKey), FileTime.from(threeHoursAgo));

        // 2. Plant a stale unreferenced blob from a directly purged room.
        String staleOrphanKey = "rooms/RM-PURGED-999/DOC-999";
        byte[] orphanBytes = "Orphaned blob from purged room".getBytes(StandardCharsets.UTF_8);
        objectStorage.put(staleOrphanKey, new ByteArrayInputStream(orphanBytes), 1024 * 1024);
        Files.setLastModifiedTime(storageRoot.resolve(staleOrphanKey), FileTime.from(threeHoursAgo));

        // 3. Plant a stale interrupted-upload temp file inside the room folder.
        String staleTempKey = "rooms/" + roomId + "/.upload-interrupted.tmp";
        Path staleTempPath = storageRoot.resolve(staleTempKey);
        Files.write(staleTempPath, "partial bytes".getBytes(StandardCharsets.UTF_8));
        Files.setLastModifiedTime(staleTempPath, FileTime.from(threeHoursAgo));

        // 4. Plant a fresh unreferenced object within the 60-minute grace window (simulates in-flight upload).
        String recentInFlightKey = "rooms/RM-INFLIGHT/DOC-1001";
        objectStorage.put(recentInFlightKey,
                new ByteArrayInputStream("in-flight upload".getBytes(StandardCharsets.UTF_8)), 1024 * 1024);
        Files.setLastModifiedTime(storageRoot.resolve(recentInFlightKey), FileTime.from(tenMinutesAgo));

        // 5. Plant a stale object outside managed prefixes (rooms/ and offline/) to ensure reconciliation never touches it.
        String unmanagedKey = "exports/reports/EXP-1-summary.pdf";
        objectStorage.put(unmanagedKey,
                new ByteArrayInputStream("export report".getBytes(StandardCharsets.UTF_8)), 1024 * 1024);
        Files.setLastModifiedTime(storageRoot.resolve(unmanagedKey), FileTime.from(threeHoursAgo));

        // 6. Queue and execute via DS_JOB_QUEUE (same path as the scheduled tick).
        reconciliationJob.enqueue();
        reconciliationJob.enqueue(); // Idempotent while one is READY
        Integer queued = jdbc.sql("SELECT COUNT(*) FROM DS_JOB_QUEUE WHERE JOB_TYPE = :t AND STATUS = 'READY'")
                .param("t", StorageOrphanReconciliationJob.JOB_TYPE).query(Integer.class).single();
        assertThat(queued).isEqualTo(1);

        int purged = reconciliationJob.runReady();
        assertThat(purged).isEqualTo(2);

        // 7. Verify active document, recent in-flight object, and unmanaged object remain intact.
        try (DocumentObjectStorage.StoredStream stream = objectStorage.open(activeKey).orElseThrow()) {
            assertThat(stream.content().readAllBytes()).isEqualTo(activeBytes);
        }
        assertThat(objectStorage.open(recentInFlightKey)).isPresent();
        assertThat(objectStorage.open(unmanagedKey)).isPresent();

        // 8. Verify both stale unreferenced objects were purged.
        assertThat(objectStorage.open(staleOrphanKey)).isEmpty();
        assertThat(Files.exists(staleTempPath)).isFalse();

        // 9. Verify DS_JOB_QUEUE completion and audit record.
        Integer doneJobs = jdbc.sql("SELECT COUNT(*) FROM DS_JOB_QUEUE WHERE JOB_TYPE = :t AND STATUS = 'DONE'")
                .param("t", StorageOrphanReconciliationJob.JOB_TYPE).query(Integer.class).single();
        assertThat(doneJobs).isEqualTo(1);

        Integer auditCount = jdbc.sql("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'storage.orphans.purged'")
                .query(Integer.class).single();
        assertThat(auditCount).isGreaterThanOrEqualTo(1);

        // 10. Verify admin maintenance endpoint: non-admin rejected (403), ADM succeeds and purges newly aged orphan.
        String selToken = staffToken("sam.okafor");
        MvcResult forbidden = mvc.perform(post(API + "/admin/storage/actions/reconcile-orphans")
                        .header("Authorization", "Bearer " + selToken))
                .andReturn();
        assertThat(forbidden.getResponse().getStatus()).isEqualTo(403);

        // Age the previously in-flight object past the grace window, then trigger admin reconciliation.
        Files.setLastModifiedTime(storageRoot.resolve(recentInFlightKey), FileTime.from(threeHoursAgo));
        String admToken = staffToken("casey.morgan");
        MvcResult adminRes = mvc.perform(post(API + "/admin/storage/actions/reconcile-orphans")
                        .header("Authorization", "Bearer " + admToken))
                .andReturn();
        assertThat(adminRes.getResponse().getStatus())
                .as(adminRes.getResponse().getContentAsString())
                .isEqualTo(200);
        JsonNode summary = json.readTree(adminRes.getResponse().getContentAsString());
        assertThat(summary.get("purgedCount").asInt()).isEqualTo(1);
        assertThat(summary.get("activePreservedCount").asInt()).isGreaterThanOrEqualTo(1);
        assertThat(objectStorage.open(recentInFlightKey)).isEmpty();
        assertThat(objectStorage.open(activeKey)).isPresent();
    }

    @Test
    void offlineArtifactReconciliationPreservesActiveAndRecentWhilePurgingStaleAndSoftDeletedBlobs() throws Exception {
        Caller sel = callers.load("sam.okafor");
        Instant threeHoursAgo = clock.instant().minus(Duration.ofHours(3));
        Instant tenMinutesAgo = clock.instant().minus(Duration.ofMinutes(10));

        // 1. Upload an active offline artifact and age it past the grace window.
        byte[] activeBytes = "Active offline pricing workbook".getBytes(StandardCharsets.UTF_8);
        Map<String, Object> activeArtifact = offlineArtifacts.upload(
                sel, "BID", "BID-ORPHAN-1", "PRICING", "Active Pricing", null,
                new MockMultipartFile("file", "Active_Pricing.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", activeBytes));
        String activeOfflineKey = String.valueOf(activeArtifact.get("storageKey"));
        Files.setLastModifiedTime(storageRoot.resolve(activeOfflineKey), FileTime.from(threeHoursAgo));

        // 2. Upload a second offline artifact, soft-delete it in DB only (simulating a missed post-commit storage delete),
        //    and age its blob past the grace window.
        Map<String, Object> softDeletedArtifact = offlineArtifacts.upload(
                sel, "BID", "BID-ORPHAN-1", "PRICING", "Retired Pricing", null,
                new MockMultipartFile("file", "Retired_Pricing.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        "Soft-deleted blob left behind".getBytes(StandardCharsets.UTF_8)));
        long softDeletedId = ((Number) softDeletedArtifact.get("id")).longValue();
        String softDeletedKey = String.valueOf(softDeletedArtifact.get("storageKey"));
        jdbc.sql("UPDATE DS_OFFLINE_ARTIFACT SET STATUS = 'DELETED' WHERE ARTIFACT_ID = :id")
                .param("id", softDeletedId).update();
        Files.setLastModifiedTime(storageRoot.resolve(softDeletedKey), FileTime.from(threeHoursAgo));

        // 3. Plant a stale unreferenced blob under offline/ (e.g. from a crashed upload).
        String staleUnreferencedKey = "offline/handover/OPP-999/ART-STALE-brief.pdf";
        objectStorage.put(staleUnreferencedKey,
                new ByteArrayInputStream("Stale unreferenced offline blob".getBytes(StandardCharsets.UTF_8)), 1024 * 1024);
        Files.setLastModifiedTime(storageRoot.resolve(staleUnreferencedKey), FileTime.from(threeHoursAgo));

        // 4. Plant a recent unreferenced blob under offline/ within the grace window (simulates in-flight upload).
        String recentOfflineKey = "offline/meeting/MTG-999/ART-INFLIGHT-notes.txt";
        objectStorage.put(recentOfflineKey,
                new ByteArrayInputStream("In-flight offline upload".getBytes(StandardCharsets.UTF_8)), 1024 * 1024);
        Files.setLastModifiedTime(storageRoot.resolve(recentOfflineKey), FileTime.from(tenMinutesAgo));

        // 5. Run reconciliation.
        StorageOrphanReconciliationJob.ReconciliationResult result = reconciliationJob.reconcile();

        // Active offline artifact and recent in-flight upload are preserved.
        try (DocumentObjectStorage.StoredStream stream = objectStorage.open(activeOfflineKey).orElseThrow()) {
            assertThat(stream.content().readAllBytes()).isEqualTo(activeBytes);
        }
        assertThat(objectStorage.open(recentOfflineKey)).isPresent();

        // Both the soft-deleted blob and the stale unreferenced blob are purged.
        assertThat(objectStorage.open(softDeletedKey)).isEmpty();
        assertThat(objectStorage.open(staleUnreferencedKey)).isEmpty();
        assertThat(result.purgedKeys()).contains(softDeletedKey, staleUnreferencedKey);

        Integer offlineAuditCount = jdbc.sql(
                "SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'storage.orphans.purged' AND ENTITY_ID = 'offline'")
                .query(Integer.class).single();
        assertThat(offlineAuditCount).isGreaterThanOrEqualTo(1);
    }

    private String staffToken(String login) throws Exception {
        MvcResult res = mvc.perform(post(API + "/session/actions/demo-sign-in")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"login\":\"" + login + "\"}"))
                .andReturn();
        assertThat(res.getResponse().getStatus()).isEqualTo(200);
        return json.readTree(res.getResponse().getContentAsString()).get("token").asText();
    }
}
