package com.intellect.dealstudio.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.artifacts.OfflineArtifactService;
import com.intellect.dealstudio.health.HealthController;
import com.intellect.dealstudio.iam.AuthProvider;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;
import com.intellect.dealstudio.jobs.StorageOrphanReconciliationJob;
import com.intellect.dealstudio.pursuit.PursuitDao;
import com.intellect.dealstudio.pursuit.PursuitService;
import com.intellect.dealstudio.room.RoomSellerService;
import com.intellect.dealstudio.room.RoomService;

/**
 * End-to-end Spring integration test verifying {@code dealstudio.storage.mode=s3} wires
 * {@link S3DocumentObjectStorage} and streams microsite document uploads, downloads, and deletes
 * through an S3-compatible / OCI Object Storage HTTP endpoint.
 */
@SpringBootTest
@ActiveProfiles("local")
@AutoConfigureMockMvc
class S3StorageSpringIntegrationTest {

    private static final String API = "/api/ds/v1";

    private static S3DocumentObjectStorageTest.MockS3Server s3Server;

    @BeforeAll
    static void startMockS3() throws IOException {
        s3Server = new S3DocumentObjectStorageTest.MockS3Server();
    }

    @AfterAll
    static void stopMockS3() {
        if (s3Server != null) {
            s3Server.close();
        }
    }

    @DynamicPropertySource
    static void configureS3Storage(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url",
                () -> "jdbc:h2:mem:s3storageint;MODE=Oracle;DB_CLOSE_DELAY=-1;DEFAULT_NULL_ORDERING=HIGH");
        registry.add("dealstudio.storage.mode", () -> "s3");
        registry.add("dealstudio.storage.s3.endpoint", () -> s3Server.endpointUrl());
        registry.add("dealstudio.storage.s3.region", () -> "us-ashburn-1");
        registry.add("dealstudio.storage.s3.bucket", () -> "intellect-dealstudio-prod");
        registry.add("dealstudio.storage.s3.key-prefix", () -> "dealstudio");
        registry.add("dealstudio.storage.s3.path-style-access", () -> "true");
        registry.add("dealstudio.storage.s3.access-key", () -> "test-oci-access");
        registry.add("dealstudio.storage.s3.secret-key", () -> "test-oci-secret");
        // Small part size in test so a 48 KB PDF exercises streaming multipart upload across 6 parts.
        registry.add("dealstudio.storage.s3.part-size-bytes", () -> "8192");
        registry.add("dealstudio.storage.orphan-grace-minutes", () -> "60");
        registry.add("dealstudio.jobs.enabled", () -> "false");
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired PursuitService pursuit;
    @Autowired PursuitDao pursuitDao;
    @Autowired OfflineArtifactService offlineArtifacts;
    @Autowired RoomSellerService sellerRoom;
    @Autowired RoomService roomService;
    @Autowired CallerService callers;
    @Autowired DocumentObjectStorage objectStorage;
    @Autowired StorageOrphanReconciliationJob reconciliationJob;
    @Autowired JdbcClient jdbc;
    @Autowired Flyway flyway;
    @Autowired AuthProvider authProvider;
    @Autowired Clock clock;

