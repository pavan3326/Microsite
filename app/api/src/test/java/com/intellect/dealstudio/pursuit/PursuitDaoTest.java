package com.intellect.dealstudio.pursuit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.InputStream;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import javax.sql.DataSource;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.engagement.EngagementDao;

/**
 * The pursuit tables (V170 to V173) on H2: the demo rows read back exactly as the former seed documents, a write made
 * through the service is there for a fresh DAO on a fresh connection, and the visit log keeps its rules.
 * Added 9 Dec 2026 with the move from JSON documents to tables.
 */
@SpringBootTest(properties = "dealstudio.business-date=2027-01-11")
@AutoConfigureMockMvc
@ActiveProfiles("local")
class PursuitDaoTest {
    private static final TypeReference<LinkedHashMap<String, Object>> MAP = new TypeReference<>() { };

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;

    @AfterEach
    void backToDemo() {
        PursuitTestData.reset(jdbc);
    }

    /** A DAO of its own on its own connections: nothing cached, only what was committed. */
    private PursuitDao freshDao() {
        return new PursuitDao(JdbcClient.create(dataSource));
    }

    @Test
    void demoRowsReadBackExactlyAsTheFormerSeedDocuments() throws Exception {
        PursuitTestData.reset(jdbc);
        Map<String, Object> seed = fixture("/engagement/pursuit-demo.json");
        PursuitDao dao = freshDao();

        List<Map<String, Object>> actualRooms = dao.rooms().stream().map(r -> {
            Map<String, Object> copy = new java.util.LinkedHashMap<>(r);
            assertThat(copy).containsKeys("sections", "documents", "ndaRequired");
            copy.remove("sections");
            copy.remove("documents");
            copy.remove("ndaRequired");
            return copy;
        }).toList();
        assertSameRecords(actualRooms, records(seed.get("rooms")));
        assertSameRecords(dao.opportunities(), records(seed.get("opportunities")));
        assertThat(dao.handovers()).isEmpty();
        List<Map<String, Object>> campaigns = dao.campaigns();
        assertThat(campaigns).extracting(c -> c.get("id")).containsExactly("CMP-2027-01");
        assertThat(campaigns.get(0)).containsEntry("expiresAt", "2027-03-31T23:59:59Z").containsEntry("version", 1);

        EngagementDao engagement = new EngagementDao(JdbcClient.create(dataSource));
        assertSameRecords(engagement.lessons(), records(fixture("/engagement/lessons-demo.json").get("lessons")));
        List<Map<String, Object>> measures = engagement.measures();
        assertThat(measures).extracting(m -> m.get("id")).containsExactly("PM-1", "PM-2", "PM-3", "PM-4");
        assertThat(measures.get(0)).containsEntry("baseline", 16.0).containsEntry("actual", 1.8)
                .containsEntry("updatedAt", "2027-01-10T09:00:00Z");

        // Every demo room and opportunity is registered for access scoping, as the seed document used to register them.
        for (String id : List.of("RM-AH-2027", "RM-MW-2027", "OPP-2027-014", "OPP-2027-019", "OPP-2027-022", "OPP-2026-088")) {
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM DS_WF_RESOURCE WHERE RESOURCE_ID = ?", Long.class, id)).isEqualTo(1);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM DS_WF_TEAM WHERE RESOURCE_ID = ?", Long.class, id)).isPositive();
        }
        assertThat(jdbc.queryForObject("SELECT OPP_TYPE FROM DS_WF_RESOURCE WHERE RESOURCE_ID = 'RM-AH-2027'", String.class))
                .isEqualTo("NEW_LOGO");
    }

    @Test
    void aWriteThroughTheServiceIsThereForAFreshDao() throws Exception {
        PursuitTestData.reset(jdbc);
        String seller = token("sam.okafor");
        Map<String, Object> room = call(post("/api/ds/v1/pursuit/rooms").header("Idempotency-Key", "dao-test-room-1")
                .content(json.writeValueAsString(Map.of("accountName", "Fenwick Private", "websiteUrl", "https://fenwick.example",
                        "templateId", "tpl-uk-private-wealth", "engagementType", "new-logo", "expiryDays", 30))), seller, 201);
        String roomId = (String) room.get("id");
        call(post("/api/ds/v1/pursuit/rooms/" + roomId + "/guests").header("Idempotency-Key", "dao-test-guest-1")
                .content(json.writeValueAsString(Map.of("name", "Iris Vale", "email", "iris.vale@fenwick.example", "role", "PBE"))), seller, 201);
        Map<String, Object> opp = call(post("/api/ds/v1/pursuit/opportunities").header("Idempotency-Key", "dao-test-opp-1")
                .content(json.writeValueAsString(Map.of("accountName", "Fenwick Private", "contactName", "Iris Vale",
                        "topic", "Reporting", "estRevenue", 125000.5))), seller, 201);
        String ref = (String) opp.get("ref");
        call(put("/api/ds/v1/pursuit/opportunities/" + ref).header("If-Match", "\"1\"")
                .content(json.writeValueAsString(Map.of("painPoints", "", "competitor", "Avaloq", "ddrSubmitted", true))), seller, 200);

        PursuitDao dao = freshDao();
        Map<String, Object> savedRoom = dao.room(roomId, false).orElseThrow();
        assertThat(savedRoom).containsEntry("version", 2).containsEntry("status", "draft").containsEntry("accountName", "Fenwick Private");
        assertThat(records(savedRoom.get("guards"))).hasSize(4);
        assertThat(records(savedRoom.get("guests"))).singleElement()
                .satisfies(g -> assertThat(g).containsEntry("name", "Iris Vale").containsEntry("roleTitle", "Business evaluator"));

        Map<String, Object> savedOpp = dao.opportunity(ref, false).orElseThrow();
        assertThat(savedOpp).containsEntry("version", 2).containsEntry("painPoints", "").containsEntry("competitor", "Avaloq")
                .containsEntry("ddrSubmitted", true).containsEntry("estRevenue", 125000.5);
        assertThat(savedOpp.get("bidDecision")).isEqualTo(Map.of("verdict", "pending", "winThemes", "", "competitiveEdge", "",
                "commercialNotes", "", "agreed", false));
        // The answer the seller got is the row that was kept, field for field.
        assertThat(dao.opportunities().get(0).get("ref")).isEqualTo(ref);

        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM DS_WF_RESOURCE WHERE RESOURCE_ID IN (?, ?)", Long.class, roomId, ref))
                .isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT LAST_NO FROM DS_PUR_COUNTER WHERE COUNTER_CODE = 'SEQ'", Long.class))
                .isEqualTo(103L);
    }

    @Test
    void theVisitLogKeepsTheNewestFiftyAndTouchesTheGuestByEmail() {
        PursuitDao dao = freshDao();
        Instant start = Instant.parse("2027-01-11T09:00:00.123456789Z");
        for (int i = 0; i < 55; i++) {
            dao.recordEvent("RM-LOG-TEST", "click", "Visit " + i, "Harriet Cole", start.plusSeconds(i), 1000L + i);
        }
        List<Map<String, Object>> events = dao.roomEvents("RM-LOG-TEST");
        assertThat(events).hasSize(PursuitDao.KEEP_EVENTS);
        assertThat(events.get(0)).containsEntry("id", "EV-LIVE-51-1054").containsEntry("label", "Visit 54")
                .containsEntry("occurredAt", "2027-01-11T09:00:54.123456789Z");
        assertThat(events.get(49)).containsEntry("label", "Visit 5");

        Instant visit = Instant.parse("2027-01-12T08:30:00.000000100Z");
        assertThat(dao.touchGuest("RM-AH-2027", "PRIYANKA.SHAH@ashcombehale.example", visit)).isEqualTo(1);
        Map<String, Object> guest = records(dao.room("RM-AH-2027", false).orElseThrow().get("guests")).get(1);
        assertThat(guest).containsEntry("id", "G-02").containsEntry("lastVisitAt", visit.toString());
        assertThat(dao.touchGuest("RM-NOT-A-ROOM", "x@y.example", visit)).isZero();
    }

    @Test
    void aSaveOnAMovedVersionIsRefused() {
        PursuitDao dao = freshDao();
        Map<String, Object> room = dao.room("RM-MW-2027", false).orElseThrow();
        room.put("version", 2);
        assertThat(dao.updateRoom(room, 7, "test")).isFalse();
        Map<String, Object> opp = dao.opportunity("OPP-2027-019", false).orElseThrow();
        assertThat(dao.updateOpportunity(opp, 9, "test")).isFalse();
        assertThat(dao.room("RM-MW-2027", false).orElseThrow()).containsEntry("version", 1);
    }

    // ------------------------------------------------------------------ helpers

    private static void assertSameRecords(List<Map<String, Object>> actual, List<Map<String, Object>> expected) {
        assertThat(actual).isEqualTo(expected);
        for (int i = 0; i < expected.size(); i++) {
            assertThat(keys(actual.get(i))).as("key order of record %d", i).isEqualTo(keys(expected.get(i)));
        }
    }

    @SuppressWarnings("unchecked")
    private static List<String> keys(Object value) {
        List<String> out = new ArrayList<>();
        if (value instanceof Map<?, ?> m) {
            m.forEach((k, v) -> {
                out.add((String) k);
                keys(v).forEach(inner -> out.add(k + "." + inner));
            });
        } else if (value instanceof List<?> list) {
            for (int i = 0; i < list.size(); i++) {
                int at = i;
                keys(list.get(i)).forEach(inner -> out.add("[" + at + "]." + inner));
            }
        }
        return out;
    }

    private Map<String, Object> fixture(String path) throws java.io.IOException {
        try (InputStream in = getClass().getResourceAsStream(path)) {
            return json.readValue(in, MAP);
        }
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> records(Object raw) {
        return (List<Map<String, Object>>) raw;
    }

    private String token(String login) throws Exception {
        String body = mvc.perform(post("/api/ds/v1/session/actions/demo-sign-in").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("login", login)))).andExpect(status().isOk()).andReturn()
                .getResponse().getContentAsString();
        return (String) json.readValue(body, MAP).get("token");
    }

    private Map<String, Object> call(MockHttpServletRequestBuilder request, String token, int expected) throws Exception {
        String body = mvc.perform(request.header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().is(expected)).andReturn().getResponse().getContentAsString();
        return json.readValue(body, MAP);
    }
}
