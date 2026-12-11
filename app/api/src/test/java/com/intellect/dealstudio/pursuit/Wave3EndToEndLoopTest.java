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

import com.intellect.dealstudio.commercial.CommercialService;
import com.intellect.dealstudio.engagement.EngagementService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;
import com.intellect.dealstudio.library.AnswerService;
import com.intellect.dealstudio.room.RoomSellerService;
import com.intellect.dealstudio.room.RoomService;
import com.intellect.dealstudio.room.RoomWorkspaceService;

/**
 * Wave 3 end-to-end verification:
 * 1. Full Pursuit -> Microsite Authoring -> Four-Eyes/Final Approval -> Guest Invite -> Guest Room Visit & Download
 *    -> Live Telemetry -> Commercial Proposal & Discount Approval -> Leadership Pipeline Reconciliation loop.
 * 2. RFP approved library search & reuse directly against a live bid line.
 */
@SpringBootTest
@ActiveProfiles("local")
@Transactional
class Wave3EndToEndLoopTest {

    @Autowired PursuitService pursuit;
    @Autowired PursuitDao pursuitDao;
    @Autowired RoomSellerService sellerRoom;
    @Autowired RoomService roomService;
    @Autowired RoomWorkspaceService workspaceService;
    @Autowired CommercialService commercial;
    @Autowired EngagementService engagement;
    @Autowired AnswerService answers;
    @Autowired CallerService callers;

    private Caller as(String login) {
        return callers.load(login);
    }

