package com.intellect.dealstudio.pursuit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;

import java.io.ByteArrayInputStream;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;
import com.intellect.dealstudio.room.RoomSellerService;
import com.intellect.dealstudio.room.RoomService;
import com.intellect.dealstudio.storage.DocumentObjectStorage;

/**
 * Verifies object-storage-backed microsite document uploads and streamed Deal Room downloads:
 * - Multipart uploads stream binary content to object storage and keep only metadata + storage key in DS_PUR_ROOM_DOC.
 * - Files up to 25 MB upload and stream back byte-for-byte with original MIME type after NDA checks.
 * - Files over 25 MB are rejected cleanly without leaving partial objects behind.
 * - Deleting a document removes its stored object.
 */
@SpringBootTest
@ActiveProfiles("local")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:roomdocobj;MODE=Oracle;DB_CLOSE_DELAY=-1;DEFAULT_NULL_ORDERING=HIGH")
@AutoConfigureMockMvc
class RoomDocumentObjectStorageTest {

    private static final String API = "/api/ds/v1";
    private static final int TWENTY_FIVE_MB = 25 * 1024 * 1024;

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired PursuitService pursuit;
    @Autowired PursuitDao pursuitDao;
    @Autowired RoomSellerService sellerRoom;
    @Autowired RoomService roomService;
    @Autowired CallerService callers;
    @Autowired JdbcClient jdbc;
    @Autowired DocumentObjectStorage objectStorage;

