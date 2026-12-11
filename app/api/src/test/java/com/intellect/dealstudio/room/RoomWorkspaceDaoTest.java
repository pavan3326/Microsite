package com.intellect.dealstudio.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Verifies relational persistence (V247) for Deal Room workspace areas, including
 * independent per-area optimistic locking, stale-version rejection, multi-room isolation,
 * and zero writes to the retired DS_WF_DOCUMENT table.
 */
@SpringBootTest(properties = "dealstudio.business-date=2027-01-11")
@AutoConfigureMockMvc
@ActiveProfiles("local")
class RoomWorkspaceDaoTest {
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() { };
    private static final String ROOM = "/api/ds/v1/rooms/ROOM-1001";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired JdbcClient client;
    @Autowired RoomWorkspaceDao dao;

    @BeforeEach
    void reset() {
        jdbc.update("DELETE FROM DS_WF_DOCUMENT");
        jdbc.update("DELETE FROM DS_ROOM_WS_DOCUMENT");
        jdbc.update("DELETE FROM DS_ROOM_WS_SELECTION");
        jdbc.update("DELETE FROM DS_ROOM_WS_SANDBOX");
        jdbc.update("DELETE FROM DS_ROOM_WS_PROPOSAL");
        jdbc.update("DELETE FROM DS_ROOM_WS_NDA");
        jdbc.update("DELETE FROM DS_ROOM_WS_INFRA");
        jdbc.update("DELETE FROM DS_ROOM_WS_BRAND");
    }

    @Test
    void workspaceAreasPersistInIndependentTablesWithPerRecordOptimisticLocking() throws Exception {
        String pbe = guestBearer("harriet.cole");
        String pit = guestBearer("priyanka.shah");
        String psp = guestBearer("jonathan.reeve");

        // 1. PBE updates Brand (v1 -> v2)
        Map<String, Object> brand = read(mvc.perform(put(ROOM + "/brand")
                .header("Authorization", pbe)
                .header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "primaryColor", "#123456",
                        "accentColor", "#ABCDEF",
                        "paletteId", "custom",
                        "logoText", "Ashcombe Private"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(brand.get("version")).isEqualTo(2);

        // 2. Stale Brand edit with If-Match "1" fails with 412 Precondition Failed
        mvc.perform(put(ROOM + "/brand")
                .header("Authorization", pbe)
                .header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "primaryColor", "#654321",
                        "accentColor", "#FEDCBA",
                        "paletteId", "custom",
                        "logoText", "Stale Name"))))
                .andExpect(status().isPreconditionFailed());

