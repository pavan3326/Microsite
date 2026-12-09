package com.intellect.dealstudio.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.util.List;
import java.util.Map;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.workflow.WorkflowStore;

@SpringBootTest(properties = "dealstudio.jobs.enabled=false")
@AutoConfigureMockMvc
@Transactional
@Import(RoomApiTest.FixedClock.class)
class RoomApiTest {
    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private WorkflowStore store;
    @Autowired private JdbcClient jdbc;

    @Test
    void exchangesDemoInviteForOpaquePersistedHashAndLoadsHome() throws Exception {
        String token = guestToken("hc-812");
        assertThat(token).hasSize(43).doesNotStartWith("demo.");
        String saved = jdbc.sql("SELECT BODY_JSON FROM DS_WF_DOCUMENT WHERE DOC_NAME='guest-sessions'")
                .query(String.class).single();
        assertThat(saved).contains(hash(token)).doesNotContain(token);

        JsonNode home = body(mvc.perform(get("/api/ds/v1/rooms/ROOM-1001")
                .header("Authorization", "Bearer " + token)).andReturn());
        assertThat(home.get("snapshot").get("publishedAt").asText()).isEqualTo("2027-01-08T16:30:00Z");
        assertThat(home.get("nextStep").get("id").asText()).isEqualTo("S4");
        assertThat(home.get("team").size()).isEqualTo(4);
    }

    @Test
    void personaAccessIsDerivedFromInvitationAndPITOnlySeesTechnicalRequirements() throws Exception {
        String pit = guestToken("ps-409");
        JsonNode requirements = body(mvc.perform(get("/api/ds/v1/rooms/ROOM-1001/requirements")
                .header("Authorization", "Bearer " + pit)).andReturn());
        assertThat(requirements.get("areas").get(0).asText()).isEqualTo("technical");
        assertThat(requirements.get("items").size()).isEqualTo(2);
        for (JsonNode item : requirements.get("items")) assertThat(item.get("area").asText()).isEqualTo("technical");
        assertThat(mvc.perform(get("/api/ds/v1/rooms/ROOM-1001/features")
                .header("Authorization", "Bearer " + pit)).andReturn().getResponse().getStatus()).isEqualTo(403);

        String ppr = guestToken("md-901");
        MvcResult denied = mvc.perform(get("/api/ds/v1/rooms/ROOM-1001/requirements")
                .header("Authorization", "Bearer " + ppr)).andReturn();
        assertThat(denied.getResponse().getStatus()).isEqualTo(403);
        assertThat(json.readTree(denied.getResponse().getContentAsString()).at("/errors/0/code").asText())
                .isEqualTo("ACCESS-SCREEN");
    }

    @Test
    void readOnlyPersonaCannotWriteAndFeatureSelectionPersistsWithVersion() throws Exception {
        String sponsor = guestToken("jr-205");
        MvcResult refused = mvc.perform(put("/api/ds/v1/rooms/ROOM-1001/features/selection")
                .header("Authorization", "Bearer " + sponsor).header("If-Match", "\"2\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"featureIds\":[\"O-SUIT\"]}")).andReturn();
        assertThat(refused.getResponse().getStatus()).isEqualTo(403);

        String pbe = guestToken("hc-812");
        JsonNode updated = body(mvc.perform(put("/api/ds/v1/rooms/ROOM-1001/features/selection")
                .header("Authorization", "Bearer " + pbe).header("If-Match", "\"2\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"featureIds\":[\"O-SUIT\",\"O-APP\",\"O-ESG\"]}")).andReturn());
        assertThat(updated.get("selection").get("version").asInt()).isEqualTo(3);
        assertThat(updated.get("selection").get("featureIds").size()).isEqualTo(3);
        assertThat(updated.get("scope").get("picked").asInt()).isEqualTo(3);
    }

