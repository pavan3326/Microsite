package com.intellect.dealstudio.pursuit;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;
import com.intellect.dealstudio.room.RoomRefusal;
import com.intellect.dealstudio.room.RoomSellerService;
import com.intellect.dealstudio.room.RoomService;
import com.intellect.dealstudio.room.RoomWorkspaceService;

/**
 * Wave 2 end-to-end verification (UXR-009, UXR-010, UXR-013..019, UXR-024):
 * 1. Visual section authoring, reordering, hiding, and copy guard re-evaluation on section text.
 * 2. Real document upload, NDA gating, and byte-exact download from DS_PUR_ROOM_DOC.
 * 3. Approved Deal Room exposes dynamic custom brand colours, monogram, and authored section order.
 * 4. Real Deal Room page views and downloads record into DS_PUR_ROOM_EVENT live telemetry.
 */
@SpringBootTest
@ActiveProfiles("local")
@Transactional
class Wave2AuthoringAndTelemetryTest {

    @Autowired PursuitService pursuit;
    @Autowired PursuitDao pursuitDao;
    @Autowired RoomSellerService sellerRoom;
    @Autowired RoomService roomService;
    @Autowired RoomWorkspaceService workspaceService;
    @Autowired CallerService callers;

    private Caller as(String login) {
        return callers.load(login);
    }

