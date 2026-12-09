package com.intellect.dealstudio.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * The deal room end to end on H2 with the demo room, on the demo business date: guest isolation, the screen policy per
 * buying-team role, nothing internal in a requirement, the published snapshot, invite links (good, expired, revoked,
 * unknown), the seller's access screen, answering questions, our plan steps and publishing. Each test rolls back.
 */
@SpringBootTest(properties = "dealstudio.business-date=2027-01-11")
@AutoConfigureMockMvc
@Transactional
class RoomApiTest {

    static final String API = "/api/ds/v1";
    static final String ROOM = API + "/rooms/ROOM-1001";
    static final String SELLER = API + "/deal-rooms/ROOM-1001";
    static final Set<String> INTERNAL = Set.of("fit", "ourFit", "cost", "costDays", "owner", "source", "sourceWhere",
            "status", "flags", "band", "origin", "approvedBy", "nameFound", "promiseRelease");

    private final Map<String, String> guests = new HashMap<>();
    private final Map<String, String> staff = new HashMap<>();

    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper json;
    @Autowired
    JdbcClient jdbc;

    // ------------------------------------------------------------------ the snapshot

    @Test
    void theRoomReadsTheQueuedVersionBuiltFromTheBidAtStartUp() throws Exception {
        JsonNode r = ok(get(ROOM), "harriet.cole");
        assertThat(r.at("/snapshot/version").asLong()).isEqualTo(3);
        assertThat(r.at("/snapshot/publishedAt").asText()).isEqualTo("2027-01-08T16:30:00Z");
        assertThat(r.get("bank").asText()).isEqualTo("Ashcombe & Hale Private Bank");
        assertThat(r.at("/nextStep/id").asText()).isEqualTo("S4");
        assertThat(r.get("team")).hasSize(4);
        String status = jdbc.sql("SELECT STATUS FROM DS_ROOM_SNAPSHOT WHERE VERSION_NO = 3").query(String.class).single();
        assertThat(status).isEqualTo("PUBLISHED");
    }

    @Test
    void requirementsCarryTheBanksCodesAndNothingInternal() throws Exception {
        JsonNode r = ok(get(ROOM + "/requirements"), "harriet.cole");
        assertThat(r.get("total").asInt()).isPositive();
        assertThat(r.get("areas")).hasSize(2);
        long sum = 0;
        for (JsonNode c : r.at("/summary/byCode")) {
            sum += c.get("count").asLong();
        }
        assertThat(sum).isEqualTo(r.at("/summary/total").asLong());
        for (JsonNode item : r.get("items")) {
            List<String> keys = new ArrayList<>();
            item.fieldNames().forEachRemaining(keys::add);
            assertThat(keys).doesNotContainAnyElementsOf(INTERNAL);
            assertThat(item.get("code").asText()).isNotEmpty();
            assertThat(item.get("answer").asText()).isNotEmpty();
        }
        // The shared lines are exactly the bid's signed-off lines with a code, and no line that names another client.
        long shareable = jdbc.sql("""
                SELECT COUNT(*) FROM DS_BID_REQUIREMENT_LINE l JOIN DS_BID_BID b ON b.BID_ID = l.BID_ID
                 WHERE b.BID_REF = 'BID-2027-001' AND l.STATUS IN ('APPROVED','LOCKED') AND l.OUR_FIT IS NOT NULL
                   AND l.NAME_FOUND IS NULL""").query(Long.class).single();
        assertThat(r.get("total").asLong()).isLessThanOrEqualTo(shareable);
    }

    @Test
    void theItEvaluatorGetsTheTechnicalSectionsOnly() throws Exception {
        JsonNode all = ok(get(ROOM + "/requirements"), "harriet.cole");
        JsonNode it = ok(get(ROOM + "/requirements"), "priyanka.shah");
        assertThat(it.get("areas")).hasSize(1);
        assertThat(it.get("areas").get(0).asText()).isEqualTo("technical");
        assertThat(it.get("items")).allMatch(i -> i.get("area").asText().equals("technical"));
        long technical = 0;
        for (JsonNode i : all.get("items")) {
            technical += i.get("area").asText().equals("technical") ? 1 : 0;
        }
        assertThat(it.get("total").asLong()).isEqualTo(technical).isLessThan(all.get("total").asLong());
        // Asking for the business lines filters on the server, it does not widen the list.
        assertThat(ok(get(ROOM + "/requirements").param("area", "business"), "priyanka.shah").get("total").asInt()).isZero();
    }