    @Test
    void revokingThePersistedGuestInvalidatesAnAlreadyIssuedSession() throws Exception {
        String token = guestToken("hc-812");
        Map<String, Object> pursuit = store.read("pursuit", () -> store.fixture("pursuit"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rooms = (List<Map<String, Object>>) pursuit.get("rooms");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> guests = (List<Map<String, Object>>) rooms.get(0).get("guests");
        guests.get(0).put("status", "expired");
        store.save("pursuit", pursuit);

        MvcResult result = mvc.perform(get("/api/ds/v1/rooms/ROOM-1001")
                .header("Authorization", "Bearer " + token)).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(401);
        assertThat(json.readTree(result.getResponse().getContentAsString()).at("/errors/0/code").asText())
                .isEqualTo("AUTH-REQUIRED");
    }

    @Test
    void unknownRoomDoesNotDiscloseRoomExistenceAndMissingSessionIsUnauthorized() throws Exception {
        assertThat(mvc.perform(get("/api/ds/v1/rooms/ROOM-1001")).andReturn().getResponse().getStatus()).isEqualTo(401);
        String token = guestToken("hc-812");
        assertThat(mvc.perform(get("/api/ds/v1/rooms/ROOM-OTHER")
                .header("Authorization", "Bearer " + token)).andReturn().getResponse().getStatus()).isEqualTo(404);
    }

    @Test
    void guestWritesPersistAcrossFeatureScreensWithNdaAndCommercialGates() throws Exception {
        String pbe = guestToken("hc-812");
        JsonNode brand = body(mvc.perform(put("/api/ds/v1/rooms/ROOM-1001/brand")
                .header("Authorization", "Bearer " + pbe).header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"primaryColor\":\"#123456\",\"accentColor\":\"#ABCDEF\",\"paletteId\":\"custom\",\"logoText\":\"A&H\"}")).andReturn());
        assertThat(brand.get("version").asInt()).isEqualTo(2);
        assertThat(body(mvc.perform(get("/api/ds/v1/rooms/ROOM-1001/brand")
                .header("Authorization", "Bearer " + pbe)).andReturn()).get("primaryColor").asText()).isEqualTo("#123456");

        JsonNode launched = body(mvc.perform(post("/api/ds/v1/rooms/ROOM-1001/sandbox/actions/launch")
                .header("Authorization", "Bearer " + pbe).contentType(MediaType.APPLICATION_JSON)
                .content("{\"roleId\":\"role-rm\"}")).andReturn());
        assertThat(launched.get("lastLaunch").get("roleId").asText()).isEqualTo("role-rm");

        String pit = guestToken("ps-409");
        MvcResult ndaLocked = mvc.perform(post("/api/ds/v1/rooms/ROOM-1001/documents/DOC-SEC-01/actions/download")
                .header("Authorization", "Bearer " + pit)).andReturn();
        assertThat(ndaLocked.getResponse().getStatus()).isEqualTo(403);
        JsonNode signed = body(mvc.perform(post("/api/ds/v1/rooms/ROOM-1001/documents/nda/actions/accept")
                .header("Authorization", "Bearer " + pit).header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"signerName\":\"Priyanka Shah\"}")).andReturn());
        assertThat(signed.get("nda").get("accepted").asBoolean()).isTrue();
        assertThat(body(mvc.perform(post("/api/ds/v1/rooms/ROOM-1001/documents/DOC-SEC-01/actions/download")
                .header("Authorization", "Bearer " + pit)).andReturn()).get("id").asText()).isEqualTo("DOC-SEC-01");

        String sponsor = guestToken("jr-205");
        JsonNode changed = body(mvc.perform(post("/api/ds/v1/rooms/ROOM-1001/proposal/actions/request-change")
                .header("Authorization", "Bearer " + sponsor).header("If-Match", "\"2\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Please clarify the data migration plan.\"}")).andReturn());
        assertThat(changed.get("status").asText()).isEqualTo("change_requested");
        JsonNode accepted = body(mvc.perform(post("/api/ds/v1/rooms/ROOM-1001/proposal/actions/accept")
                .header("Authorization", "Bearer " + sponsor).header("If-Match", "\"3\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Approved for evaluation.\"}")).andReturn());
        assertThat(accepted.get("status").asText()).isEqualTo("accepted");

        JsonNode ticked = body(mvc.perform(post("/api/ds/v1/rooms/ROOM-1001/plan/steps/S4/actions/complete")
                .header("Authorization", "Bearer " + sponsor).header("If-Match", "\"4\"")).andReturn());
        assertThat(ticked.get("version").asInt()).isEqualTo(5);
        assertThat(ticked.at("/steps/3/done").asBoolean()).isTrue();
    }

    @Test
    void questionCreateIsIdempotentAndInfrastructureUpdatesRecalculate() throws Exception {
        String pbe = guestToken("hc-812");
        String question = "{\"topic\":\"plan\",\"text\":\"Can we add a workshop before the sandbox review?\"}";
        JsonNode first = body(mvc.perform(post("/api/ds/v1/rooms/ROOM-1001/questions")
                .header("Authorization", "Bearer " + pbe).header("Idempotency-Key", "ask-1")
                .contentType(MediaType.APPLICATION_JSON).content(question)).andReturn());
        JsonNode repeated = body(mvc.perform(post("/api/ds/v1/rooms/ROOM-1001/questions")
                .header("Authorization", "Bearer " + pbe).header("Idempotency-Key", "ask-1")
                .contentType(MediaType.APPLICATION_JSON).content(question)).andReturn());
        assertThat(repeated.get("id").asLong()).isEqualTo(first.get("id").asLong());
        assertThat(body(mvc.perform(get("/api/ds/v1/rooms/ROOM-1001/questions")
                .header("Authorization", "Bearer " + pbe)).andReturn()).get("total").asInt()).isEqualTo(4);

        String pit = guestToken("ps-409");
        JsonNode changed = body(mvc.perform(put("/api/ds/v1/rooms/ROOM-1001/infrastructure")
                .header("Authorization", "Bearer " + pit).header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"hosting\":\"saas\",\"region\":\"eu-frankfurt\",\"database\":\"managed-ha\",\"advisers\":200,\"clients\":50000,\"resilience\":\"high-999\",\"environments\":\"prod-uat-sit\"}")).andReturn());
        assertThat(changed.get("version").asInt()).isEqualTo(2);
        assertThat(changed.at("/estimate/residencyOk").asBoolean()).isFalse();
        assertThat(changed.at("/estimate/yearOneTotal").asInt()).isGreaterThan(0);
    }

    private String guestToken(String inviteToken) throws Exception {
        String body = json.writeValueAsString(Map.of("roomId", "ROOM-1001", "inviteToken", inviteToken));
        JsonNode result = body(mvc.perform(post("/api/ds/v1/rooms/session").contentType(MediaType.APPLICATION_JSON)
                .content(body)).andReturn());
        return result.get("accessToken").asText();
    }

    private JsonNode body(MvcResult result) throws Exception {
        assertThat(result.getResponse().getStatus()).as(result.getResponse().getContentAsString()).isIn(200, 201);
        return json.readTree(result.getResponse().getContentAsString());
    }

    private static String hash(String value) throws Exception {
        return java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256")
                .digest(value.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    }

    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock roomTestClock() {
            return Clock.fixed(Instant.parse("2027-01-11T09:00:00Z"), ZoneOffset.UTC);
        }
    }
}