    @Test
    @SuppressWarnings("unchecked")
    void visualAuthoringRealDocumentsCustomBrandAndLiveTelemetryWorkEndToEnd() {
        Caller sel = as("sam.okafor");
        Caller fap = as("jordan.lee");

        // 1. Create a new prospect microsite
        Map<String, Object> created = pursuit.createRoom(sel, "w2-key-0001", Map.of(
                "accountName", "Solstice Private Bank",
                "websiteUrl", "https://solstice.example",
                "templateId", "tpl-uk-private-wealth",
                "engagementType", "new-logo",
                "expiryDays", 30,
                "primaryColor", "#1B365D",
                "accentColor", "#C49A6C"));
        String roomId = String.valueOf(created.get("id"));
        List<Map<String, Object>> initialSections = (List<Map<String, Object>>) created.get("sections");
        assertTrue(initialSections.size() >= 3);

        // 2. Reorder sections, add a custom section, hide one section, and customise monogram/colours
        List<Map<String, Object>> reordered = List.of(
                Map.of("id", "SEC-CUSTOM-1", "kind", "custom", "title", "Executive mandate brief",
                        "heading", "Tailored for Solstice Private Bank",
                        "body", "Direct summary of advisory modernization outcomes.", "audience", "ALL", "visible", true),
                Map.of("id", "SEC-SECURITY", "kind", "security", "title", "Security & UK hosting",
                        "heading", "FCA and UK GDPR controls",
                        "body", "Dedicated UK cloud with mutual NDA pack.", "audience", "PIT,PPR", "visible", true),
                Map.of("id", "SEC-HIDDEN", "kind", "custom", "title", "Internal draft notes",
                        "heading", "Hidden", "body", "TBD internal only", "audience", "ALL", "visible", false));

        Map<String, Object> updated = pursuit.updateRoom(sel, roomId, String.valueOf(created.get("version")), Map.of(
                "primaryColor", "#243B4A",
                "accentColor", "#2E7D6F",
                "monogram", "SPB",
                "notes", "Welcome Solstice Private Bank evaluation team.",
                "sections", reordered));
        assertEquals("SPB", updated.get("monogram"));
        assertEquals("#243B4A", updated.get("primaryColor"));
        List<Map<String, Object>> savedSections = (List<Map<String, Object>>) updated.get("sections");
        assertEquals(3, savedSections.size());
        assertEquals("SEC-CUSTOM-1", savedSections.get(0).get("id"));

        // 3. Upload a real NDA-gated security document and a public brief
        String payloadText = "Solstice Private Bank — ISO 27001 Architecture Pack v2";
        String payloadB64 = Base64.getEncoder().encodeToString(payloadText.getBytes(StandardCharsets.UTF_8));
        Map<String, Object> withDoc = pursuit.addDocument(sel, roomId, String.valueOf(updated.get("version")), Map.of(
                "title", "ISO 27001 Security Architecture",
                "category", "security",
                "summary", "Confidential cloud architecture and penetration test summary.",
                "fileName", "Solstice_Security_Pack.txt",
                "mimeType", "text/plain",
                "requiresNda", true,
                "contentBase64", payloadB64));
        List<Map<String, Object>> docs = (List<Map<String, Object>>) withDoc.get("documents");
        assertEquals(1, docs.size());
        String docId = String.valueOf(docs.get(0).get("id"));
        assertEquals(Boolean.TRUE, docs.get(0).get("requiresNda"));
        assertEquals(Boolean.TRUE, docs.get(0).get("hasFileContent"));

        // 4. Resolve guard, submit, and approve -> publishes isolated guest room with custom brand & authored sections
        Map<String, Object> resolved = pursuit.resolveGuard(sel, roomId, "G-COPY", String.valueOf(withDoc.get("version")));
        Map<String, Object> submitted = pursuit.submitRoom(sel, roomId, String.valueOf(resolved.get("version")));
        Map<String, Object> approved = pursuit.approveRoom(fap, roomId, String.valueOf(submitted.get("version")));
        String guestRoomRef = String.valueOf(approved.get("guestRoomRef"));

        // 5. Invite an IT & Security guest (PIT) and sign in via personal invite link
        Map<String, Object> invited = sellerRoom.invite(sel, guestRoomRef, "w2-inv-0001",
                Map.of("email", "claire.hughes@solstice.example", "name", "Claire Hughes", "role", "PIT"));
        Map<String, Object> inviteObj = (Map<String, Object>) invited.get("invite");
        String link = String.valueOf(inviteObj.get("link"));
        String tokenParam = link.substring(link.indexOf("token=") + "token=".length());
        Map<String, Object> signedIn = roomService.acceptInvite(Map.of("token", tokenParam));
        String guestAuth = "Bearer " + signedIn.get("token");

        // Verify guest session carries custom brand colours & monogram
        Map<String, Object> sess = (Map<String, Object>) signedIn.get("session");
        Map<String, Object> sessRoom = (Map<String, Object>) sess.get("room");
        Map<String, Object> sessBrand = (Map<String, Object>) sessRoom.get("brand");
        assertEquals("#243B4A", sessBrand.get("primaryColor"));
        assertEquals("#2E7D6F", sessBrand.get("accentColor"));
        assertEquals("SPB", sessBrand.get("monogram"));

        // 6. Guest (PIT) opens Room Home -> receives custom brand + visible sections matching PIT
        Map<String, Object> home = roomService.room(guestAuth, guestRoomRef);
        Map<String, Object> homeBrand = (Map<String, Object>) home.get("brand");
        assertEquals("#243B4A", homeBrand.get("primaryColor"));
        assertEquals("SPB", homeBrand.get("monogram"));
        Object rawPublishedSections = home.get("sections");
        assertNotNull(rawPublishedSections);
        String sectionsJson = rawPublishedSections.toString();
        assertTrue(sectionsJson.contains("Executive mandate brief"));
        assertTrue(sectionsJson.contains("Security & UK hosting"));
        assertFalse(sectionsJson.contains("Internal draft notes"));

        // 6b. Invite a Business Evaluator (PBE) -> must see ALL section, must NOT see PIT,PPR-only Security section
        Map<String, Object> pbeInvited = sellerRoom.invite(sel, guestRoomRef, "w2-inv-0002",
                Map.of("email", "oliver.grant@solstice.example", "name", "Oliver Grant", "role", "PBE"));
        String pbeLink = String.valueOf(((Map<String, Object>) pbeInvited.get("invite")).get("link"));
        String pbeToken = pbeLink.substring(pbeLink.indexOf("token=") + "token=".length());
        String pbeAuth = "Bearer " + roomService.acceptInvite(Map.of("token", pbeToken)).get("token");
        String pbeSectionsJson = roomService.room(pbeAuth, guestRoomRef).get("sections").toString();
        assertTrue(pbeSectionsJson.contains("Executive mandate brief"));
        assertFalse(pbeSectionsJson.contains("Security & UK hosting"));

        // 7. Guest opens Documents -> sees only Solstice's uploaded doc, blocked before NDA, succeeds after NDA
        Map<String, Object> docRoom = workspaceService.getDocuments(guestRoomRef, guestAuth);
        List<Map<String, Object>> guestDocs = (List<Map<String, Object>>) docRoom.get("items");
        assertEquals(1, guestDocs.size());
        assertEquals("Solstice_Security_Pack.txt", guestDocs.get(0).get("fileName"));

        RoomRefusal ndaBlocked = assertThrows(RoomRefusal.class,
                () -> workspaceService.downloadDocument(guestRoomRef, docId, guestAuth));
        assertEquals("ROOM-NDA-REQUIRED", ndaBlocked.code());

        Map<String, Object> nda = (Map<String, Object>) docRoom.get("nda");
        workspaceService.acceptNda(guestRoomRef, guestAuth, String.valueOf(nda.get("version")),
                Map.of("signerName", "Claire Hughes"));

        Map<String, Object> downloaded = workspaceService.downloadDocument(guestRoomRef, docId, guestAuth);
        assertEquals(payloadB64, downloaded.get("contentBase64"));
        assertEquals("Solstice_Security_Pack.txt", downloaded.get("fileName"));

        // 8. Verify live engagement telemetry captured page views AND download (zero seeded sample events)
        List<Map<String, Object>> liveEvents = pursuitDao.roomEvents(roomId);
        assertTrue(liveEvents.stream().anyMatch(e -> "section_visit".equals(e.get("kind")) && "Executive overview".equals(e.get("label"))));
        assertTrue(liveEvents.stream().anyMatch(e -> "section_visit".equals(e.get("kind")) && "Documents".equals(e.get("label"))));
        assertTrue(liveEvents.stream().anyMatch(e -> "download".equals(e.get("kind")) && String.valueOf(e.get("label")).contains("ISO 27001 Security Architecture")));
    }