    @Test
    void readinessEndpointChecksS3BucketAccessAndReports403AndUnreachable() throws Exception {
        // Healthy bucket -> 200 UP
        MvcResult okRes = mvc.perform(get("/health/ready")).andReturn();
        assertThat(okRes.getResponse().getStatus()).isEqualTo(200);
        JsonNode okBody = json.readTree(okRes.getResponse().getContentAsString());
        assertThat(okBody.get("status").asText()).isEqualTo("UP");
        assertThat(okBody.get("database").asText()).isEqualTo("UP");
        assertThat(okBody.get("storage").asText()).isEqualTo("UP");
        assertThat(okBody.get("storageMode").asText()).isEqualTo("s3");
        assertThat(okBody.has("storageError")).isFalse();
        assertThat(s3Server.lastHeadPath).isEqualTo("/intellect-dealstudio-prod");

        // 403 Forbidden from bucket HEAD -> 503 DOWN, while /health/live stays 200 UP
        s3Server.enqueueOverride("HEAD", new S3DocumentObjectStorageTest.ScriptedResponse(403, null, ""));
        MvcResult deniedRes = mvc.perform(get("/health/ready")).andReturn();
        assertThat(deniedRes.getResponse().getStatus()).isEqualTo(503);
        JsonNode deniedBody = json.readTree(deniedRes.getResponse().getContentAsString());
        assertThat(deniedBody.get("status").asText()).isEqualTo("DOWN");
        assertThat(deniedBody.get("database").asText()).isEqualTo("UP");
        assertThat(deniedBody.get("storage").asText()).isEqualTo("DOWN");
        assertThat(deniedBody.get("storageMode").asText()).isEqualTo("s3");
        assertThat(deniedBody.get("storageError").asText()).contains("403");

        MvcResult liveRes = mvc.perform(get("/health/live")).andReturn();
        assertThat(liveRes.getResponse().getStatus()).isEqualTo(200);
        assertThat(json.readTree(liveRes.getResponse().getContentAsString()).get("status").asText()).isEqualTo("UP");

        // Unreachable endpoint -> 503 DOWN
        S3DocumentObjectStorageTest.MockS3Server stopped = new S3DocumentObjectStorageTest.MockS3Server();
        String deadEndpoint = stopped.endpointUrl();
        stopped.close();
        DocumentStorageProperties.S3 unreachableCfg = new DocumentStorageProperties.S3();
        unreachableCfg.setEndpoint(deadEndpoint);
        unreachableCfg.setRegion("us-ashburn-1");
        unreachableCfg.setBucket("intellect-dealstudio-prod");
        unreachableCfg.setPathStyleAccess(true);
        unreachableCfg.setAccessKey("test-oci-access");
        unreachableCfg.setSecretKey("test-oci-secret");
        unreachableCfg.setReadinessTimeoutSeconds(2);
        HealthController unreachableHealth = new HealthController(
                jdbc, flyway, authProvider, new S3DocumentObjectStorage(unreachableCfg, Clock.systemUTC()));
        ResponseEntity<Map<String, Object>> unreachableRes = unreachableHealth.ready();
        assertThat(unreachableRes.getStatusCode().value()).isEqualTo(503);
        assertThat(unreachableRes.getBody())
                .containsEntry("status", "DOWN")
                .containsEntry("database", "UP")
                .containsEntry("storage", "DOWN")
                .containsEntry("storageMode", "s3")
                .containsEntry("storageError", "Storage endpoint unreachable");
    }