    @Test
    @SuppressWarnings("unchecked")
    void fullPursuitApprovalInviteGuestRoomCommercialAndLeadershipReconciliationLoop() {
        Caller sel = as("sam.okafor");
        Caller fap = as("jordan.lee");
        Caller com = as("sofia.costa");
        Caller buh = as("elena.duarte");

        // 1. Capture baseline leadership pipeline counts before the new pursuit
        Map<String, Object> beforePipeline = engagement.pipeline(buh);
        int beforeActiveRooms = ((Number) beforePipeline.get("activeRooms")).intValue();
        int beforeInReview = ((Number) beforePipeline.get("roomsInReview")).intValue();

        // 2. Sales lead creates a new opportunity and Deal Room microsite
        Map<String, Object> createdRoom = pursuit.createRoom(sel, "w3-room-0001", Map.of(
                "accountName", "Meridian Sovereign Wealth",
                "websiteUrl", "https://meridiansovereign.example",
                "templateId", "tpl-uk-private-wealth",
                "engagementType", "new-logo",
                "expiryDays", 30,
                "primaryColor", "#14304B",
                "accentColor", "#B88A44"));
        String roomId = String.valueOf(createdRoom.get("id"));

        // Upload an NDA-gated proposal pack
        String docB64 = Base64.getEncoder().encodeToString("Meridian Sovereign Security & Hosting Brief".getBytes(StandardCharsets.UTF_8));
        Map<String, Object> withDoc = pursuit.addDocument(sel, roomId, String.valueOf(createdRoom.get("version")), Map.of(
                "title", "UK Hosting & Security Pack",
                "category", "security",
                "summary", "Confidential hosting and resilience specification.",
                "fileName", "Meridian_Hosting_Pack.txt",
                "mimeType", "text/plain",
                "requiresNda", true,
                "contentBase64", docB64));

        // Resolve guard and submit for approval
        Map<String, Object> resolved = pursuit.resolveGuard(sel, roomId, "G-COPY", String.valueOf(withDoc.get("version")));
        Map<String, Object> submitted = pursuit.submitRoom(sel, roomId, String.valueOf(resolved.get("version")));
        assertEquals("in_review", submitted.get("status"));

        // Leadership immediately sees roomsInReview increment while room awaits approval
        Map<String, Object> duringReview = engagement.pipeline(buh);
        assertEquals(beforeInReview + 1, ((Number) duringReview.get("roomsInReview")).intValue());

        // 3. Final Approver approves and publishes the microsite -> isolated guest room ref created
        Map<String, Object> approved = pursuit.approveRoom(fap, roomId, String.valueOf(submitted.get("version")));
        assertEquals("published", approved.get("status"));
        String guestRoomRef = String.valueOf(approved.get("guestRoomRef"));
        assertNotNull(guestRoomRef);

        // 4. Sales lead invites a prospect guest -> guest accepts invite -> visits room -> signs NDA -> downloads doc
        Map<String, Object> invited = sellerRoom.invite(sel, guestRoomRef, "w3-inv-0001",
                Map.of("email", "helena.ward@meridiansovereign.example", "name", "Helena Ward", "role", "PIT"));
        String link = String.valueOf(((Map<String, Object>) invited.get("invite")).get("link"));
        String tokenParam = link.substring(link.indexOf("token=") + "token=".length());
        Map<String, Object> signedIn = roomService.acceptInvite(Map.of("token", tokenParam));
        String guestAuth = "Bearer " + signedIn.get("token");

        Map<String, Object> guestHome = roomService.room(guestAuth, guestRoomRef);
        assertNotNull(guestHome.get("brand"));

        Map<String, Object> docRoom = workspaceService.getDocuments(guestRoomRef, guestAuth);
        Map<String, Object> nda = (Map<String, Object>) docRoom.get("nda");
        workspaceService.acceptNda(guestRoomRef, guestAuth, String.valueOf(nda.get("version")),
                Map.of("signerName", "Helena Ward"));
        List<Map<String, Object>> guestDocs = (List<Map<String, Object>>) docRoom.get("items");
        assertEquals(1, guestDocs.size());
        Map<String, Object> downloaded = workspaceService.downloadDocument(
                guestRoomRef, String.valueOf(guestDocs.get(0).get("id")), guestAuth);
        assertEquals(docB64, downloaded.get("contentBase64"));

        // Verify live telemetry captured the guest's visit and download
        List<Map<String, Object>> liveEvents = pursuitDao.roomEvents(roomId);
        assertTrue(liveEvents.stream().anyMatch(e -> "section_visit".equals(e.get("kind"))));
        assertTrue(liveEvents.stream().anyMatch(e -> "download".equals(e.get("kind"))));

        // Verify Prospect Intelligence includes the invited Deal Room guest in Buying Committee
        Map<String, Object> intelligence = engagement.prospect(sel, roomId);
        List<Map<String, Object>> buyingCommittee = (List<Map<String, Object>>) intelligence.get("buyingCommittee");
        assertNotNull(buyingCommittee);
        Map<String, Object> helena = buyingCommittee.stream()
                .filter(m -> "Helena Ward".equals(m.get("name")))
                .findFirst()
                .orElseThrow(() -> new AssertionError("Expected Helena Ward in buyingCommittee, got " + buyingCommittee));
        assertEquals("IT and security", helena.get("role"));
        assertEquals("active", helena.get("status"));
        assertNotNull(helena.get("lastVisitAt"));

        // 5. Commercial reconciles live rooms, builds a proposal on RM-AH-2027, requests a 10% discount, BUH approves
        Map<String, Object> commercialRooms = commercial.listRooms(com);
        List<Map<String, Object>> roomList = (List<Map<String, Object>>) commercialRooms.get("items");
        assertTrue(roomList.stream().anyMatch(r -> "RM-AH-2027".equals(r.get("roomId"))));

        Map<String, Object> createdProp = commercial.create(com, "w3-prop-0001", Map.of(
                "roomId", "RM-AH-2027",
                "roomName", "Ashcombe & Hale Private Bank",
                "currency", "GBP",
                "features", List.of(
                        Map.of("id", "F-CORE", "name", "Core Wealth Platform", "kind", "platform", "weeks", 8, "price", 0),
                        Map.of("id", "O-SUIT", "name", "Suitability Engine", "kind", "optional", "weeks", 4, "price", 18000)),
                "infrastructure", Map.of(
                        "monthlyHosting", 5000,
                        "annualPlatform", 180000,
                        "implementationOnce", 60000,
                        "region", "UK South")));
        String propId = String.valueOf(createdProp.get("id"));
        Map<String, Object> discReq = commercial.requestDiscount(com, propId, "\"1\"", "w3-disc-0001",
                Map.of("discountPct", 10, "reason", "Strategic multi-year UK wealth anchor commitment"));
        List<Map<String, Object>> discounts = (List<Map<String, Object>>) discReq.get("discounts");
        String requestId = String.valueOf(discounts.get(0).get("id"));

        // While discount is pending, leadership pipeline reflects proposalsAwaitingDiscount >= 1
        Map<String, Object> pendingPipeline = engagement.pipeline(buh);
        assertTrue(((Number) pendingPipeline.get("proposalsAwaitingDiscount")).intValue() >= 1);

        // BU Head approves the 10% discount
        Map<String, Object> approvedProp = commercial.decideDiscount(buh, propId, requestId, "approve",
                "\"" + discReq.get("version") + "\"", Map.of("note", "Approved within BU margin floor."));
        assertEquals(10d, ((Number) approvedProp.get("discountPct")).doubleValue());

        // 6. Leadership pipeline reconciles live published rooms, commercial value, and opportunity rows
        Map<String, Object> afterPipeline = engagement.pipeline(buh);
        assertEquals(beforeActiveRooms + 1, ((Number) afterPipeline.get("activeRooms")).intValue());
        assertTrue(((Number) afterPipeline.get("proposalCount")).intValue() >= 1);
        assertTrue(((Number) afterPipeline.get("commercialPipelineValue")).doubleValue() > 0);
        List<Map<String, Object>> reconciliation = (List<Map<String, Object>>) afterPipeline.get("reconciliation");
        assertNotNull(reconciliation);
        assertFalse(reconciliation.isEmpty());
        Map<String, Object> ashcombe = reconciliation.stream()
                .filter(r -> "RM-AH-2027".equals(r.get("roomId"))).findFirst().orElseThrow();
        assertEquals(propId, ashcombe.get("proposalId"));
        assertEquals(Boolean.FALSE, ashcombe.get("pendingDiscount"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void rfpLibrarySearchAndReuseWorksAgainstLiveBidLine() {
        Caller fnl = as("asha.rao");
        Map<String, Object> matches = answers.find(fnl, "onboarding", null, null, null, 5);
        List<Map<String, Object>> items = (List<Map<String, Object>>) matches.get("items");
        assertNotNull(items);
        assertFalse(items.isEmpty(), "Expected at least one approved library answer for RFP reuse");

        Map<String, Object> first = items.stream()
                .filter(m -> Boolean.TRUE.equals(((Map<String, Object>) m.get("usable")).get("ok")))
                .findFirst().orElseThrow();
        String ref = String.valueOf(first.get("ref"));

        Map<String, Object> used = answers.use(fnl, ref, Map.of("bidRef", "BID-2027-001", "lineRef", "A.19"));
        assertEquals(ref, used.get("ref"));
        assertNotNull(used.get("answerText"));
        assertTrue(((Number) used.get("useCount")).intValue() >= 1);
    }
}
