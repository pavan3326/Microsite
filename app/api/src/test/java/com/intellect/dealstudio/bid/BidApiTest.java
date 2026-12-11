package com.intellect.dealstudio.bid;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.util.HashMap;
import java.util.Map;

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
 * The bid endpoints end to end on H2 with the demo bid: sign-in, the three access checks, screen access,
 * field policy on reads and writes, the approval rule, audit and outbox. Each test rolls back.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class BidApiTest {

    static final String BID = "/api/ds/v1/bids/BID-2027-001";
    private final Map<String, String> tokens = new HashMap<>();

    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper json;
    @Autowired
    JdbcClient jdbc;

    // ------------------------------------------------------------------ field policy: three personas, one line

    @Test
    void sameLineReadByThreePersonasGivesThreeFieldSets() throws Exception {
        JsonNode owner = ok(get(BID + "/lines/B.52"), "asha.rao");       // functional lead who owns the line
        JsonNode holder = ok(get(BID + "/lines/B.52"), "sofia.costa");   // commercial, the line waits on her
        JsonNode approver = ok(get(BID + "/lines/B.52"), "jordan.lee");  // final approver, reads only

        assertThat(fields(owner)).isNotEqualTo(fields(holder)).isNotEqualTo(fields(approver));
        assertThat(fields(holder)).isNotEqualTo(fields(approver));

        assertThat(owner.at("/access/answer").asText()).isEqualTo("edit");
        assertThat(owner.at("/access/costDays").asText()).isEqualTo("edit");
        assertThat(holder.at("/access/answer").asText()).isEqualTo("read");
        assertThat(holder.at("/access/costDays").asText()).isEqualTo("edit");
        assertThat(holder.at("/access/returnNote").asText()).isEqualTo("edit");
        assertThat(approver.at("/access/costDays").asText()).isEqualTo("read");
    }

    @Test
    void hiddenFieldsAreLeftOutOfThePayloadNotNulled() throws Exception {
        JsonNode line = ok(get(BID + "/lines/B.52"), "jordan.lee");
        assertThat(line.has("flags")).isFalse();
        assertThat(line.has("owner")).isFalse();
        assertThat(line.has("returnNote")).isFalse();
        assertThat(line.has("answer")).isTrue();
        assertThat(line.has("cost")).isTrue();
    }

    @Test
    void writeToAReadOnlyFieldIsRefusedAndAudited() throws Exception {
        JsonNode before = ok(get(BID + "/lines/A.07"), "tom.hale");   // bid manager reads the answer
        assertThat(before.at("/access/answer").asText()).isEqualTo("read");
        int audits = count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'field.write.refused'");

        JsonNode p = fail(put(BID + "/lines/A.07").contentType(MediaType.APPLICATION_JSON)
                .content("{\"version\":" + before.get("version") + ",\"answer\":\"Changed by the bid manager\"}"),
                "tom.hale", 403);
        assertThat(code(p)).isEqualTo("FIELD-READ-ONLY");
        assertThat(p.at("/errors/0/field").asText()).isEqualTo("answer");
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'field.write.refused'")).isEqualTo(audits + 1);
        assertThat(ok(get(BID + "/lines/A.07"), "asha.rao").get("answer").asText()).isEqualTo(before.get("answer").asText());
    }

    @Test
    void writeToAHiddenFieldIsRefused() throws Exception {
        JsonNode p = fail(put(BID + "/lines/B.52").contentType(MediaType.APPLICATION_JSON)
                .content("{\"version\":1,\"owner\":\"li.wei\"}"), "jordan.lee", 403);
        assertThat(code(p)).isEqualTo("FIELD-HIDDEN");
    }

    @Test
    void ownerEditOfAnotherPersonsLineIsReadOnly() throws Exception {
        JsonNode p = fail(put(BID + "/lines/C.24").contentType(MediaType.APPLICATION_JSON)
                .content("{\"version\":1,\"answer\":\"Not mine\"}"), "asha.rao", 403);
        assertThat(code(p)).isEqualTo("FIELD-READ-ONLY");
    }

    // ------------------------------------------------------------------ screen and record access

    @Test
    void personaNotListedForTheScreenIsRefused() throws Exception {
        assertThat(code(fail(get(BID + "/lines"), "sam.okafor", 403))).isEqualTo("ACCESS-SCREEN");
        assertThat(code(fail(get(BID + "/lines"), "elena.duarte", 403))).isEqualTo("ACCESS-SCREEN");
        // The seller still reaches the bid itself through the set-up and readiness screens.
        assertThat(ok(get(BID), "sam.okafor").get("ref").asText()).isEqualTo("BID-2027-001");
    }

    @Test
    void outOfScopeAndNoPermissionAreRefused() throws Exception {
        assertThat(code(fail(get(BID + "/lines"), "noor.haddad", 403))).isEqualTo("ACCESS-OUT-OF-SCOPE");
        assertThat(code(fail(get(BID), "casey.morgan", 403))).isEqualTo("ACCESS-NO-PERMISSION");
    }

    @Test
    void notOnTheDealTeamIsRefused() throws Exception {
        jdbc.sql("DELETE FROM DS_BID_TEAM WHERE USER_ID = (SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = 'li.wei')").update();
        assertThat(code(fail(get(BID + "/lines"), "li.wei", 403))).isEqualTo("ACCESS-NOT-ON-TEAM");
        // A business unit head reads the whole scope without being on the team.
        assertThat(ok(get(BID), "elena.duarte").get("ref").asText()).isEqualTo("BID-2027-001");
    }

    @Test
    void noTokenAndBadTokenAreRefused() throws Exception {
        assertThat(mvc.perform(get(BID)).andReturn().getResponse().getStatus()).isEqualTo(401);
        assertThat(mvc.perform(get(BID).header("Authorization", "Bearer x.y")).andReturn().getResponse().getStatus())
                .isEqualTo(401);
    }

    @Test
    void listBidsAndScale() throws Exception {
        JsonNode list = ok(get("/api/ds/v1/bids"), "asha.rao");
        assertThat(list.get("total").asInt()).isEqualTo(2);   // the demo bid and the ready-to-submit demo bid (V121)
        assertThat(ok(get("/api/ds/v1/bids"), "noor.haddad").get("total").asInt()).isZero();
        JsonNode lines = ok(get(BID + "/lines"), "asha.rao");
        assertThat(lines.get("total").asInt()).isEqualTo(48);   // V160: plus the sizing and legal sections
        JsonNode scale = ok(get(BID + "/scale"), "asha.rao");
        assertThat(scale.at("/ourFit/Extend").asText()).isEqualTo("C");
        assertThat(scale.get("codes").size()).isEqualTo(5);
    }

    // ------------------------------------------------------------------ the approval rule through the API

    @Test
    void approveWritesAuditAndOutbox() throws Exception {
        JsonNode l = ok(post(BID + "/lines/A.07/actions/approve").header("If-Match", "\"1\""), "asha.rao");
        assertThat(l.get("status").asText()).isEqualTo("approved");
        assertThat(l.get("version").asLong()).isEqualTo(2);
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'line.approved' AND ENTITY_ID = 'BID-2027-001/A.07'"))
                .isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'line.approved' AND AGGREGATE_ID = 'BID-2027-001/A.07'"))
                .isEqualTo(1);
    }

    @Test
    void bidManagerCannotApprove() throws Exception {
        assertThat(code(fail(post(BID + "/lines/A.07/actions/approve").header("If-Match", "\"1\""), "tom.hale", 403))).isEqualTo("LINE-ACTION");
    }

    @Test
    void datedLineOwnedByTheProductReviewerRoutesToTheFinalApprover() throws Exception {
        // C.24 is Daniel's own line and Daniel is the bid's product reviewer (D3). Four eyes (D1) is on by default,
        // and the bid has no second product reviewer, so the sign-off falls through to the final approver.
        assertThat(code(fail(post(BID + "/lines/C.24/actions/approve").header("If-Match", "\"1\""), "asha.rao", 409))).isEqualTo("LINE-STATE");
        JsonNode sent = ok(post(BID + "/lines/C.24/actions/send-for-signoff").header("If-Match", "\"1\""), "asha.rao");
        assertThat(sent.get("status").asText()).isEqualTo("signoff");
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'line.sent_for_signoff'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_BID_REQUIREMENT_LINE l JOIN DS_IAM_USER u ON u.USER_ID = l.WAITING_FOR_ID "
                + "WHERE l.LINE_REF = 'C.24' AND u.LOGIN = 'jordan.lee'")).isEqualTo(1);

        JsonNode refused = fail(post(BID + "/lines/C.24/actions/approve").header("If-Match", "\"2\""), "daniel.mensah", 403);
        assertThat(code(refused)).isEqualTo("LINE-FOUR-EYES");
        assertThat(refused.get("detail").asText()).startsWith("You own or wrote this line, so you cannot sign it off.");

        JsonNode signed = ok(post(BID + "/lines/C.24/actions/approve").header("If-Match", "\"2\""), "jordan.lee");
        assertThat(signed.get("status").asText()).isEqualTo("approved");
        assertThat(count("SELECT COUNT(*) FROM DS_BID_SIGNOFF s JOIN DS_BID_REQUIREMENT_LINE l ON l.LINE_ID = s.LINE_ID "
                + "JOIN DS_IAM_USER u ON u.USER_ID = s.SIGNER_ID WHERE l.LINE_REF = 'C.24' AND s.DECISION = 'SIGNED' "
                + "AND u.LOGIN = 'jordan.lee'")).isEqualTo(1);
    }

    @Test
    void ownersLineRoutesToAnotherProductReviewerOnTheBidBeforeTheFinalApprover() throws Exception {
        addSecondProductReviewer();
        ok(post(BID + "/lines/C.24/actions/send-for-signoff").header("If-Match", "\"1\""), "asha.rao");
        assertThat(count("SELECT COUNT(*) FROM DS_BID_REQUIREMENT_LINE l JOIN DS_IAM_USER u ON u.USER_ID = l.WAITING_FOR_ID "
                + "WHERE l.LINE_REF = 'C.24' AND u.LOGIN = 'priya.nair'")).isEqualTo(1);
        assertThat(code(fail(post(BID + "/lines/C.24/actions/approve").header("If-Match", "\"2\""), "jordan.lee", 409)))
                .isEqualTo("LINE-STATE");
        assertThat(ok(post(BID + "/lines/C.24/actions/approve").header("If-Match", "\"2\""), "priya.nair")
                .get("status").asText()).isEqualTo("approved");
    }

    @Test
    void selfSignoffRefusalIsAudited() throws Exception {
        ok(post(BID + "/lines/C.24/actions/send-for-signoff").header("If-Match", "\"1\""), "asha.rao");
        int before = count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'line.signoff.refused'");
        fail(post(BID + "/lines/C.24/actions/approve").header("If-Match", "\"2\""), "daniel.mensah", 403);
        // Refusals are audited in their own transaction, so they are visible even outside this test's transaction.
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'line.signoff.refused'")).isGreaterThan(before);
    }

    @Test
    void withSegregationOffTheProductReviewerSignsOffTheirOwnLine() throws Exception {
        addSecurityOfficer();
        assertThat(code(fail(put("/api/ds/v1/settings/business-units/WEALTH/segregation-of-duties")
                .contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":false,\"reason\":\"x\"}"), "casey.morgan", 403)))
                .isEqualTo("ACCESS-NO-PERMISSION");
        assertThat(code(fail(put("/api/ds/v1/settings/business-units/WEALTH/segregation-of-duties")
                .contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":false}"), "riya.shah", 422))).isEqualTo("VAL-REQ");
        JsonNode s = ok(put("/api/ds/v1/settings/business-units/WEALTH/segregation-of-duties")
                .contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":false,\"reason\":\"Small pilot team\"}"), "riya.shah");
        assertThat(s.get("enabled").asBoolean()).isFalse();
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'setting.changed' AND ACTOR_LOGIN = 'riya.shah'")).isEqualTo(1);
        ok(post(BID + "/lines/C.24/actions/send-for-signoff").header("If-Match", "\"1\""), "asha.rao");
        assertThat(ok(post(BID + "/lines/C.24/actions/approve").header("If-Match", "\"2\""), "daniel.mensah")
                .get("status").asText()).isEqualTo("approved");
    }

    @Test
    void theProductReviewerCannotDowngradeTheirOwnLineAndApproveIt() throws Exception {
        // C.24 is Daniel's Roadmap line. Under D1 his own downgrade still needs a product sign-off from someone else.
        JsonNode l = ok(put(BID + "/lines/C.24").contentType(MediaType.APPLICATION_JSON)
                .content("{\"version\":1,\"fit\":\"Standard\",\"downgradeReason\":\"It ships in the current release.\"}"),
                "daniel.mensah");
        assertThat(l.get("flags").toString()).contains("downgrade");
        assertThat(code(fail(post(BID + "/lines/C.24/actions/approve").header("If-Match", "\"" + l.get("version").asLong() + "\""),
                "daniel.mensah", 403))).isEqualTo("LINE-FOUR-EYES");
    }

    @Test
    void aReviewerWhoChangesTheMoneySendsTheLineBackInsteadOfSigningTheirOwnNumber() throws Exception {
        // B.52 waits on Sofia (commercial). She changes the days: the number is now hers, so she cannot sign it.
        JsonNode l = ok(put(BID + "/lines/B.52").contentType(MediaType.APPLICATION_JSON).content("{\"version\":1,\"costDays\":9}"),
                "sofia.costa");
        assertThat(l.get("status").asText()).isEqualTo("in_edit");
        assertThat(code(fail(post(BID + "/lines/B.52/actions/approve").header("If-Match", "\"" + l.get("version").asLong() + "\""),
                "sofia.costa", 403))).isEqualTo("LINE-FOUR-EYES");
    }

    @Test
    void aLineAlreadySentStaysWithThePersonItWaitsOnWhenTheTeamChanges() throws Exception {
        ok(post(BID + "/lines/C.24/actions/send-for-signoff").header("If-Match", "\"1\""), "asha.rao");
        addSecondProductReviewer();   // would be first choice for a new send, but the line already waits on Jordan
        assertThat(ok(post(BID + "/lines/C.24/actions/approve").header("If-Match", "\"2\""), "jordan.lee")
                .get("status").asText()).isEqualTo("approved");
    }

    /**
     * Answers are shaped per person but the ETag is the shared version, so no browser may keep a copy to revalidate
     * (it would show the next person the previous person's fields). Checked on a line, the line list and meetings.
     */
    @Test
    void noAnswerIsKeptByTheBrowserBecauseEachPersonSeesTheirOwnFields() throws Exception {
        for (String path : new String[] {BID + "/lines/B.52", BID + "/lines", "/api/ds/v1/meetings"}) {
            var res = mvc.perform(get(path).header("Authorization", "Bearer " + token("asha.rao")))
                    .andReturn().getResponse();
            assertThat(res.getHeader("Cache-Control")).as(path).isEqualTo("no-store");
            assertThat(res.getHeaders("Vary")).as(path).contains("Authorization");
        }
    }

    /** A second product reviewer on the demo bid, inside this test's transaction only. */
    private void addSecondProductReviewer() {
        jdbc.sql("INSERT INTO DS_IAM_USER (LOGIN, DISPLAY_NAME, JOB_TITLE, SOURCE, BU_CODE, CREATED_BY) "
                + "VALUES ('priya.nair', 'Priya Nair', 'Product reviewer', 'DEMO', 'WEALTH', 'TEST')").update();
        jdbc.sql("INSERT INTO DS_IAM_ROLE_GRANT (USER_ID, ROLE_CODE, SCOPE_TYPE, SCOPE_VALUE, BU_CODE, PRODUCT_LINE, GRANTED_BY, CREATED_BY) "
                + "SELECT USER_ID, 'PRV', 'PRODUCT_LINE', 'EMACH_WEALTH', 'WEALTH', 'EMACH_WEALTH', 'TEST', 'TEST' FROM DS_IAM_USER WHERE LOGIN = 'priya.nair'").update();
        jdbc.sql("INSERT INTO DS_BID_TEAM (BID_ID, USER_ID, TEAM_ROLE, ADDED_BY) SELECT b.BID_ID, u.USER_ID, 'Product reviewer', 'TEST' "
                + "FROM DS_BID_BID b, DS_IAM_USER u WHERE b.BID_REF = 'BID-2027-001' AND u.LOGIN = 'priya.nair'").update();
    }

    @Test
    void reviewerHoldingTheSignoffReturnsWithANote() throws Exception {
        assertThat(code(fail(post(BID + "/lines/B.52/actions/return").header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"x\"}"), "tom.hale", 403))).isEqualTo("FIELD-READ-ONLY");
        assertThat(code(fail(post(BID + "/lines/B.52/actions/return").header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content("{}"), "sofia.costa", 422))).isEqualTo("VAL-REQ");
        JsonNode l = ok(post(BID + "/lines/B.52/actions/return").header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"Split the minimum fee rule into its own line item.\"}"), "sofia.costa");
        assertThat(l.get("status").asText()).isEqualTo("returned");
        assertThat(l.at("/holder/login").asText()).isEqualTo("asha.rao");
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'line.returned'")).isEqualTo(1);
    }

    @Test
    void staleVersionIsRefused() throws Exception {
        JsonNode p = fail(put(BID + "/lines/A.07").header("If-Match", "\"9\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"answer\":\"New text\"}"), "asha.rao", 412);
        assertThat(code(p)).isEqualTo("VERSION-STALE");
    }

    @Test
    void editingAnApprovedLineResetsItsApproval() throws Exception {
        JsonNode l = ok(put(BID + "/lines/A.19").contentType(MediaType.APPLICATION_JSON)
                .content("{\"version\":1,\"answer\":\"Minor accounts are held under a named guardian until majority.\"}"),
                "asha.rao");
        assertThat(l.get("status").asText()).isEqualTo("changed");
        assertThat(l.get("flags").toString()).contains("changed");
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'line.approval.reset'")).isEqualTo(1);
    }

    @Test
    void loweringAFitAwayFromExtendNeedsAReasonAndTheReviewer() throws Exception {
        JsonNode p = fail(put(BID + "/lines/B.52").contentType(MediaType.APPLICATION_JSON)
                .content("{\"version\":1,\"fit\":\"Configure\"}"), "asha.rao", 422);
        assertThat(p.at("/errors/0/field").asText()).isEqualTo("downgradeReason");
        JsonNode l = ok(put(BID + "/lines/B.52").contentType(MediaType.APPLICATION_JSON)
                .content("{\"version\":1,\"fit\":\"Configure\",\"downgradeReason\":\"The tier table is configuration in R26.3.\"}"),
                "asha.rao");
        assertThat(l.get("fit").asText()).isEqualTo("Configure");
        assertThat(l.get("status").asText()).isEqualTo("in_edit");
        assertThat(l.get("flags").toString()).contains("downgrade").doesNotContain("costed");
        assertThat(l.at("/actions/approve/label").asText()).isEqualTo("Send for sign-off");
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'line.fit.downgraded'")).isEqualTo(1);
    }

    @Test
    void lineNeedingTwoReviewersGoesToBothBeforeItIsApproved() throws Exception {
        // A partner line lowered to Extend needs the product reviewer (downgrade) and commercial (priced build).
        JsonNode l = ok(put(BID + "/lines/A.31").contentType(MediaType.APPLICATION_JSON).content(
                "{\"version\":1,\"fit\":\"Extend\",\"downgradeReason\":\"We build the OCR step ourselves.\",\"costDays\":12}"),
                "asha.rao");
        assertThat(l.get("flags").toString()).contains("downgrade").contains("costed");
        l = ok(post(BID + "/lines/A.31/actions/send-for-signoff").header("If-Match", "\"2\""), "asha.rao");
        assertThat(l.at("/holder/login").asText()).isEqualTo("daniel.mensah");
        l = ok(post(BID + "/lines/A.31/actions/approve").header("If-Match", "\"3\""), "daniel.mensah");
        assertThat(l.get("status").asText()).isEqualTo("signoff");
        assertThat(l.at("/holder/login").asText()).isEqualTo("sofia.costa");
        l = ok(post(BID + "/lines/A.31/actions/approve").header("If-Match", "\"4\""), "sofia.costa");
        assertThat(l.get("status").asText()).isEqualTo("approved");
        assertThat(count("SELECT COUNT(*) FROM DS_BID_SIGNOFF s JOIN DS_BID_REQUIREMENT_LINE l ON l.LINE_ID = s.LINE_ID "
                + "WHERE l.LINE_REF = 'A.31' AND s.DECISION = 'SIGNED'")).isEqualTo(2);
    }

    @Test
    void lockedLinesAndClosedBidsDoNotChange() throws Exception {
        jdbc.sql("UPDATE DS_BID_REQUIREMENT_LINE SET STATUS = 'LOCKED' WHERE LINE_REF = 'A.07'").update();
        assertThat(code(fail(post(BID + "/lines/A.07/actions/approve").header("If-Match", "\"1\""), "asha.rao", 409)))
                .isEqualTo("LINE-STATE");
        jdbc.sql("UPDATE DS_BID_BID SET STATUS = 'SUBMITTED' WHERE BID_REF = 'BID-2027-001'").update();
        JsonNode p = fail(put(BID + "/lines/A.12").contentType(MediaType.APPLICATION_JSON)
                .content("{\"version\":1,\"answer\":\"Late change\"}"), "asha.rao", 409);
        assertThat(p.get("detail").asText()).contains("submitted");
    }

    @Test
    void changingThePriceOfAnApprovedLineResetsItsApproval() throws Exception {
        JsonNode l = ok(put(BID + "/lines/A.19").contentType(MediaType.APPLICATION_JSON)
                .content("{\"version\":1,\"costDays\":5}"), "asha.rao");
        assertThat(l.get("status").asText()).isEqualTo("changed");
    }

    @Test
    void actionsNeedTheVersionTheReviewerRead() throws Exception {
        assertThat(code(fail(post(BID + "/lines/A.07/actions/approve"), "asha.rao", 422))).isEqualTo("VAL-REQ");
        assertThat(code(fail(post(BID + "/lines/A.07/actions/approve").header("If-Match", "\"7\""), "asha.rao", 412)))
                .isEqualTo("VERSION-STALE");
    }

    @Test
    void malformedBodyGetsAProblemWithACode() throws Exception {
        assertThat(code(fail(put(BID + "/lines/A.07").contentType(MediaType.APPLICATION_JSON).content("{not json"),
                "asha.rao", 422))).isEqualTo("VAL-FMT");
    }

    @Test
    void changingTheCaseOfAnotherClientsNameDoesNotClearTheFlag() throws Exception {
        JsonNode l = ok(put(BID + "/lines/C.18").contentType(MediaType.APPLICATION_JSON).content(
                "{\"version\":1,\"answer\":\"Block orders allocate pro rata. It worked well for NORTHGATE   BANK.\"}"),
                "asha.rao");
        assertThat(l.get("flags").toString()).contains("name");
        assertThat(l.at("/actions/approve/reason").asText()).isEqualTo("Remove the other client's name first.");
    }

    @Test
    void raisingTheFitBackClearsTheDowngrade() throws Exception {
        ok(put(BID + "/lines/A.31").contentType(MediaType.APPLICATION_JSON).content(
                "{\"version\":1,\"fit\":\"Configure\",\"downgradeReason\":\"Configuration covers it.\"}"), "asha.rao");
        JsonNode l = ok(put(BID + "/lines/A.31").contentType(MediaType.APPLICATION_JSON)
                .content("{\"version\":2,\"fit\":\"Partner\"}"), "asha.rao");
        assertThat(l.get("flags").toString()).doesNotContain("downgrade").contains("partner");
        assertThat(l.has("downgradeReason")).isFalse();
    }

    @Test
    void demoSignInGivesOneRefusalForEveryReason() throws Exception {
        MvcResult r = mvc.perform(post("/api/ds/v1/session/actions/demo-sign-in")
                .contentType(MediaType.APPLICATION_JSON).content("{\"login\":\"nobody.here\"}")).andReturn();
        assertThat(r.getResponse().getStatus()).isEqualTo(401);
        assertThat(json.readTree(r.getResponse().getContentAsString()).get("detail").asText())
                .isEqualTo("That demo person cannot sign in.");
    }

    @Test
    void auditTrailIsInsertOnly() {
        jdbc.sql("INSERT INTO DS_AUD_EVENT (ACTOR_LOGIN, ACTOR_KIND, ACTION, ENTITY_TYPE, ENTITY_ID, DETAIL_JSON) "
                + "VALUES ('test', 'SYSTEM', 'test.row', 'test', '1', '{}')").update();
        assertThatThrownBy(() -> jdbc.sql("UPDATE DS_AUD_EVENT SET ACTION = 'x'").update()).isInstanceOf(Exception.class);
        assertThatThrownBy(() -> jdbc.sql("DELETE FROM DS_AUD_EVENT").update()).isInstanceOf(Exception.class);
    }

    @Test
    void sessionListsOnlyTheScreensOfTheRole() throws Exception {
        JsonNode s = ok(get("/api/ds/v1/session"), "sam.okafor");
        assertThat(s.get("roles").toString()).isEqualTo("[\"SEL\"]");
        assertThat(s.get("screens").toString()).contains("DS-BID-01").doesNotContain("DS-BID-04");
    }

    // ------------------------------------------------------------------ helpers

    /** A security officer (CFG_APPROVE) for the setting tests, unless the seed already has one. */
    private void addSecurityOfficer() {
        if (count("SELECT COUNT(*) FROM DS_IAM_USER WHERE LOGIN = 'riya.shah'") > 0) {
            return;
        }
        jdbc.sql("INSERT INTO DS_IAM_USER (LOGIN, DISPLAY_NAME, JOB_TITLE, SOURCE, CREATED_BY) "
                + "VALUES ('riya.shah', 'Riya Shah', 'Security officer', 'DEMO', 'TEST')").update();
        jdbc.sql("INSERT INTO DS_IAM_ROLE_GRANT (USER_ID, ROLE_CODE, SCOPE_TYPE, GRANTED_BY, CREATED_BY) "
                + "SELECT USER_ID, 'SEC', 'GLOBAL', 'TEST', 'TEST' FROM DS_IAM_USER WHERE LOGIN = 'riya.shah'").update();
    }

    private String token(String login) throws Exception {
        if (!tokens.containsKey(login)) {
            MvcResult r = mvc.perform(post("/api/ds/v1/session/actions/demo-sign-in")
                    .contentType(MediaType.APPLICATION_JSON).content("{\"login\":\"" + login + "\"}")).andReturn();
            assertThat(r.getResponse().getStatus()).as("demo sign-in for " + login).isEqualTo(200);
            tokens.put(login, json.readTree(r.getResponse().getContentAsString()).get("token").asText());
        }
        return tokens.get(login);
    }

    private JsonNode ok(MockHttpServletRequestBuilder req, String login) throws Exception {
        MvcResult r = mvc.perform(req.header("Authorization", "Bearer " + token(login))).andReturn();
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(200);
        return json.readTree(r.getResponse().getContentAsString());
    }

    private JsonNode fail(MockHttpServletRequestBuilder req, String login, int status) throws Exception {
        MvcResult r = mvc.perform(req.header("Authorization", "Bearer " + token(login))).andReturn();
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(status);
        return json.readTree(r.getResponse().getContentAsString());
    }

    private static String code(JsonNode problem) {
        return problem.at("/errors/0/code").asText();
    }

    private static java.util.Set<String> fields(JsonNode line) {
        java.util.Set<String> keys = new java.util.TreeSet<>();
        line.fieldNames().forEachRemaining(keys::add);
        line.get("access").fieldNames().forEachRemaining(k -> keys.add("access." + k + "=" + line.at("/access/" + k).asText()));
        return keys;
    }

    private int count(String sql) {
        return jdbc.sql(sql).query(Integer.class).single();
    }
}