    @Test
    @SuppressWarnings("unchecked")
    void endToEndMultipartUploadStreamDownloadAndDeleteOverS3() throws Exception {
        assertThat(objectStorage).isInstanceOf(S3DocumentObjectStorage.class);

        String selToken = staffToken("sam.okafor");
        Caller sel = callers.load("sam.okafor");
        Caller fap = callers.load("jordan.lee");

        Map<String, Object> created = pursuit.createRoom(sel, "s3-int-room-0001", Map.of(
                "accountName", "Helvetia Commercial Bank",
                "websiteUrl", "https://helvetia.example",
                "templateId", "tpl-uk-private-wealth",
                "engagementType", "new-logo",
                "expiryDays", 30,
                "primaryColor", "#1B365D",
                "accentColor", "#C49A6C"));
        String roomId = String.valueOf(created.get("id"));
        String version = String.valueOf(created.get("version"));

        // 48 KB deterministic payload -> 6 multipart parts of 8 KB each.
        byte[] payload = new byte[48 * 1024];
        byte[] header = "%PDF-1.7\n%Helvetia Proposal Pack\n".getBytes(StandardCharsets.UTF_8);
        System.arraycopy(header, 0, payload, 0, header.length);
        for (int i = header.length; i < payload.length; i++) {
            payload[i] = (byte) ((i * 17 + 5) & 0xFF);
        }
        String expectedSha = sha256Hex(payload);

        MockMultipartFile part = new MockMultipartFile(
                "file", "Helvetia_Proposal.pdf", "application/pdf", new ByteArrayInputStream(payload));
        MvcResult uploadRes = mvc.perform(multipart(API + "/pursuit/rooms/" + roomId + "/documents")
                        .file(part)
                        .param("title", "Helvetia Commercial Proposal")
                        .param("category", "submission")
                        .param("requiresNda", "false")
                        .header("Authorization", "Bearer " + selToken)
                        .header("If-Match", "\"" + version + "\""))
                .andReturn();
        assertThat(uploadRes.getResponse().getStatus())
                .as(uploadRes.getResponse().getContentAsString())
                .isEqualTo(201);
        JsonNode afterUpload = json.readTree(uploadRes.getResponse().getContentAsString());
        String docId = afterUpload.get("documents").get(0).get("id").asText();
        version = afterUpload.get("version").asText();

        String storageKey = String.valueOf(pursuitDao.roomDocument(roomId, docId).orElseThrow().get("storageKey"));
        assertThat(s3Server.objects).containsKey("/intellect-dealstudio-prod/dealstudio/" + storageKey);
        assertThat(s3Server.completedUploads).isNotEmpty();

        // Also upload and delete a draft doc to confirm DELETE propagates to S3.
        MockMultipartFile draftPart = new MockMultipartFile(
                "file", "Scratch.txt", "text/plain", "scratch-note".getBytes(StandardCharsets.UTF_8));
        MvcResult draftUpload = mvc.perform(multipart(API + "/pursuit/rooms/" + roomId + "/documents")
                        .file(draftPart)
                        .param("title", "Scratch Note")
                        .param("category", "technical")
                        .param("requiresNda", "false")
                        .header("Authorization", "Bearer " + selToken)
                        .header("If-Match", "\"" + version + "\""))
                .andReturn();
        assertThat(draftUpload.getResponse().getStatus()).isEqualTo(201);
        JsonNode afterDraft = json.readTree(draftUpload.getResponse().getContentAsString());
        String draftDocId = afterDraft.get("documents").get(1).get("id").asText();
        String draftKey = String.valueOf(pursuitDao.roomDocument(roomId, draftDocId).orElseThrow().get("storageKey"));
        version = afterDraft.get("version").asText();
        assertThat(s3Server.objects).containsKey("/intellect-dealstudio-prod/dealstudio/" + draftKey);

        MvcResult delRes = mvc.perform(delete(API + "/pursuit/rooms/" + roomId + "/documents/" + draftDocId)
                        .header("Authorization", "Bearer " + selToken)
                        .header("If-Match", "\"" + version + "\""))
                .andReturn();
        assertThat(delRes.getResponse().getStatus()).isEqualTo(200);
        assertThat(s3Server.objects).doesNotContainKey("/intellect-dealstudio-prod/dealstudio/" + draftKey);
        version = json.readTree(delRes.getResponse().getContentAsString()).get("version").asText();

        // Publish room, invite guest, and stream the proposal back from S3.
        Map<String, Object> resolved = pursuit.resolveGuard(sel, roomId, "G-COPY", version);
        Map<String, Object> submitted = pursuit.submitRoom(sel, roomId, String.valueOf(resolved.get("version")));
        Map<String, Object> approved = pursuit.approveRoom(fap, roomId, String.valueOf(submitted.get("version")));
        String guestRoomRef = String.valueOf(approved.get("guestRoomRef"));

        Map<String, Object> invited = sellerRoom.invite(sel, guestRoomRef, "s3-inv-0001",
                Map.of("email", "claire.dubois@helvetia.example", "name", "Claire Dubois", "role", "PIT"));
        String link = String.valueOf(((Map<String, Object>) invited.get("invite")).get("link"));
        String tokenParam = link.substring(link.indexOf("token=") + "token=".length());
        String guestAuth = "Bearer " + roomService.acceptInvite(Map.of("token", tokenParam)).get("token");

        MvcResult asyncStart = mvc.perform(get(API + "/rooms/" + guestRoomRef + "/documents/" + docId + "/content")
                        .header("Authorization", guestAuth))
                .andExpect(request().asyncStarted())
                .andReturn();
        MvcResult streamed = mvc.perform(asyncDispatch(asyncStart)).andReturn();
        assertThat(streamed.getResponse().getStatus()).isEqualTo(200);
        assertThat(streamed.getResponse().getContentType()).isEqualTo("application/pdf");
        assertThat(streamed.getResponse().getHeader(HttpHeaders.CONTENT_DISPOSITION))
                .contains("Helvetia_Proposal.pdf");
        assertThat(streamed.getResponse().getContentLengthLong()).isEqualTo(payload.length);
        assertThat(sha256Hex(streamed.getResponse().getContentAsByteArray())).isEqualTo(expectedSha);
    }

