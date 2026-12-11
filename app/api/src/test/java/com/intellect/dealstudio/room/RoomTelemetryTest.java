package com.intellect.dealstudio.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;

import com.intellect.dealstudio.engagement.EngagementDao;
import com.intellect.dealstudio.engagement.EngagementService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.pursuit.PursuitDao;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

@SpringBootTest(properties = "dealstudio.business-date=2027-01-11")
@ActiveProfiles("local")
class RoomTelemetryTest {
    private static final String TEST_ROOM_REF = "RM-RET-2027";
    private static final String TEST_EMAIL = "claire.hughes@returnbank.example";

    @Autowired RoomDao roomDao;
    @Autowired PursuitDao pursuitDao;
    @Autowired EngagementDao engagementDao;
    @Autowired WorkflowStore workflowStore;
    @Autowired PlatformTransactionManager txManager;
    @Autowired JdbcTemplate jdbc;

    @AfterEach
    void cleanup() {
        jdbc.update("DELETE FROM DS_PUR_ROOM_EVENT WHERE PURSUIT_ROOM_ID = ?", TEST_ROOM_REF);
        jdbc.update("DELETE FROM DS_IAM_GUEST WHERE ROOM_ID IN (SELECT ROOM_ID FROM DS_ROOM_ROOM WHERE ROOM_REF = ?)",
                TEST_ROOM_REF);
        jdbc.update("DELETE FROM DS_ROOM_ROOM WHERE ROOM_REF = ?", TEST_ROOM_REF);
        jdbc.update("DELETE FROM DS_PUR_ROOM_GUEST WHERE ROOM_ID = ?", TEST_ROOM_REF);
        jdbc.update("DELETE FROM DS_PUR_ROOM_SECTION WHERE ROOM_ID = ?", TEST_ROOM_REF);
        jdbc.update("DELETE FROM DS_PUR_ROOM_VERSION WHERE ROOM_ID = ?", TEST_ROOM_REF);
        jdbc.update("DELETE FROM DS_PUR_ROOM_GUARD WHERE ROOM_ID = ?", TEST_ROOM_REF);
        jdbc.update("DELETE FROM DS_PUR_ROOM WHERE ROOM_ID = ?", TEST_ROOM_REF);
    }

    @Test
    @SuppressWarnings("unchecked")
    void returningGuestViewsAndDownloadsAdvanceLastVisitAtInBuyingCommitteeWithoutFreshSignIn() {
        Instant day1SignIn = Instant.parse("2027-01-11T09:00:00Z");
        Instant day2SectionView = Instant.parse("2027-01-12T14:30:00Z");
        Instant day3Download = Instant.parse("2027-01-15T16:45:00Z");
        AtomicReference<Instant> now = new AtomicReference<>(day1SignIn);
        Clock advancingClock = new Clock() {
            @Override public ZoneId getZone() { return ZoneOffset.UTC; }
            @Override public Clock withZone(ZoneId zone) { return this; }
            @Override public Instant instant() { return now.get(); }
        };

        // Newly published microsite: pursuit room has NO DS_PUR_ROOM_GUEST rows; guest exists only in DS_IAM_GUEST.
        Map<String, Object> pursuitRoom = new LinkedHashMap<>();
        pursuitRoom.put("id", TEST_ROOM_REF);
        pursuitRoom.put("accountName", "Return Bank");
        pursuitRoom.put("websiteUrl", "https://returnbank.example");
        pursuitRoom.put("productLine", "Intellect Wealth");
        pursuitRoom.put("engagementType", "new-logo");
        pursuitRoom.put("templateId", "TPL-WEALTH");
        pursuitRoom.put("templateName", "Wealth Microsite");
        pursuitRoom.put("status", "published");
        pursuitRoom.put("primaryColor", "#0A2540");
        pursuitRoom.put("accentColor", "#007CF8");
        pursuitRoom.put("monogram", "RB");
        pursuitRoom.put("expiryDays", 30);
        pursuitRoom.put("expiresAt", "2027-02-10T23:59:59Z");
        pursuitRoom.put("ownerName", "Sam Okafor");
        pursuitRoom.put("version", 1);
        pursuitRoom.put("updatedAt", day1SignIn.toString());
        pursuitRoom.put("guests", List.of());
        pursuitDao.insertRoom(pursuitRoom, "sam.okafor");

        long ownerId = roomDao.resolveOwnerId("Sam Okafor", 1L);
        RoomDao.RoomRow quickRoom = roomDao.createQuickRoom(
                TEST_ROOM_REF, "Return Bank Room", "Return Bank", ownerId, "IGCB", "WEALTH", "EMEA", "sam.okafor");
        long guestId = roomDao.insertSeat(
                quickRoom.roomId(), TEST_EMAIL, "Claire Hughes", "PBE",
                LocalDate.of(2027, 2, 10), "Sam Okafor", "sam.okafor", day1SignIn, "key-ret-1", "IGCB", TEST_ROOM_REF);

        // Initial sign-in sets LAST_SEEN_AT to Day 1 and marks seat ACTIVE.
        roomDao.seen(guestId, true, day1SignIn);
        long versionAfterSignIn = roomDao.seat(guestId).orElseThrow().version();

        RoomTelemetry telemetry = new RoomTelemetry(workflowStore, pursuitDao, roomDao, advancingClock, txManager);
        Caller caller = new Caller(1, "sam.okafor", "Sam Okafor", "Sales", List.of());
        WorkflowGate gate = mock(WorkflowGate.class);
        when(gate.require(eq(caller), anyString())).thenReturn(Set.of("SEL"));
        EngagementService engagement = new EngagementService(
                pursuitDao, engagementDao, workflowStore, gate, advancingClock, null, roomDao, telemetry);

        Map<String, Object> day1Prospect = engagement.prospect(caller, TEST_ROOM_REF);
        List<Map<String, Object>> day1Committee = (List<Map<String, Object>>) day1Prospect.get("buyingCommittee");
        assertThat(day1Committee).hasSize(1);
        assertThat(day1Committee.getFirst().get("lastVisitAt")).isEqualTo(day1SignIn.toString());

        // Day 2: returning guest with active session views a section (no fresh sign-in).
        now.set(day2SectionView);
        telemetry.record(TEST_ROOM_REF, "Claire Hughes", TEST_EMAIL, "section_visit", "Executive overview");

        RoomDao.Seat seatAfterView = roomDao.seat(guestId).orElseThrow();
        assertThat(seatAfterView.lastSeenAt()).isEqualTo(day2SectionView);
        assertThat(seatAfterView.version()).isEqualTo(versionAfterSignIn);

        Map<String, Object> day2Prospect = engagement.prospect(caller, TEST_ROOM_REF);
        List<Map<String, Object>> day2Committee = (List<Map<String, Object>>) day2Prospect.get("buyingCommittee");
        assertThat(day2Committee.getFirst().get("lastVisitAt")).isEqualTo(day2SectionView.toString());

        // Day 3: returning guest downloads a document (email matched case-insensitively).
        now.set(day3Download);
        telemetry.record(TEST_ROOM_REF, "Claire Hughes", TEST_EMAIL.toUpperCase(), "download", "Downloaded Security Pack");

        RoomDao.Seat seatAfterDownload = roomDao.seat(guestId).orElseThrow();
        assertThat(seatAfterDownload.lastSeenAt()).isEqualTo(day3Download);
        assertThat(seatAfterDownload.version()).isEqualTo(versionAfterSignIn);

        Map<String, Object> day3Prospect = engagement.prospect(caller, TEST_ROOM_REF);
        List<Map<String, Object>> day3Committee = (List<Map<String, Object>>) day3Prospect.get("buyingCommittee");
        assertThat(day3Committee.getFirst().get("lastVisitAt")).isEqualTo(day3Download.toString());
    }