        // 3. PIT updates Infrastructure at its own v1 (unaffected by Brand v2!) -> v2
        Map<String, Object> infra = read(mvc.perform(put(ROOM + "/infrastructure")
                .header("Authorization", pit)
                .header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "hosting", "saas",
                        "region", "eu-frankfurt",
                        "database", "managed-ha",
                        "advisers", 180,
                        "clients", 60000,
                        "resilience", "high-999",
                        "environments", "prod-uat-sit"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(infra.get("version")).isEqualTo(2);

        // Stale Infrastructure edit with If-Match "1" fails with 412
        mvc.perform(put(ROOM + "/infrastructure")
                .header("Authorization", pit)
                .header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "hosting", "private-vpc",
                        "region", "uk-london",
                        "database", "managed-ha",
                        "advisers", 180,
                        "clients", 60000,
                        "resilience", "high-999",
                        "environments", "prod-uat-sit"))))
                .andExpect(status().isPreconditionFailed());

        // 4. PIT signs NDA at its own v1 -> v2, then downloads an NDA-gated demo doc
        Map<String, Object> ndaResult = read(mvc.perform(post(ROOM + "/documents/nda/actions/accept")
                .header("Authorization", pit)
                .header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("signerName", "Priyanka Shah"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        @SuppressWarnings("unchecked")
        Map<String, Object> nda = (Map<String, Object>) ndaResult.get("nda");
        assertThat(nda.get("version")).isEqualTo(2);
        assertThat(nda.get("accepted")).isEqualTo(true);

        mvc.perform(post(ROOM + "/documents/DOC-SEC-01/actions/download")
                .header("Authorization", pit))
                .andExpect(status().isOk());

        // 5. PSP requests a proposal change at v2 -> v3, stale v2 fails with 412, then accepts at v3 -> v4
        Map<String, Object> changeReq = read(mvc.perform(post(ROOM + "/proposal/actions/request-change")
                .header("Authorization", psp)
                .header("If-Match", "\"2\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Include multi-entity schedule."))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(changeReq.get("version")).isEqualTo(3);

        mvc.perform(post(ROOM + "/proposal/actions/accept")
                .header("Authorization", psp)
                .header("If-Match", "\"2\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Stale accept"))))
                .andExpect(status().isPreconditionFailed());

        Map<String, Object> accepted = read(mvc.perform(post(ROOM + "/proposal/actions/accept")
                .header("Authorization", psp)
                .header("If-Match", "\"3\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("note", "Approved."))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(accepted.get("version")).isEqualTo(4);
        assertThat(accepted.get("status")).isEqualTo("accepted");

        // 6. PBE launches sandbox -> DS_ROOM_WS_SANDBOX v1 -> v2
        Map<String, Object> launched = read(mvc.perform(post(ROOM + "/sandbox/actions/launch")
                .header("Authorization", pbe)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("roleId", "role-rm"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(launched.get("version")).isEqualTo(2);

        // 7. Direct SQL verification of all relational tables
        assertThat(client.sql("SELECT VERSION_NO FROM DS_ROOM_WS_BRAND WHERE WORKSPACE_KEY = 'ROOM-1001'")
                .query(Integer.class).single()).isEqualTo(2);
        assertThat(client.sql("SELECT VERSION_NO FROM DS_ROOM_WS_INFRA WHERE WORKSPACE_KEY = 'ROOM-1001'")
                .query(Integer.class).single()).isEqualTo(2);
        assertThat(client.sql("SELECT VERSION_NO FROM DS_ROOM_WS_NDA WHERE WORKSPACE_KEY = 'ROOM-1001'")
                .query(Integer.class).single()).isEqualTo(2);
        assertThat(client.sql("SELECT VERSION_NO FROM DS_ROOM_WS_PROPOSAL WHERE WORKSPACE_KEY = 'ROOM-1001'")
                .query(Integer.class).single()).isEqualTo(4);
        assertThat(client.sql("SELECT VERSION_NO FROM DS_ROOM_WS_SANDBOX WHERE WORKSPACE_KEY = 'ROOM-1001'")
                .query(Integer.class).single()).isEqualTo(2);
        assertThat(client.sql("SELECT DOWNLOADS FROM DS_ROOM_WS_DOCUMENT WHERE WORKSPACE_KEY = 'ROOM-1001' AND DOC_ID = 'DOC-SEC-01'")
                .query(Integer.class).single()).isEqualTo(1);

        // 8. Zero DS_WF_DOCUMENT writes anywhere
        assertThat(client.sql("SELECT COUNT(*) FROM DS_WF_DOCUMENT").query(Long.class).single()).isZero();
    }

    @Test
    void daoRejectsStaleExpectedVersionsAcrossAllWorkspaceTables() {
        String keyA = "RM-ISO-A";
        String keyB = "RM-ISO-B";

        Map<String, Object> brandA = dao.lockOrSeedBrand(keyA, Map.of(
                "version", 1, "bankName", "Bank A", "primaryColor", "#111111",
                "accentColor", "#222222", "paletteId", "custom", "logoText", "Bank A"));
        dao.lockOrSeedBrand(keyB, Map.of(
                "version", 1, "bankName", "Bank B", "primaryColor", "#333333",
                "accentColor", "#444444", "paletteId", "custom", "logoText", "Bank B"));

        brandA.put("version", 2);
        brandA.put("logoText", "Bank A Updated");
        assertThat(dao.updateBrand(keyA, brandA, 1)).isTrue();
        // Stale update on keyA fails
        assertThat(dao.updateBrand(keyA, brandA, 1)).isFalse();
        // keyB remains untouched at version 1
        assertThat(dao.findBrand(keyB).orElseThrow().get("version")).isEqualTo(1);

        Map<String, Object> sel = dao.lockOrSeedSelection(keyA, Map.of(
                "version", 1, "featureIds", List.of("O-SUIT"), "updatedBy", "Seed"));
        sel.put("version", 2);
        sel.put("featureIds", List.of("O-SUIT", "O-APP"));
        assertThat(dao.updateSelection(keyA, sel, 1)).isTrue();
        assertThat(dao.updateSelection(keyA, sel, 1)).isFalse();

        Map<String, Object> doc = dao.lockOrSeedDocument(keyA, "DOC-1", List.of(Map.of(
                "id", "DOC-1", "title", "Brief", "category", "submission",
                "summary", "Summary", "fileName", "brief.txt", "requiresNda", false, "downloads", 0))).orElseThrow();
        assertThat(doc.get("version")).isEqualTo(1);
        assertThat(dao.recordDocumentDownload(keyA, "DOC-1", 1, Instant.parse("2027-01-11T10:00:00Z"))).isTrue();
        assertThat(dao.recordDocumentDownload(keyA, "DOC-1", 1, Instant.parse("2027-01-11T10:01:00Z"))).isFalse();

        // Confirm zero DS_WF_DOCUMENT rows
        assertThat(client.sql("SELECT COUNT(*) FROM DS_WF_DOCUMENT").query(Long.class).single()).isZero();
    }

    @Test
    void readOnlyCapabilitiesAndBrandDoNotWriteToWfDocument() throws Exception {
        String pbe = guestBearer("harriet.cole");
        mvc.perform(get(ROOM + "/capabilities").header("Authorization", pbe)).andExpect(status().isOk());
        mvc.perform(get(ROOM + "/brand").header("Authorization", pbe)).andExpect(status().isOk());
        mvc.perform(get(ROOM + "/sandbox").header("Authorization", pbe)).andExpect(status().isOk());
        assertThat(client.sql("SELECT COUNT(*) FROM DS_WF_DOCUMENT").query(Long.class).single()).isZero();
    }

    @Test
    @SuppressWarnings("unchecked")
    void assistedUpdateAndStaffScopePersistInfrastructureInRelationalTables() throws Exception {
        String sel = staffBearer("sam.okafor");
        String com = staffBearer("sofia.costa");

        Map<String, Object> assisted = read(mvc.perform(put("/api/ds/v1/commercial/room-scope/RM-AH-2027/assisted")
                .header("Authorization", sel)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "infrastructure", Map.of("hosting", "private-vpc", "region", "ch-zurich"),
                        "note", "Agreed on architecture review"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());

        Map<String, Object> infra = (Map<String, Object>) assisted.get("infrastructure");
        Map<String, Object> choices = (Map<String, Object>) infra.get("choices");
        assertThat(infra.get("version")).isEqualTo(2);
        assertThat(choices.get("hosting")).isEqualTo("private-vpc");
        assertThat(choices.get("region")).isEqualTo("ch-zurich");
        assertThat(String.valueOf(infra.get("updatedBy"))).contains("assisted");

        // Invalid infrastructure returns 422
        mvc.perform(put("/api/ds/v1/commercial/room-scope/RM-AH-2027/assisted")
                .header("Authorization", sel)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                        "infrastructure", Map.of("hosting", "invalid-cloud")))))
                .andExpect(status().isUnprocessableEntity());

        // Commercial role reads the persisted scope
        Map<String, Object> scope = read(mvc.perform(get("/api/ds/v1/commercial/room-scope/RM-AH-2027")
                .header("Authorization", com))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        Map<String, Object> readChoices = (Map<String, Object>) ((Map<String, Object>) scope.get("infrastructure")).get("choices");
        assertThat(readChoices.get("hosting")).isEqualTo("private-vpc");

        assertThat(client.sql("SELECT HOSTING FROM DS_ROOM_WS_INFRA WHERE WORKSPACE_KEY = 'ROOM-1001'")
                .query(String.class).single()).isEqualTo("private-vpc");
        assertThat(client.sql("SELECT COUNT(*) FROM DS_WF_DOCUMENT").query(Long.class).single()).isZero();
    }

    private String staffBearer(String login) throws Exception {
        String raw = mvc.perform(post("/api/ds/v1/session/actions/demo-sign-in")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("login", login))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return "Bearer " + json.readValue(raw, MAP).get("token");
    }

    private String guestBearer(String login) throws Exception {
        String raw = mvc.perform(post("/api/ds/v1/guest-session/actions/demo-sign-in")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("login", login))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return "Bearer " + json.readValue(raw, MAP).get("token");
    }

    private Map<String, Object> read(String raw) throws Exception {
        return json.readValue(raw, MAP);
    }
}