    @Test
    @SuppressWarnings("unchecked")
    void orphanReconciliationOverS3PreservesActiveAndRecentObjectsWhilePurgingStaleBlobs() throws Exception {
        assertThat(objectStorage).isInstanceOf(S3DocumentObjectStorage.class);

        final String bucketPrefix = "/intellect-dealstudio-prod/dealstudio/";
        Caller sel = callers.load("sam.okafor");
        Instant threeHoursAgo = clock.instant().minus(Duration.ofHours(3)).truncatedTo(ChronoUnit.MILLIS);
        Instant tenMinutesAgo = clock.instant().minus(Duration.ofMinutes(10)).truncatedTo(ChronoUnit.MILLIS);

        // 1. Upload an active Deal Room document referenced by DS_PUR_ROOM_DOC and age it beyond the 60-minute grace window.
        Map<String, Object> room = pursuit.createRoom(sel, "s3-orphan-room-0001", Map.of(
                "accountName", "Nordic Maritime Bank",
                "websiteUrl", "https://nordicmaritime.example",
                "templateId", "tpl-uk-private-wealth",
                "engagementType", "new-logo",
                "expiryDays", 30,
                "primaryColor", "#1B365D",
                "accentColor", "#C49A6C"));
        String roomId = String.valueOf(room.get("id"));
        String version = String.valueOf(room.get("version"));

        byte[] activeRoomBytes = "Active S3 room proposal payload".getBytes(StandardCharsets.UTF_8);
        Map<String, Object> updated = pursuit.addDocumentStream(
                sel, roomId, version,
                "Nordic Proposal", "submission", "Active S3 document",
                "Nordic_Proposal.pdf", "application/pdf", false,
                new ByteArrayInputStream(activeRoomBytes));
        List<Map<String, Object>> docs = (List<Map<String, Object>>) updated.get("documents");
        String activeDocId = String.valueOf(docs.get(0).get("id"));
        String activeRoomKey = String.valueOf(pursuitDao.roomDocument(roomId, activeDocId).orElseThrow().get("storageKey"));
        assertThat(s3Server.objects).containsKey(bucketPrefix + activeRoomKey);
        s3Server.setLastModified(bucketPrefix + activeRoomKey, threeHoursAgo);

        // 2. Plant two stale unreferenced room blobs and one recent unreferenced room blob (within grace window).
        String staleRoomKey1 = "rooms/RM-S3-PURGED-1/DOC-901";
        byte[] staleRoomBytes1 = "Stale S3 orphan blob 1".getBytes(StandardCharsets.UTF_8);
        objectStorage.put(staleRoomKey1, new ByteArrayInputStream(staleRoomBytes1), 1024 * 1024);
        s3Server.setLastModified(bucketPrefix + staleRoomKey1, threeHoursAgo);

        String staleRoomKey2 = "rooms/RM-S3-PURGED-2/DOC-902";
        byte[] staleRoomBytes2 = "Stale S3 orphan blob 2".getBytes(StandardCharsets.UTF_8);
        objectStorage.put(staleRoomKey2, new ByteArrayInputStream(staleRoomBytes2), 1024 * 1024);
        s3Server.setLastModified(bucketPrefix + staleRoomKey2, threeHoursAgo);

        String recentRoomKey = "rooms/RM-S3-INFLIGHT/DOC-903";
        byte[] recentRoomBytes = "Recent in-flight S3 upload".getBytes(StandardCharsets.UTF_8);
        objectStorage.put(recentRoomKey, new ByteArrayInputStream(recentRoomBytes), 1024 * 1024);
        s3Server.setLastModified(bucketPrefix + recentRoomKey, tenMinutesAgo);

        // 3. Exercise the offline/ prefix as well: one active (aged), one stale unreferenced, one recent unreferenced.
        byte[] activeOfflineBytes = "Active S3 offline pricing model".getBytes(StandardCharsets.UTF_8);
        Map<String, Object> activeArtifact = offlineArtifacts.upload(
                sel, "BID", "BID-S3-ORPHAN-1", "PRICING", "Active S3 Pricing", null,
                new MockMultipartFile("file", "Active_S3_Pricing.xlsx",
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", activeOfflineBytes));
        String activeOfflineKey = String.valueOf(activeArtifact.get("storageKey"));
        s3Server.setLastModified(bucketPrefix + activeOfflineKey, threeHoursAgo);

        String staleOfflineKey = "offline/handover/OPP-S3-999/ART-STALE-1.pdf";
        byte[] staleOfflineBytes = "Stale S3 offline orphan".getBytes(StandardCharsets.UTF_8);
        objectStorage.put(staleOfflineKey, new ByteArrayInputStream(staleOfflineBytes), 1024 * 1024);
        s3Server.setLastModified(bucketPrefix + staleOfflineKey, threeHoursAgo);

        String recentOfflineKey = "offline/meeting/MTG-S3-999/ART-INFLIGHT-1.txt";
        objectStorage.put(recentOfflineKey,
                new ByteArrayInputStream("Recent S3 offline upload".getBytes(StandardCharsets.UTF_8)), 1024 * 1024);
        s3Server.setLastModified(bucketPrefix + recentOfflineKey, tenMinutesAgo);

        // 4. Plant stale objects outside managed prefixes and outside the configured key-prefix to confirm isolation.
        String unmanagedKey = "exports/reports/EXP-S3-1.pdf";
        objectStorage.put(unmanagedKey,
                new ByteArrayInputStream("Unmanaged export report".getBytes(StandardCharsets.UTF_8)), 1024 * 1024);
        s3Server.setLastModified(bucketPrefix + unmanagedKey, threeHoursAgo);

        String otherPrefixPath = "/intellect-dealstudio-prod/other-tenant/rooms/RM-OTHER/DOC-1";
        s3Server.objects.put(otherPrefixPath, "Other tenant object".getBytes(StandardCharsets.UTF_8));
        s3Server.setLastModified(otherPrefixPath, threeHoursAgo);

        // 5. Force multi-page ListObjectsV2 pagination (page size 2) and run reconciliation.
        int listCallsBefore = s3Server.listRequestCount.get();
        StorageOrphanReconciliationJob.ReconciliationResult result;
        s3Server.listPageSize = 2;
        try {
            result = reconciliationJob.reconcile();
        } finally {
            s3Server.listPageSize = 1000;
        }

        // Verify ListObjectsV2 paginated across multiple pages (rooms/ has >=4 keys -> >=2 pages, offline/ has >=3 keys -> >=2 pages).
        assertThat(s3Server.listRequestCount.get() - listCallsBefore).isGreaterThanOrEqualTo(4);

        // Verify only the 3 stale unreferenced blobs were purged, with key-prefix cleanly stripped.
        long expectedReclaimed = staleRoomBytes1.length + staleRoomBytes2.length + staleOfflineBytes.length;
        assertThat(result.purgedCount()).isEqualTo(3);
        assertThat(result.reclaimedBytes()).isEqualTo(expectedReclaimed);
        assertThat(result.activePreservedCount()).isGreaterThanOrEqualTo(2);
        assertThat(result.recentPreservedCount()).isGreaterThanOrEqualTo(2);
        assertThat(result.purgedKeys()).containsExactlyInAnyOrder(staleRoomKey1, staleRoomKey2, staleOfflineKey);

        // Verify stale unreferenced blobs were deleted from the mock bucket.
        assertThat(s3Server.objects)
                .doesNotContainKey(bucketPrefix + staleRoomKey1)
                .doesNotContainKey(bucketPrefix + staleRoomKey2)
                .doesNotContainKey(bucketPrefix + staleOfflineKey);
        assertThat(objectStorage.open(staleRoomKey1)).isEmpty();
        assertThat(objectStorage.open(staleRoomKey2)).isEmpty();
        assertThat(objectStorage.open(staleOfflineKey)).isEmpty();

        // Verify active DS_PUR_ROOM_DOC and DS_OFFLINE_ARTIFACT blobs survived intact and stream exact bytes.
        assertThat(s3Server.objects)
                .containsKey(bucketPrefix + activeRoomKey)
                .containsKey(bucketPrefix + activeOfflineKey);
        try (DocumentObjectStorage.StoredStream stream = objectStorage.open(activeRoomKey).orElseThrow()) {
            assertThat(stream.content().readAllBytes()).isEqualTo(activeRoomBytes);
        }
        try (DocumentObjectStorage.StoredStream stream = objectStorage.open(activeOfflineKey).orElseThrow()) {
            assertThat(stream.content().readAllBytes()).isEqualTo(activeOfflineBytes);
        }

        // Verify recent in-flight objects, unmanaged prefix objects, and other-tenant objects were preserved.
        assertThat(s3Server.objects)
                .containsKey(bucketPrefix + recentRoomKey)
                .containsKey(bucketPrefix + recentOfflineKey)
                .containsKey(bucketPrefix + unmanagedKey)
                .containsKey(otherPrefixPath);

        // Verify audit trail recorded purge events for both prefixes.
        Integer roomsAudit = jdbc.sql(
                "SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'storage.orphans.purged' AND ENTITY_ID = 'rooms'")
                .query(Integer.class).single();
        Integer offlineAudit = jdbc.sql(
                "SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'storage.orphans.purged' AND ENTITY_ID = 'offline'")
                .query(Integer.class).single();
        assertThat(roomsAudit).isGreaterThanOrEqualTo(1);
        assertThat(offlineAudit).isGreaterThanOrEqualTo(1);
    }

    private String staffToken(String login) throws Exception {
        MvcResult res = mvc.perform(post(API + "/session/actions/demo-sign-in")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"login\":\"" + login + "\"}"))
                .andReturn();
        assertThat(res.getResponse().getStatus()).isEqualTo(200);
        return json.readTree(res.getResponse().getContentAsString()).get("token").asText();
    }

    private static String sha256Hex(byte[] data) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
    }
}
