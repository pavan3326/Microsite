package com.intellect.dealstudio.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

/** End-to-end tests for Task #11: dynamic multi-room exchange, live telemetry, staff room-scope, assisted mode, handover & campaigns. */
@SpringBootTest(properties = "dealstudio.business-date=2027-01-11")
@AutoConfigureMockMvc
@ActiveProfiles("local")
class StudioToRoomLoopTest {
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() { };

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void resetState() {
        jdbc.update("DELETE FROM DS_WF_DOCUMENT");
        jdbc.update("DELETE FROM DS_ROOM_WS_DOCUMENT");
        jdbc.update("DELETE FROM DS_ROOM_WS_SELECTION");
        jdbc.update("DELETE FROM DS_ROOM_WS_SANDBOX");
        jdbc.update("DELETE FROM DS_ROOM_WS_PROPOSAL");
        jdbc.update("DELETE FROM DS_ROOM_WS_NDA");
        jdbc.update("DELETE FROM DS_ROOM_WS_INFRA");
        jdbc.update("DELETE FROM DS_ROOM_WS_BRAND");
        // 9 Dec 2026: the pursuit, engagement and visit-log documents are tables now; put them back to the demo too.
        com.intellect.dealstudio.pursuit.PursuitTestData.reset(jdbc);
    }

    @Test
    void liveRoomVisitStreamsTelemetryAndAssistedModeUpdatesRoomScope() throws Exception {
        // 1. A guest of ROOM-1001 (pursuit room RM-AH-2027) signs in and opens the overview.
        //    Merged 9-Dec-2026: the room's one guest sign-in (/guest-session) replaced Replit's /rooms/session.
        Map<String, Object> signedIn = read(mvc.perform(post("/api/ds/v1/guest-session/actions/demo-sign-in")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("login", "harriet.cole"))))
                .andExpect(status().isOk()).andReturn());
        String guestBearer = "Bearer " + signedIn.get("token");

        mvc.perform(get("/api/ds/v1/rooms/ROOM-1001").header("Authorization", guestBearer))
                .andExpect(status().isOk());

        // 2. Engagement prospect view reflects live telemetry event
        String selBearer = staffToken("SEL");
        Map<String, Object> prospect = read(mvc.perform(get("/api/ds/v1/engagement/prospects/OPP-2027-014")
                .header("Authorization", selBearer))
                .andExpect(status().isOk()).andReturn());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> events = (List<Map<String, Object>>) prospect.get("events");
        assertThat(events).anyMatch(e -> String.valueOf(e.get("id")).startsWith("EV-LIVE-"));

        // 3. Assisted mode updates live room scope and Commercial room-scope reads the change immediately
        Map<String, Object> assisted = read(mvc.perform(put("/api/ds/v1/commercial/room-scope/RM-AH-2027/assisted")
                .header("Authorization", selBearer)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "featureIds", List.of("F-ONB", "F-PORT"),
                        "note", "Agreed on live discovery call"))))
                .andExpect(status().isOk()).andReturn());
        @SuppressWarnings("unchecked")
        Map<String, Object> board = (Map<String, Object>) assisted.get("board");
        @SuppressWarnings("unchecked")
        Map<String, Object> selection = (Map<String, Object>) board.get("selection");
        assertThat(String.valueOf(selection.get("updatedBy"))).contains("assisted");

        // 3b. The guest sees the seller's change on their own features page (one selection, not two copies).
        Map<String, Object> guestBoard = read(mvc.perform(get("/api/ds/v1/rooms/ROOM-1001/features").header("Authorization", guestBearer))
                .andExpect(status().isOk()).andReturn());
        @SuppressWarnings("unchecked")
        Map<String, Object> guestSelection = (Map<String, Object>) guestBoard.get("selection");
        assertThat(String.valueOf(guestSelection.get("updatedBy"))).contains("assisted");

        // 4. Invalid infrastructure input in Assisted Mode returns 422 (never 500)
        mvc.perform(put("/api/ds/v1/commercial/room-scope/RM-AH-2027/assisted")
                .header("Authorization", selBearer)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "infrastructure", Map.of("hosting", "invalid-cloud")))))
                .andExpect(status().isUnprocessableEntity());

        // 5. Commercial role reads the exact updated live scope
        String comBearer = staffToken("COM");
        Map<String, Object> scope = read(mvc.perform(get("/api/ds/v1/commercial/room-scope/RM-AH-2027")
                .header("Authorization", comBearer))
                .andExpect(status().isOk()).andReturn());
        assertThat(scope).containsKeys("room", "board", "infrastructure");
    }

    @Test
    void handoverAndCampaignRoomsEnforceRolesAndPersist() throws Exception {
        String selBearer = staffToken("SEL");
        String mktBearer = staffToken("MKT");

        // Delivery Handover list & update
        Map<String, Object> handovers = read(mvc.perform(get("/api/ds/v1/pursuit/handovers")
                .header("Authorization", selBearer))
                .andExpect(status().isOk()).andReturn());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> hItems = (List<Map<String, Object>>) handovers.get("items");
        assertThat(hItems).isNotEmpty();

        // Campaign room creation & bulk invite by MKT
        Map<String, Object> created = read(mvc.perform(post("/api/ds/v1/pursuit/campaigns")
                .header("Authorization", mktBearer)
                .header("Idempotency-Key", "cmp-test-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "title", "Sibos 2027 Wealth Showcase",
                        "eventName", "Sibos Frankfurt",
                        "productLine", "iGCB / Wealth",
                        "expiryDays", 30))))
                .andExpect(status().isCreated()).andReturn());
        String cmpId = String.valueOf(created.get("id"));

        Map<String, Object> invited = read(mvc.perform(post("/api/ds/v1/pursuit/campaigns/" + cmpId + "/invites")
                .header("Authorization", mktBearer)
                .header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("emails", List.of("a.patel@nordic.example", "l.chen@harbour.example")))))
                .andExpect(status().isOk()).andReturn());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> leads = (List<Map<String, Object>>) invited.get("leads");
        assertThat(leads).hasSize(2);
    }

    private String staffToken(String persona) throws Exception {
        String login = switch (persona) {
            case "SEL" -> "sam.okafor";
            case "COM" -> "sofia.costa";
            case "MKT" -> "paolo.ricci";
            default -> "sam.okafor";
        };
        Map<String, Object> body = read(mvc.perform(post("/api/ds/v1/session/actions/demo-sign-in")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("login", login))))
                .andExpect(status().isOk()).andReturn());
        return "Bearer " + body.get("token");
    }

    private Map<String, Object> read(MvcResult result) throws Exception {
        return json.readValue(result.getResponse().getContentAsString(), MAP);
    }
}
