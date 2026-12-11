package com.intellect.dealstudio.pursuit;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;
import com.intellect.dealstudio.room.RoomDao;
import com.intellect.dealstudio.room.RoomSellerService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Wave 1 verification (UXR-001, UXR-004, UXR-023):
 * 1. Approving two different prospect rooms creates two isolated DS_ROOM_ROOM records with zero demo-client leakage.
 * 2. Real pre-publish checks block foreign client names and failing WCAG AA contrast.
 * 3. Brand extraction discloses whether a live public fetch occurred.
 */
@SpringBootTest
@ActiveProfiles("local")
@Transactional
class Wave1MicrositeIsolationTest {

    @Autowired PursuitService pursuit;
    @Autowired RoomDao roomDao;
    @Autowired RoomSellerService sellerRoom;
    @Autowired CallerService callers;

    private Caller as(String login) {
        return callers.load(login);
    }

    @Test
    void twoProspectsGetIsolatedNeutralGuestRoomsWithZeroDemoLeakage() {
        Caller sel = as("sam.okafor");
        Caller fap = as("jordan.lee");

        Map<String, Object> roomA = createResolveSubmitApprove(sel, fap, "key-alpha-0001", "Alpha Private Bank", "https://alpha.example", "#1B4332");
        Map<String, Object> roomB = createResolveSubmitApprove(sel, fap, "key-beta-0002", "Beta Wealth Group", "https://beta.example", "#1E3A5F");

        String refA = String.valueOf(roomA.get("guestRoomRef"));
        String refB = String.valueOf(roomB.get("guestRoomRef"));
        assertNotNull(refA);
        assertNotNull(refB);
        assertNotEquals(refA, refB);
        assertFalse(String.valueOf(roomA.get("shareUrl")).contains("demo.deal-studio.example"));
        assertFalse(String.valueOf(roomB.get("shareUrl")).contains("demo.deal-studio.example"));

        RoomDao.RoomRow rowA = roomDao.room(refA).orElseThrow();
        RoomDao.RoomRow rowB = roomDao.room(refB).orElseThrow();
        assertNull(rowA.bidId());
        assertNull(rowB.bidId());
        assertEquals("LIVE", rowA.status());
        assertEquals("LIVE", rowB.status());
        assertEquals("Alpha Private Bank", rowA.bank());
        assertEquals("Beta Wealth Group", rowB.bank());

        String snapA = roomDao.snapshot(rowA.roomId(), rowA.liveVersion()).orElseThrow().json();
        String snapB = roomDao.snapshot(rowB.roomId(), rowB.liveVersion()).orElseThrow().json();
        assertTrue(snapA.contains("Alpha Private Bank"));
        assertFalse(snapA.contains("Beta Wealth Group"));
        assertFalse(snapA.contains("Ashcombe"));
        assertFalse(snapA.contains("demo.deal-studio.example"));

        assertTrue(snapB.contains("Beta Wealth Group"));
        assertFalse(snapB.contains("Alpha Private Bank"));
        assertFalse(snapB.contains("Ashcombe"));

        // Invite a guest into room A via RoomSellerService (works for bid-less quick rooms) and verify isolation from room B
        Map<String, Object> invited = sellerRoom.invite(sel, refA, "inv-alpha-0001",
                Map.of("email", "guest@alpha.example", "name", "Alex Morgan", "role", "PBE"));
        assertFalse(invited.isEmpty());
        assertEquals(1, roomDao.seats(rowA.roomId()).size());
        assertEquals(0, roomDao.seats(rowB.roomId()).size());
    }

    @Test
    void foreignClientNameAndLowContrastAreBlockedByRealGuards() {
        Caller sel = as("sam.okafor");

        Map<String, Object> leaked = pursuit.createRoom(sel, "key-leak-0003", Map.of(
                "accountName", "Gamma Bank",
                "websiteUrl", "https://gamma.example",
                "templateId", "tpl-uk-private-wealth",
                "engagementType", "new-logo",
                "expiryDays", 30,
                "primaryColor", "#FFFF00",
                "accentColor", "#BF9659",
                "notes", "Prepared from Ashcombe & Hale Private Bank deck."));

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> guards = (List<Map<String, Object>>) leaked.get("guards");
        Map<String, Object> brandGuard = guards.stream().filter(g -> "G-BRAND".equals(g.get("id"))).findFirst().orElseThrow();
        Map<String, Object> copyGuard = guards.stream().filter(g -> "G-COPY".equals(g.get("id"))).findFirst().orElseThrow();
        assertEquals("attention", brandGuard.get("status"));
        assertEquals("attention", copyGuard.get("status"));
        assertTrue(String.valueOf(copyGuard.get("detail")).contains("Ashcombe"));

        String id = String.valueOf(leaked.get("id"));
        String ver = String.valueOf(leaked.get("version"));
        ApiException copyEx = assertThrows(ApiException.class, () -> pursuit.resolveGuard(sel, id, "G-COPY", ver));
        assertEquals(ErrorCode.GUARD_OPEN, copyEx.code());

        ApiException brandEx = assertThrows(ApiException.class, () -> pursuit.resolveGuard(sel, id, "G-BRAND", ver));
        assertEquals(ErrorCode.GUARD_OPEN, brandEx.code());
    }

    @Test
    void extractDisclosesLiveFetchStatus() {
        Caller sel = as("sam.okafor");
        Map<String, Object> extracted = pursuit.extract(sel, Map.of(
                "accountName", "Delta Bank",
                "websiteUrl", "https://delta.example"));
        assertEquals(Boolean.FALSE, extracted.get("liveFetchPerformed"));
        assertNotNull(extracted.get("fetchNotice"));
    }

    private Map<String, Object> createResolveSubmitApprove(Caller sel, Caller fap, String key,
                                                           String account, String website, String primaryHex) {
        Map<String, Object> created = pursuit.createRoom(sel, key, Map.of(
                "accountName", account,
                "websiteUrl", website,
                "templateId", "tpl-uk-private-wealth",
                "engagementType", "new-logo",
                "expiryDays", 30,
                "primaryColor", primaryHex,
                "accentColor", "#BF9659"));
        String id = String.valueOf(created.get("id"));
        Map<String, Object> resolved = pursuit.resolveGuard(sel, id, "G-COPY", String.valueOf(created.get("version")));
        Map<String, Object> submitted = pursuit.submitRoom(sel, id, String.valueOf(resolved.get("version")));
        return pursuit.approveRoom(fap, id, String.valueOf(submitted.get("version")));
    }
}