    @Test
    void procurementCannotOpenTheFitPage() throws Exception {
        assertThat(code(fail(get(ROOM + "/requirements"), "martin.doyle", 403))).isEqualTo("ACCESS-SCREEN");
        assertThat(code(fail(get(ROOM + "/features"), "martin.doyle", 403))).isEqualTo("ACCESS-SCREEN");
        ok(get(ROOM), "martin.doyle");
    }

    @Test
    void aGuestSeesOnlyTheirOwnRoom() throws Exception {
        JsonNode p = fail(get(API + "/rooms/ROOM-9999"), "harriet.cole", 404);
        assertThat(code(p)).isEqualTo("NOT-FOUND");
        assertThat(p.get("type").asText()).isEqualTo("urn:dealstudio:problem:not-found");
        assertThat(code(fail(get(ROOM), null, 401))).isEqualTo("AUTH-REQUIRED");
        MvcResult bad = mvc.perform(get(ROOM).header("Authorization", "Bearer not-a-token")).andReturn();
        assertThat(bad.getResponse().getStatus()).isEqualTo(401);
        // A staff token is not a guest token.
        MvcResult s = mvc.perform(get(ROOM).header("Authorization", "Bearer " + staff("sam.okafor"))).andReturn();
        assertThat(s.getResponse().getStatus()).isEqualTo(401);
    }

    // ------------------------------------------------------------------ the live parts

    @Test
    void theEvaluatorPicksFeaturesAndTheSponsorOnlyReads() throws Exception {
        JsonNode b = ok(get(ROOM + "/features"), "harriet.cole");
        assertThat(b.at("/access/selection").asText()).isEqualTo("edit");
        assertThat(b.at("/selection/version").asLong()).isEqualTo(2);
        JsonNode after = send(put(ROOM + "/features/selection").header("If-Match", "\"2\""),
                Map.of("featureIds", List.of("O-SUIT")), "harriet.cole", 200);
        assertThat(after.at("/selection/version").asLong()).isEqualTo(3);
        assertThat(after.at("/selection/featureIds")).hasSize(1);
        assertThat(code(send(put(ROOM + "/features/selection").header("If-Match", "\"2\""),
                Map.of("featureIds", List.of()), "harriet.cole", 412))).isEqualTo("VERSION-STALE");
        assertThat(code(send(put(ROOM + "/features/selection"), Map.of("featureIds", List.of("NOPE")), "harriet.cole", 422)))
                .isEqualTo("VAL-UNKNOWN");
        assertThat(ok(get(ROOM + "/features"), "jonathan.reeve").at("/access/selection").asText()).isEqualTo("read");
        assertThat(code(send(put(ROOM + "/features/selection"), Map.of("featureIds", List.of()), "jonathan.reeve", 403)))
                .isEqualTo("ROOM-READ-ONLY");
        assertThat(audits("guest:1", "room.selection.update")).isEqualTo(1);
    }

    @Test
    void theSponsorTicksTheBanksStepsOnly() throws Exception {
        JsonNode plan = ok(get(ROOM + "/plan"), "jonathan.reeve");
        long v = plan.get("version").asLong();
        JsonNode s4 = find(plan.get("steps"), "S4");
        assertThat(s4.get("canTick").asBoolean()).isTrue();
        assertThat(find(plan.get("steps"), "S7").get("canTick").asBoolean()).isFalse();
        JsonNode after = send(post(ROOM + "/plan/steps/S4/actions/complete").header("If-Match", "\"" + v + "\""), null,
                "jonathan.reeve", 200);
        assertThat(find(after.get("steps"), "S4").get("done").asBoolean()).isTrue();
        assertThat(after.get("version").asLong()).isEqualTo(v + 1);
        assertThat(code(send(post(ROOM + "/plan/steps/S7/actions/complete"), null, "jonathan.reeve", 403))).isEqualTo("ROOM-STEP-OWNER");
        assertThat(code(send(post(ROOM + "/plan/steps/S4/actions/complete"), null, "jonathan.reeve", 409))).isEqualTo("ROOM-STEP-STATE");
        assertThat(code(send(post(ROOM + "/plan/steps/S5/actions/complete"), null, "harriet.cole", 403))).isEqualTo("ROOM-READ-ONLY");
    }