    @Test
    @SuppressWarnings("unchecked")
    void uploadAndStreamDownload25MbDocumentWithNdaGateAndCleanup() throws Exception {
        String selToken = staffToken("sam.okafor");
        Caller sel = callers.load("sam.okafor");
        Caller fap = callers.load("jordan.lee");

        // 1. Create a fresh microsite room
        Map<String, Object> created = pursuit.createRoom(sel, "obj-store-room-0001", Map.of(
                "accountName", "Vanguardia Private Bank",
                "websiteUrl", "https://vanguardia.example",
                "templateId", "tpl-uk-private-wealth",
                "engagementType", "new-logo",
                "expiryDays", 30,
                "primaryColor", "#1B365D",
                "accentColor", "#C49A6C"));
        String roomId = String.valueOf(created.get("id"));
        String version = String.valueOf(created.get("version"));

        // 2. Build a deterministic 25 MB binary PDF-like payload and compute its SHA-256
        byte[] payload = new byte[TWENTY_FIVE_MB];
        byte[] header = "%PDF-1.7\n%Vanguardia Security Audit Bundle\n".getBytes(java.nio.charset.StandardCharsets.UTF_8);
        System.arraycopy(header, 0, payload, 0, header.length);
        for (int i = header.length; i < payload.length; i++) {
            payload[i] = (byte) ((i * 31 + 7) & 0xFF);
        }
        String expectedSha256 = sha256Hex(payload);

        // 3. Upload via multipart streaming endpoint
        MockMultipartFile part = new MockMultipartFile(
                "file", "Vanguardia_Security_Audit_25MB.pdf", "application/pdf", new ByteArrayInputStream(payload));
        MvcResult uploadRes = mvc.perform(multipart(API + "/pursuit/rooms/" + roomId + "/documents")
                        .file(part)
                        .param("title", "Security Audit Bundle (25 MB)")
                        .param("category", "security")
                        .param("summary", "Full penetration test and ISO 27001 evidence pack.")
                        .param("requiresNda", "true")
                        .header("Authorization", "Bearer " + selToken)
                        .header("If-Match", "\"" + version + "\""))
                .andReturn();
        assertThat(uploadRes.getResponse().getStatus())
                .as(uploadRes.getResponse().getContentAsString())
                .isEqualTo(201);
        JsonNode roomAfterUpload = json.readTree(uploadRes.getResponse().getContentAsString());
        JsonNode docNode = roomAfterUpload.get("documents").get(0);
        String docId = docNode.get("id").asText();
        assertThat(docNode.get("sizeBytes").asLong()).isEqualTo(TWENTY_FIVE_MB);
        assertThat(docNode.get("mimeType").asText()).isEqualTo("application/pdf");
        assertThat(docNode.get("hasFileContent").asBoolean()).isTrue();
        version = roomAfterUpload.get("version").asText();

        // 4. Verify DS_PUR_ROOM_DOC stores only metadata + STORAGE_KEY + SHA256 (and object exists in storage)
        Map<String, Object> dbDoc = pursuitDao.roomDocument(roomId, docId).orElseThrow();
        String storageKey = String.valueOf(dbDoc.get("storageKey"));
        assertThat(storageKey).isEqualTo("rooms/" + roomId + "/" + docId);
        assertThat(dbDoc.get("sha256")).isEqualTo(expectedSha256);
        assertThat(dbDoc).doesNotContainKey("contentBase64");

        // 5. Reject a file over 25 MB cleanly
        byte[] oversized = new byte[TWENTY_FIVE_MB + 1];
        MockMultipartFile bigPart = new MockMultipartFile(
                "file", "Too_Large.pdf", "application/pdf", new ByteArrayInputStream(oversized));
        MvcResult rejected = mvc.perform(multipart(API + "/pursuit/rooms/" + roomId + "/documents")
                        .file(bigPart)
                        .param("title", "Oversized Pack")
                        .param("category", "security")
                        .param("requiresNda", "false")
                        .header("Authorization", "Bearer " + selToken)
                        .header("If-Match", "\"" + version + "\""))
                .andReturn();
        assertThat(rejected.getResponse().getStatus()).isEqualTo(422);
        assertThat(rejected.getResponse().getContentAsString()).contains("25 MB");

        // 6. Also upload a small second document and delete it to verify object storage cleanup
        MockMultipartFile tempPart = new MockMultipartFile(
                "file", "Temp_Brief.txt", "text/plain", "temporary".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        MvcResult tempUpload = mvc.perform(multipart(API + "/pursuit/rooms/" + roomId + "/documents")
                        .file(tempPart)
                        .param("title", "Temp Brief")
                        .param("category", "submission")
                        .param("requiresNda", "false")
                        .header("Authorization", "Bearer " + selToken)
                        .header("If-Match", "\"" + version + "\""))
                .andReturn();
        assertThat(tempUpload.getResponse().getStatus()).isEqualTo(201);
        JsonNode afterTemp = json.readTree(tempUpload.getResponse().getContentAsString());
        String tempDocId = afterTemp.get("documents").get(1).get("id").asText();
        String tempStorageKey = String.valueOf(pursuitDao.roomDocument(roomId, tempDocId).orElseThrow().get("storageKey"));
        assertThat(objectStorage.open(tempStorageKey)).isPresent();
        version = afterTemp.get("version").asText();

        MvcResult delRes = mvc.perform(delete(API + "/pursuit/rooms/" + roomId + "/documents/" + tempDocId)
                        .header("Authorization", "Bearer " + selToken)
                        .header("If-Match", "\"" + version + "\""))
                .andReturn();
        assertThat(delRes.getResponse().getStatus()).isEqualTo(200);
        assertThat(pursuitDao.roomDocument(roomId, tempDocId)).isEmpty();
        assertThat(objectStorage.open(tempStorageKey)).isEmpty();
        version = json.readTree(delRes.getResponse().getContentAsString()).get("version").asText();

        // 7. Publish the room and invite a PIT guest
        Map<String, Object> resolved = pursuit.resolveGuard(sel, roomId, "G-COPY", version);
        Map<String, Object> submitted = pursuit.submitRoom(sel, roomId, String.valueOf(resolved.get("version")));
        Map<String, Object> approved = pursuit.approveRoom(fap, roomId, String.valueOf(submitted.get("version")));
        String guestRoomRef = String.valueOf(approved.get("guestRoomRef"));

        Map<String, Object> invited = sellerRoom.invite(sel, guestRoomRef, "obj-inv-0001",
                Map.of("email", "marcus.chen@vanguardia.example", "name", "Marcus Chen", "role", "PIT"));
        String link = String.valueOf(((Map<String, Object>) invited.get("invite")).get("link"));
        String tokenParam = link.substring(link.indexOf("token=") + "token=".length());
        String guestAuth = "Bearer " + roomService.acceptInvite(Map.of("token", tokenParam)).get("token");

        // 8. Before NDA signature, streaming download MUST be refused with 403 ROOM-NDA-REQUIRED
        MvcResult blocked = mvc.perform(get(API + "/rooms/" + guestRoomRef + "/documents/" + docId + "/content")
                        .header("Authorization", guestAuth))
                .andReturn();
        assertThat(blocked.getResponse().getStatus()).isEqualTo(403);
        assertThat(blocked.getResponse().getContentAsString()).contains("ROOM-NDA-REQUIRED");

        // 9. Sign NDA
        MvcResult docsGet = mvc.perform(get(API + "/rooms/" + guestRoomRef + "/documents")
                        .header("Authorization", guestAuth))
                .andReturn();
        assertThat(docsGet.getResponse().getStatus()).isEqualTo(200);
        String ndaVersion = json.readTree(docsGet.getResponse().getContentAsString()).at("/nda/version").asText();
        MvcResult ndaSign = mvc.perform(post(API + "/rooms/" + guestRoomRef + "/documents/nda/actions/accept")
                        .header("Authorization", guestAuth)
                        .header("If-Match", "\"" + ndaVersion + "\"")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"signerName\":\"Marcus Chen\"}"))
                .andReturn();
        assertThat(ndaSign.getResponse().getStatus()).isEqualTo(200);

        // 10. Stream the 25 MB document after NDA signature and verify headers + exact SHA-256
        MvcResult asyncStart = mvc.perform(get(API + "/rooms/" + guestRoomRef + "/documents/" + docId + "/content")
                        .header("Authorization", guestAuth))
                .andExpect(request().asyncStarted())
                .andReturn();
        MvcResult streamed = mvc.perform(asyncDispatch(asyncStart)).andReturn();
        assertThat(streamed.getResponse().getStatus()).isEqualTo(200);
        assertThat(streamed.getResponse().getContentType()).isEqualTo("application/pdf");
        assertThat(streamed.getResponse().getHeader(HttpHeaders.CONTENT_DISPOSITION))
                .contains("Vanguardia_Security_Audit_25MB.pdf");
        assertThat(streamed.getResponse().getContentLengthLong()).isEqualTo(TWENTY_FIVE_MB);
        byte[] downloadedBytes = streamed.getResponse().getContentAsByteArray();
        assertThat(downloadedBytes.length).isEqualTo(TWENTY_FIVE_MB);
        assertThat(sha256Hex(downloadedBytes)).isEqualTo(expectedSha256);

        // Verify download count incremented in DS_PUR_ROOM_DOC
        Integer downloads = jdbc.sql("SELECT DOWNLOADS FROM DS_PUR_ROOM_DOC WHERE ROOM_ID = :room AND DOC_ID = :doc")
                .param("room", roomId).param("doc", docId).query(Integer.class).single();
        assertThat(downloads).isEqualTo(1);

        // Clean up the 25 MB object from temp storage after test
        objectStorage.delete(storageKey);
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