    @Test
    void touchSeatSkipsRemovedSeatsAndMapsDemoPursuitRoomToDatabaseRoom() {
        Instant initial = Instant.parse("2027-01-11T09:00:00Z");
        Instant later = Instant.parse("2027-01-14T11:20:00Z");

        long ownerId = roomDao.resolveOwnerId("Sam Okafor", 1L);
        RoomDao.RoomRow quickRoom = roomDao.createQuickRoom(
                TEST_ROOM_REF, "Return Bank Room", "Return Bank", ownerId, "IGCB", "WEALTH", "EMEA", "sam.okafor");
        long removedGuestId = roomDao.insertSeat(
                quickRoom.roomId(), "removed@returnbank.example", "Removed Guest", "PPR",
                LocalDate.of(2027, 2, 10), "Sam Okafor", "sam.okafor", initial, "key-rem-1", "IGCB", TEST_ROOM_REF);
        roomDao.updateSeat(removedGuestId, 1L, "REMOVED", LocalDate.of(2027, 2, 10), "sam.okafor", initial);

        assertThat(roomDao.touchSeat(TEST_ROOM_REF, "removed@returnbank.example", later)).isZero();
        assertThat(roomDao.seat(removedGuestId).orElseThrow().lastSeenAt()).isNull();
        assertThat(roomDao.touchSeat("", "removed@returnbank.example", later)).isZero();
        assertThat(roomDao.touchSeat(TEST_ROOM_REF, "   ", later)).isZero();

        // Demo pursuit room id ("RM-AH-2027") maps to database room ref ("ROOM-1001") when recording telemetry.
        RoomDao.Seat harrietBefore = roomDao.seatsByRoomRef("ROOM-1001").stream()
                .filter(s -> "harriet.cole@ashcombehale.example".equalsIgnoreCase(s.email()))
                .findFirst().orElseThrow();
        try {
            RoomTelemetry telemetry = new RoomTelemetry(
                    workflowStore, pursuitDao, roomDao, Clock.fixed(later, ZoneOffset.UTC), txManager);
            telemetry.record("RM-AH-2027", "Harriet Cole", "harriet.cole@ashcombehale.example",
                    "section_visit", "Security & hosting");

            RoomDao.Seat harrietAfter = roomDao.seat(harrietBefore.guestId()).orElseThrow();
            assertThat(harrietAfter.lastSeenAt()).isEqualTo(later);
        } finally {
            jdbc.update("UPDATE DS_IAM_GUEST SET LAST_SEEN_AT = ? WHERE GUEST_ID = ?",
                    RoomDao.utc(harrietBefore.lastSeenAt()), harrietBefore.guestId());
            jdbc.update("DELETE FROM DS_PUR_ROOM_EVENT WHERE PURSUIT_ROOM_ID = 'RM-AH-2027' AND LABEL = 'Security & hosting' AND PERSON_NAME = 'Harriet Cole'");
        }
    }
}