    @Test
    void aQuestionIsAskedOnceAndTheSellerAnswersIt() throws Exception {
        String key = "q-test-1";
        JsonNode q = send(post(ROOM + "/questions").header("Idempotency-Key", key),
                Map.of("text", "Can we keep our own reporting tool?", "topic", "product"), "harriet.cole", 201);
        assertThat(q.get("id").asLong()).isEqualTo(4);
        assertThat(q.get("status").asText()).isEqualTo("waiting");
        JsonNode again = send(post(ROOM + "/questions").header("Idempotency-Key", key),
                Map.of("text", "Can we keep our own reporting tool?", "topic", "product"), "harriet.cole", 201);
        assertThat(again.get("id").asLong()).isEqualTo(4);
        assertThat(ok(get(ROOM + "/questions"), "harriet.cole").get("total").asInt()).isEqualTo(4);
        assertThat(code(send(post(ROOM + "/questions"), Map.of("text", " ", "topic", "product"), "harriet.cole", 422))).isEqualTo("VAL-REQ");

        JsonNode list = ok(get(SELLER + "/questions"), "sam.okafor");
        assertThat(list.get("waiting").asInt()).isEqualTo(2);
        assertThat(list.get("items").get(0).get("id").asLong()).isEqualTo(3);
        assertThat(list.get("items").get(0).at("/access/answer").asText()).isEqualTo("edit");
        JsonNode a = sendStaff(post(SELLER + "/questions/4/actions/answer").header("If-Match", "\"1\""),
                Map.of("text", "Yes. We send the data your tool needs every night."), "sam.okafor", 200);
        assertThat(a.at("/answer/by/role").asText()).isEqualTo("Your deal lead");
        assertThat(code(sendStaff(post(SELLER + "/questions/4/actions/answer"), Map.of("text", "Again"), "sam.okafor", 409)))
                .isEqualTo("ROOM-QUESTION-STATE");
        assertThat(audits("guest:1", "room.question.ask")).isEqualTo(1);
        assertThat(jdbc.sql("SELECT ACTOR_KIND FROM DS_AUD_EVENT WHERE ACTION = 'room.question.ask'").query(String.class).list())
                .containsOnly("GUEST");
    }

    // ------------------------------------------------------------------ links

    @Test
    void aGoodLinkSignsTheGuestIn() throws Exception {
        JsonNode s = send(post(API + "/guest-session/actions/accept-invite"), Map.of("token", "demo-invite-harriet"), null, 200);
        assertThat(s.at("/session/role").asText()).isEqualTo("PBE");
        assertThat(s.at("/session/room/id").asText()).isEqualTo("ROOM-1001");
        assertThat(s.at("/session/screens")).isNotEmpty();
        MvcResult r = mvc.perform(get(ROOM).header("Authorization", "Bearer " + s.get("token").asText())).andReturn();
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        // Eleanor's first use of her link makes her seat active.
        send(post(API + "/guest-session/actions/accept-invite"), Map.of("token", "demo-invite-eleanor"), null, 200);
        assertThat(jdbc.sql("SELECT STATUS FROM DS_IAM_GUEST WHERE DISPLAY_NAME = 'Eleanor Marsh'").query(String.class).single())
                .isEqualTo("ACTIVE");
    }

    @Test
    void expiredRevokedAndUnknownLinksAreRefusedPlainly() throws Exception {
        JsonNode expired = send(post(API + "/guest-session/actions/accept-invite"), Map.of("token", "demo-invite-owen"), null, 403);
        assertThat(code(expired)).isEqualTo("ROOM-INVITE-EXPIRED");
        assertThat(expired.get("detail").asText()).isEqualTo("This link expired on 6 Jan 2027. Ask Sam Okafor for a new one.");
        JsonNode revoked = send(post(API + "/guest-session/actions/accept-invite"), Map.of("token", "demo-invite-martin-old"), null, 403);
        assertThat(code(revoked)).isEqualTo("ROOM-INVITE-REVOKED");
        assertThat(code(send(post(API + "/guest-session/actions/accept-invite"), Map.of("token", "nothing"), null, 404)))
                .isEqualTo("NOT-FOUND");
    }