    @Test
    void visibleSectionWithForeignClientNameBlocksCopyGuard() {
        Caller sel = as("sam.okafor");
        Map<String, Object> created = pursuit.createRoom(sel, "w2-key-0002", Map.of(
                "accountName", "Veridian Bank",
                "websiteUrl", "https://veridian.example",
                "templateId", "tpl-uk-private-wealth",
                "engagementType", "new-logo",
                "expiryDays", 30,
                "primaryColor", "#1D4A33",
                "accentColor", "#BF9659"));
        String roomId = String.valueOf(created.get("id"));
        Map<String, Object> updated = pursuit.updateRoom(sel, roomId, String.valueOf(created.get("version")), Map.of(
                "sections", List.of(Map.of(
                        "id", "SEC-1", "kind", "overview", "title", "Overview",
                        "heading", "Copied from Ashcombe & Hale Private Bank",
                        "body", "Leaked copy", "audience", "ALL", "visible", true))));
        ApiException ex = assertThrows(ApiException.class,
                () -> pursuit.resolveGuard(sel, roomId, "G-COPY", String.valueOf(updated.get("version"))));
        assertEquals(ErrorCode.GUARD_OPEN, ex.code());
    }

    @Test
    @SuppressWarnings("unchecked")
    void disablingRoomLevelNdaAllowsDownloadingDocumentsWithoutNdaSignature() {
        Caller sel = as("sam.okafor");
        Caller fap = as("jordan.lee");
        Map<String, Object> created = pursuit.createRoom(sel, "w2-key-0003", Map.of(
                "accountName", "Aurelia Private Wealth",
                "websiteUrl", "https://aurelia.example",
                "templateId", "tpl-uk-private-wealth",
                "engagementType", "new-logo",
                "expiryDays", 30,
                "primaryColor", "#1B365D",
                "accentColor", "#C49A6C"));
        String roomId = String.valueOf(created.get("id"));
        Map<String, Object> updated = pursuit.updateRoom(sel, roomId, String.valueOf(created.get("version")), Map.of(
                "ndaRequired", false,
                "ndaSummary", "Existing MSA already covers confidentiality."));
        String b64 = Base64.getEncoder().encodeToString("Aurelia Architecture".getBytes(StandardCharsets.UTF_8));
        Map<String, Object> withDoc = pursuit.addDocument(sel, roomId, String.valueOf(updated.get("version")), Map.of(
                "title", "Architecture Brief",
                "category", "security",
                "fileName", "Aurelia_Arch.txt",
                "mimeType", "text/plain",
                "requiresNda", true,
                "contentBase64", b64));
        String docId = String.valueOf(((List<Map<String, Object>>) withDoc.get("documents")).get(0).get("id"));
        Map<String, Object> resolved = pursuit.resolveGuard(sel, roomId, "G-COPY", String.valueOf(withDoc.get("version")));
        Map<String, Object> submitted = pursuit.submitRoom(sel, roomId, String.valueOf(resolved.get("version")));
        Map<String, Object> approved = pursuit.approveRoom(fap, roomId, String.valueOf(submitted.get("version")));
        String guestRoomRef = String.valueOf(approved.get("guestRoomRef"));

        Map<String, Object> invited = sellerRoom.invite(sel, guestRoomRef, "w2-inv-0003",
                Map.of("email", "nina.patel@aurelia.example", "name", "Nina Patel", "role", "PIT"));
        String link = String.valueOf(((Map<String, Object>) invited.get("invite")).get("link"));
        String tokenParam = link.substring(link.indexOf("token=") + "token=".length());
        String guestAuth = "Bearer " + roomService.acceptInvite(Map.of("token", tokenParam)).get("token");

        Map<String, Object> docRoom = workspaceService.getDocuments(guestRoomRef, guestAuth);
        Map<String, Object> nda = (Map<String, Object>) docRoom.get("nda");
        assertEquals(Boolean.FALSE, nda.get("required"));
        assertEquals(Boolean.TRUE, nda.get("accepted"));
        assertEquals("Existing MSA already covers confidentiality.", nda.get("summary"));

        Map<String, Object> downloaded = workspaceService.downloadDocument(guestRoomRef, docId, guestAuth);
        assertEquals(b64, downloaded.get("contentBase64"));
    }
}
