package com.intellect.dealstudio.artifacts;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("local")
@Transactional
class OfflineArtifactUploadTest {

    @Autowired OfflineArtifactService artifacts;
    @Autowired CallerService callers;

    private Caller as(String login) {
        return callers.load(login);
    }

    @Test
    void uploadDownloadAndDeleteOfflineArtifactsAcrossWorkspaces() throws Exception {
        Caller sel = as("sam.okafor");
        byte[] payload = "Signed Bank Danamon SOW v1.2 — offline execution copy".getBytes(StandardCharsets.UTF_8);
        MockMultipartFile file = new MockMultipartFile(
                "file", "Bank_Danamon_Signed_SOW.pdf", "application/pdf", payload);

        Map<String, Object> uploaded = artifacts.upload(
                sel, "HANDOVER", "OPP-2027-014", "SIGNED_SOW",
                "Signed SOW & Delivery Pack", "Signed offline with client procurement.", file);

        long id = ((Number) uploaded.get("id")).longValue();
        assertEquals("HANDOVER", uploaded.get("scopeType"));
        assertEquals("OPP-2027-014", uploaded.get("scopeRef"));
        assertEquals("SIGNED_SOW", uploaded.get("category"));
        assertEquals(64, String.valueOf(uploaded.get("sha256Hash")).length());

        // Listed under scope
        List<Map<String, Object>> listed = artifacts.list(sel, "HANDOVER", "OPP-2027-014");
        assertEquals(1, listed.size());
        assertEquals("Bank_Danamon_Signed_SOW.pdf", listed.get(0).get("fileName"));

        // Download round-trip matches exact bytes
        OfflineArtifactService.DownloadResult dl = artifacts.download(sel, id);
        try (var stream = dl.stream()) {
            byte[] readBack = stream.content().readAllBytes();
            assertArrayEquals(payload, readBack);
        }

        // Delete removes from active list and cleans up object storage
        artifacts.delete(sel, id);
        assertTrue(artifacts.list(sel, "HANDOVER", "OPP-2027-014").isEmpty());
        assertThrows(ApiException.class, () -> artifacts.download(sel, id));
    }

    @Test
    void rejectsUnsupportedFileTypesAndUnauthorisedRoles() {
        Caller sel = as("sam.okafor");
        MockMultipartFile exe = new MockMultipartFile(
                "file", "script.exe", "application/octet-stream", "MZ".getBytes(StandardCharsets.UTF_8));
        ApiException badType = assertThrows(ApiException.class, () ->
                artifacts.upload(sel, "MEETING", "MTG-1001", "MEETING_NOTES", "Notes", null, exe));
        assertEquals(ErrorCode.IMPORT_FILE_TYPE, badType.code());

        Caller partner = as("maya.fischer");
        ApiException denied = assertThrows(ApiException.class, () ->
                artifacts.list(partner, "HANDOVER", "OPP-2027-014"));
        assertEquals(ErrorCode.SCREEN_NOT_ALLOWED, denied.code());
    }
}