    // ------------------------------------------------------------------ the seller's access screen

    @Test
    void theSellerInvitesPreviewsAndEndsLinks() throws Exception {
        JsonNode list = ok(get(SELLER + "/guests"), "sam.okafor");
        assertThat(list.get("items")).hasSize(6);
        assertThat(find(list.get("items"), "id", 6).get("status").asText()).isEqualTo("expired");
        assertThat(find(list.get("items"), "id", 3).get("endingSoon").asBoolean()).isTrue();

        Map<String, Object> draft = Map.of("name", "Grace Lin", "email", "Grace.Lin@ashcombehale.example", "role", "PIT");
        JsonNode preview = sendStaff(post(SELLER + "/guests/actions/preview"), draft, "sam.okafor", 200);
        assertThat(preview.get("subject").asText()).isEqualTo("Your deal room: Wealth platform replacement");
        assertThat(preview.get("body").get(0).asText()).isEqualTo("Dear Grace,");
        assertThat(preview.get("linkExpiresOn").asText()).isEqualTo("2027-01-25");

        JsonNode issued = sendStaff(post(SELLER + "/guests").header("Idempotency-Key", "inv-1"), draft, "sam.okafor", 201);
        String link = issued.at("/invite/link").asText();
        assertThat(link).startsWith("http://localhost:4267/invite?token=");
        JsonNode again = sendStaff(post(SELLER + "/guests").header("Idempotency-Key", "inv-1"), draft, "sam.okafor", 201);
        assertThat(again.at("/invite/link").asText()).isEqualTo(link);
        assertThat(code(sendStaff(post(SELLER + "/guests"), draft, "sam.okafor", 409))).isEqualTo("ROOM-GUEST-EXISTS");

        // The new guest signs in with the link, then the seller ends it and the session stops at once.
        String token = link.substring(link.indexOf("token=") + 6);
        JsonNode s = send(post(API + "/guest-session/actions/accept-invite"), Map.of("token", token), null, 200);
        String session = s.get("token").asText();
        long id = issued.at("/guest/id").asLong();
        long version = issued.at("/guest/version").asLong();
        JsonNode ended = sendStaff(post(SELLER + "/guests/" + id + "/actions/expire").header("If-Match", "\"" + version + "\""),
                null, "sam.okafor", 200);
        assertThat(ended.get("status").asText()).isEqualTo("expired");
        assertThat(mvc.perform(get(ROOM).header("Authorization", "Bearer " + session)).andReturn().getResponse().getStatus())
                .isEqualTo(401);

        // Reissue gives a new link; the old one is refused as revoked.
        JsonNode re = sendStaff(post(SELLER + "/guests/" + id + "/actions/reissue"), Map.of("days", 7), "sam.okafor", 200);
        assertThat(re.at("/guest/linkExpiresOn").asText()).isEqualTo("2027-01-18");
        assertThat(code(send(post(API + "/guest-session/actions/accept-invite"), Map.of("token", token), null, 403)))
                .isEqualTo("ROOM-INVITE-REVOKED");
        assertThat(code(sendStaff(post(SELLER + "/guests/" + id + "/actions/extend"), Map.of("days", 90), "sam.okafor", 422)))
                .isEqualTo("VAL-RANGE");
        assertThat(audits("sam.okafor", "room.guest.invite")).isEqualTo(1);
        assertThat(jdbc.sql("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'prospect.invited'").query(Long.class).single())
                .isGreaterThanOrEqualTo(2);
    }

    @Test
    void someoneOffTheDealTeamCannotOpenTheAccessScreen() throws Exception {
        assertThat(code(fail(get(SELLER + "/guests"), "asha.rao", 403))).isEqualTo("ACCESS-SCREEN");
        assertThat(code(fail(get(API + "/deal-rooms/ROOM-9999/guests"), "sam.okafor", 404))).isEqualTo("NOT-FOUND");
    }

    @Test
    void ourStepsAreOursAndPublishingMovesTheVersion() throws Exception {
        JsonNode plan = ok(get(SELLER + "/plan"), "sam.okafor");
        assertThat(find(plan.get("steps"), "S7").get("canTick").asBoolean()).isTrue();
        assertThat(find(plan.get("steps"), "S4").get("canTick").asBoolean()).isFalse();
        assertThat(code(sendStaff(post(SELLER + "/plan/steps/S4/actions/complete"), null, "sam.okafor", 403))).isEqualTo("ROOM-STEP-OWNER");
        JsonNode after = sendStaff(post(SELLER + "/plan/steps/S7/actions/complete"), null, "sam.okafor", 200);
        assertThat(find(after.get("steps"), "S7").get("doneBy").asText()).isEqualTo("Sam Okafor");

        JsonNode p = sendStaff(post(SELLER + "/actions/publish"), null, "sam.okafor", 200);
        assertThat(p.at("/snapshot/version").asLong()).isEqualTo(4);
        assertThat(ok(get(ROOM), "harriet.cole").at("/snapshot/version").asLong()).isEqualTo(4);
    }

    // ------------------------------------------------------------------ helpers

    private String guest(String login) throws Exception {
        if (!guests.containsKey(login)) {
            MvcResult r = mvc.perform(post(API + "/guest-session/actions/demo-sign-in")
                    .contentType(MediaType.APPLICATION_JSON).content("{\"login\":\"" + login + "\"}")).andReturn();
            assertThat(r.getResponse().getStatus()).as("guest sign-in for " + login).isEqualTo(200);
            guests.put(login, json.readTree(r.getResponse().getContentAsString()).get("token").asText());
        }
        return guests.get(login);
    }

    private String staff(String login) throws Exception {
        if (!staff.containsKey(login)) {
            MvcResult r = mvc.perform(post(API + "/session/actions/demo-sign-in")
                    .contentType(MediaType.APPLICATION_JSON).content("{\"login\":\"" + login + "\"}")).andReturn();
            assertThat(r.getResponse().getStatus()).as("staff sign-in for " + login).isEqualTo(200);
            staff.put(login, json.readTree(r.getResponse().getContentAsString()).get("token").asText());
        }
        return staff.get(login);
    }

    private boolean isStaff(String login) {
        return Set.of("sam.okafor", "asha.rao", "tom.hale").contains(login);
    }

    private JsonNode ok(MockHttpServletRequestBuilder req, String login) throws Exception {
        return fail(req, login, 200);
    }

    private JsonNode fail(MockHttpServletRequestBuilder req, String login, int status) throws Exception {
        if (login != null) {
            req.header("Authorization", "Bearer " + (isStaff(login) ? staff(login) : guest(login)));
        }
        MvcResult r = mvc.perform(req).andReturn();
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(status);
        String body = r.getResponse().getContentAsString();
        return body.isEmpty() ? json.createObjectNode() : json.readTree(body);
    }

    private JsonNode send(MockHttpServletRequestBuilder req, Object body, String login, int status) throws Exception {
        req.contentType(MediaType.APPLICATION_JSON).content(body == null ? "{}" : json.writeValueAsString(body));
        return fail(req, login, status);
    }

    private JsonNode sendStaff(MockHttpServletRequestBuilder req, Object body, String login, int status) throws Exception {
        return send(req, body, login, status);
    }

    private long audits(String actor, String action) {
        return jdbc.sql("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTOR_LOGIN = :a AND ACTION = :x")
                .param("a", actor).param("x", action).query(Long.class).single();
    }

    private static String code(JsonNode problem) {
        return problem.get("errors").get(0).get("code").asText();
    }

    private static JsonNode find(JsonNode arr, String id) {
        for (JsonNode n : arr) {
            if (id.equals(n.get("id").asText())) {
                return n;
            }
        }
        throw new AssertionError("no " + id);
    }

    private static JsonNode find(JsonNode arr, String key, long id) {
        for (JsonNode n : arr) {
            if (n.get(key).asLong() == id) {
                return n;
            }
        }
        throw new AssertionError("no " + id);
    }
}
