package com.intellect.dealstudio.library;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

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
 * The knowledge library end to end on H2, on the demo business date 11 Jan 2027: the answer library (DS-KNW-06) with
 * its approval, review and stale rule, the workbench lookup, promotion of bid answers with the name scrub (DS-KNW-13),
 * and the proof library with legal review and the expiry rule (DS-KNW-07). Each test rolls back.
 */
@SpringBootTest(properties = {"dealstudio.jobs.enabled=false", "dealstudio.business-date=2027-01-11"})
@AutoConfigureMockMvc
@Transactional
class LibraryApiTest {

    static final String LIB = "/api/ds/v1/library";
    static final String CED = "grace.lindqvist";
    static final String TEC = "li.wei";
    static final String FNL = "asha.rao";
    static final String PLP = "samuel.osei";
    static final String LEG = "clara.novak";
    static final String SEL = "sam.okafor";
    private final Map<String, String> tokens = new HashMap<>();

    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper json;
    @Autowired
    JdbcClient jdbc;

    // ================================================================== answers: reading

    @Test
    void editorSeesEveryAnswerWithStaleOnesCounted() throws Exception {
        JsonNode r = ok(get(LIB + "/answers"), CED);
        assertThat(r.at("/counts/all").asInt()).isEqualTo(14);
        assertThat(r.at("/counts/stale").asInt()).isEqualTo(3);
        assertThat(r.at("/counts/in_review").asInt()).isEqualTo(2);
        assertThat(r.at("/counts/draft").asInt()).isEqualTo(2);
        assertThat(r.at("/counts/retired").asInt()).isEqualTo(1);
        assertThat(refs(r)).doesNotContain("ANS-0016", "ANS-0009");
        assertThat(r.at("/create/ok").asBoolean()).isTrue();
        assertThat(r.at("/create/kind").asText()).isEqualTo("STANDARD");
        JsonNode stale = item(r, "ANS-0004");
        assertThat(stale.get("stale").asBoolean()).isTrue();
        assertThat(stale.at("/actions/use/ok").asBoolean()).isFalse();
        assertThat(stale.at("/actions/review/ok").asBoolean()).isTrue();
        assertThat(stale.at("/access/answerText").asText()).isEqualTo("edit");
    }

    @Test
    void functionalLeadSeesApprovedAnswersOnlyAndReadsThem() throws Exception {
        JsonNode r = ok(get(LIB + "/answers"), FNL);
        assertThat(r.at("/counts/all").asInt()).isEqualTo(10);
        assertThat(refs(r)).doesNotContain("ANS-0006", "ANS-0007", "ANS-0013", "ANS-0014");
        JsonNode a = item(r, "ANS-0001");
        assertThat(a.at("/access/answerText").asText()).isEqualTo("read");
        assertThat(a.has("approvalNote")).isFalse();
        assertThat(a.at("/access/approvalNote").isMissingNode()).isTrue();
        assertThat(a.at("/actions/edit/ok").asBoolean()).isFalse();
        assertThat(a.at("/actions/use/ok").asBoolean()).isTrue();
        assertThat(r.at("/create/ok").asBoolean()).isFalse();
        fail(get(LIB + "/answers/ANS-0007"), FNL, 404);
    }

    @Test
    void searchNeedsEveryWordAndRanksTheQuestionFirst() throws Exception {
        JsonNode r = ok(get(LIB + "/answers").param("q", "joint onboarding"), CED);
        assertThat(refs(r)).containsExactly("ANS-0001");
        assertThat(ok(get(LIB + "/answers").param("q", "statements").param("status", "stale"), CED).get("total").asInt()).isEqualTo(1);
        JsonNode none = ok(get(LIB + "/answers").param("q", "quantum ledger"), CED);
        assertThat(none.get("total").asInt()).isZero();
        assertThat(code(fail(get(LIB + "/answers").param("status", "lost"), CED, 422))).isEqualTo("VAL-RANGE");
    }

    @Test
    void screenAndScopeAreChecked() throws Exception {
        assertThat(code(fail(get(LIB + "/answers"), "tom.hale", 403))).isEqualTo("ACCESS-NO-PERMISSION");
        // The lending functional lead reads only the lending line's answers.
        JsonNode r = ok(get(LIB + "/answers"), "noor.haddad");
        assertThat(refs(r)).containsExactly("ANS-0016");
        assertThat(code(fail(get(LIB + "/answers/ANS-0001"), "noor.haddad", 403))).isEqualTo("ACCESS-OUT-OF-SCOPE");
    }

    // ================================================================== answers: the workflow

    @Test
    void draftGoesForApprovalAndIsApprovedAsCanonical() throws Exception {
        JsonNode created = created(post(LIB + "/answers"), CED, Map.of("topic", "Reporting and statements",
                "question", "Can clients download statements as CSV?",
                "answerText", "Clients download any statement as a PDF or a CSV file from the client portal.",
                "source", Map.of("text", "Product guide R26.3, Reporting, exports", "release", "R26.3")));
        String ref = created.get("ref").asText();
        assertThat(created.get("status").asText()).isEqualTo("DRAFT");
        assertThat(created.get("kind").asText()).isEqualTo("STANDARD");
        assertThat(created.at("/owner/login").asText()).isEqualTo(CED);
        assertThat(created.get("reviewDate").asText()).isEqualTo("2028-01-11");
        JsonNode sent = ok(post(LIB + "/answers/" + ref + "/actions/submit").header("If-Match", "\"1\""), CED);
        assertThat(sent.get("status").asText()).isEqualTo("IN_REVIEW");
        // The editor cannot approve; the approver can.
        assertThat(code(fail(post(LIB + "/answers/" + ref + "/actions/approve").header("If-Match", "\"2\""), CED, 403)))
                .isEqualTo("ACCESS-NO-PERMISSION");
        JsonNode approved = ok(post(LIB + "/answers/" + ref + "/actions/approve").header("If-Match", "\"2\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Clear and sourced.\"}"), PLP);
        assertThat(approved.get("status").asText()).isEqualTo("APPROVED");
        assertThat(approved.at("/approvedBy/login").asText()).isEqualTo(PLP);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'answer.approved' AND AGGREGATE_ID = '" + ref + "'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ENTITY_ID = '" + ref + "'")).isEqualTo(3);
        // Changing the wording of an approved answer takes the approval away.
        JsonNode edited = ok(put(LIB + "/answers/" + ref).header("If-Match", "\"3\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"answerText\":\"Clients download any statement as PDF, CSV or Excel.\"}"), CED);
        assertThat(edited.get("status").asText()).isEqualTo("DRAFT");
        assertThat(edited.has("approvedBy")).isFalse();
    }

    @Test
    void approverReturnsWithANoteAndTheNameCheckBlocks() throws Exception {
        JsonNode r = fail(post(LIB + "/answers/ANS-0006/actions/return").header("If-Match", "\"1\""), PLP, 422);
        assertThat(code(r)).isEqualTo("VAL-REQ");
        JsonNode back = ok(post(LIB + "/answers/ANS-0006/actions/return").header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Name the relief methods we support.\"}"), PLP);
        assertThat(back.get("status").asText()).isEqualTo("DRAFT");
        assertThat(back.get("approvalNote").asText()).startsWith("Name the relief");
        // A client name in the wording stops it going for approval.
        ok(put(LIB + "/answers/ANS-0006").header("If-Match", "\"2\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"answerText\":\"As at Northgate, holdings are kept at tax-lot level.\"}"), CED);
        JsonNode named = fail(post(LIB + "/answers/ANS-0006/actions/submit").header("If-Match", "\"3\""), CED, 422);
        assertThat(code(named)).isEqualTo("LIBRARY-NAME-FOUND");
        assertThat(named.get("detail").asText()).contains("Northgate");
    }

    @Test
    void staleAnswerCannotBeUsedUntilItsOwnerReviewsIt() throws Exception {
        JsonNode refused = fail(post(LIB + "/answers/ANS-0011/actions/use").contentType(MediaType.APPLICATION_JSON)
                .content("{\"bidRef\":\"BID-2027-001\",\"lineRef\":\"F.08\"}"), FNL, 409);
        assertThat(code(refused)).isEqualTo("LIBRARY-STALE");
        // A content editor cannot review a security answer; its owner can.
        assertThat(code(fail(post(LIB + "/answers/ANS-0011/actions/review").header("If-Match", "\"1\""), CED, 403))).isEqualTo("LIBRARY-OWNER");
        JsonNode reviewed = ok(post(LIB + "/answers/ANS-0011/actions/review").header("If-Match", "\"1\""), TEC);
        assertThat(reviewed.get("stale").asBoolean()).isFalse();
        assertThat(reviewed.get("reviewDate").asText()).isEqualTo("2027-07-11");
        JsonNode used = ok(post(LIB + "/answers/ANS-0011/actions/use").contentType(MediaType.APPLICATION_JSON)
                .content("{\"bidRef\":\"BID-2027-001\",\"lineRef\":\"F.08\"}"), FNL);
        assertThat(used.get("useCount").asInt()).isEqualTo(20);
    }

    @Test
    void securityAnswersBelongToTheirOwner() throws Exception {
        JsonNode a = ok(get(LIB + "/answers/ANS-0010"), CED);
        assertThat(a.at("/access/answerText").asText()).isEqualTo("read");
        assertThat(a.at("/access/owner").asText()).isEqualTo("edit");
        JsonNode r = fail(put(LIB + "/answers/ANS-0010").header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"answerText\":\"Changed by the editor.\"}"), CED, 403);
        assertThat(code(r)).isEqualTo("FIELD-READ-ONLY");
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'field.write.refused' AND ENTITY_ID = 'ANS-0010'")).isEqualTo(1);
        // The technical lead writes security answers, and is their owner.
        JsonNode created = created(post(LIB + "/answers"), TEC, Map.of("topic", "Resilience",
                "question", "What is your recovery time objective?", "answerText", "Four hours for the core platform."));
        assertThat(created.get("kind").asText()).isEqualTo("SECURITY");
        assertThat(created.get("reviewDate").asText()).isEqualTo("2027-07-11");
        assertThat(code(fail(put(LIB + "/answers/" + created.get("ref").asText()).header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"kind\":\"STANDARD\"}"), TEC, 403))).isEqualTo("FIELD-READ-ONLY");
    }

    @Test
    void staleVersionAndIdempotencyAreHonoured() throws Exception {
        assertThat(code(fail(put(LIB + "/answers/ANS-0007").header("If-Match", "\"9\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"topic\":\"Suitability and ESG\"}"), CED, 412))).isEqualTo("VERSION-STALE");
        String body = "{\"topic\":\"Fees\",\"question\":\"Do you charge exit fees?\",\"answerText\":\"No exit fees are charged by the platform.\"}";
        String key = UUID.randomUUID().toString();
        MvcResult first = raw(post(LIB + "/answers").header("Idempotency-Key", key).contentType(MediaType.APPLICATION_JSON).content(body), CED);
        MvcResult again = raw(post(LIB + "/answers").header("Idempotency-Key", key).contentType(MediaType.APPLICATION_JSON).content(body), CED);
        assertThat(first.getResponse().getStatus()).isEqualTo(201);
        assertThat(again.getResponse().getStatus()).isEqualTo(201);
        assertThat(again.getResponse().getHeader("Idempotent-Replayed")).isEqualTo("true");
        assertThat(json.readTree(again.getResponse().getContentAsString()).get("ref").asText())
                .isEqualTo(json.readTree(first.getResponse().getContentAsString()).get("ref").asText());
        MvcResult other = raw(post(LIB + "/answers").header("Idempotency-Key", key).contentType(MediaType.APPLICATION_JSON)
                .content(body.replace("exit", "entry")), CED);
        assertThat(other.getResponse().getStatus()).isEqualTo(422);
        MvcResult missing = raw(post(LIB + "/answers").contentType(MediaType.APPLICATION_JSON).content(body), CED);
        assertThat(missing.getResponse().getStatus()).isEqualTo(400);
    }

    @Test
    void workbenchFindsApprovedAnswersForALine() throws Exception {
        JsonNode r = ok(get(LIB + "/answers/search").param("bidRef", "BID-2027-001").param("lineRef", "F.08"), TEC);
        assertThat(r.at("/items/0/ref").asText()).isEqualTo("ANS-0011");
        assertThat(r.at("/items/0/stale").asBoolean()).isTrue();
        assertThat(r.at("/items/0/usable/ok").asBoolean()).isFalse();
        JsonNode q = ok(get(LIB + "/answers/search").param("q", "FIX broker routing partial fills"), FNL);
        assertThat(q.at("/items/0/ref").asText()).isEqualTo("ANS-0003");
        assertThat(q.at("/items/0/usable/ok").asBoolean()).isTrue();
        // Only approved answers are offered.
        JsonNode drafts = ok(get(LIB + "/answers/search").param("q", "tax-lot"), FNL);
        assertThat(drafts.get("items")).isEmpty();
        assertThat(code(fail(get(LIB + "/answers/search"), FNL, 422))).isEqualTo("VAL-REQ");
    }

    // ================================================================== promotion

    @Test
    void editorPromotesAnApprovedBidAnswerAfterTheScrub() throws Exception {
        JsonNode c = ok(get(LIB + "/promotions/candidates"), CED);
        assertThat(candidateRefs(c)).containsExactly("BID-2027-001/C.05", "BID-2027-001/D.03", "BID-2027-001/E.12", "BID-2027-001/F.03");
        JsonNode d03 = c.at("/items/1");
        assertThat(d03.at("/access/wording").asText()).isEqualTo("edit");
        assertThat(d03.at("/suggested/source/text").asText()).startsWith("Bid BID-2027-001, line D.03");
        // A name left in the wording is refused.
        Map<String, Object> body = new HashMap<>(Map.of("bidRef", "BID-2027-001", "lineRef", "D.03",
                "question", "Do you produce quarterly statements?", "owner", CED,
                "wording", "Quarterly statements for Ashcombe & Hale are produced as PDFs."));
        JsonNode named = fail(withBody(post(LIB + "/promotions"), body), CED, 422);
        assertThat(code(named)).isEqualTo("LIBRARY-NAME-FOUND");
        assertThat(named.get("detail").asText()).contains("Ashcombe & Hale Private Bank");
        body.put("wording", "Quarterly statements are produced as PDFs with holdings, transactions, fees and performance.");
        JsonNode p = created(post(LIB + "/promotions"), CED, body);
        assertThat(p.at("/promotion/answerStatus").asText()).isEqualTo("IN_REVIEW");
        assertThat(p.at("/answer/status").asText()).isEqualTo("IN_REVIEW");
        assertThat(p.at("/answer/promotedFrom/lineRef").asText()).isEqualTo("D.03");
        assertThat(candidateRefs(ok(get(LIB + "/promotions/candidates"), CED))).doesNotContain("BID-2027-001/D.03");
        assertThat(code(fail(withBody(post(LIB + "/promotions"), body), CED, 409))).isEqualTo("LIBRARY-PROMOTED");
        // The functional lead who wrote it sees it promoted.
        JsonNode mine = ok(get(LIB + "/promotions"), FNL);
        assertThat(mine.get("scope").asText()).isEqualTo("mine");
        assertThat(mine.get("total").asInt()).isEqualTo(2);
        assertThat(candidateRefs(mine)).containsExactlyInAnyOrder("BID-2027-001/A.19", "BID-2027-001/D.03");
        assertThat(mine.at("/items/0/access/wording").isMissingNode()).isTrue();
    }

    @Test
    void onlyApprovedLinesArePromotedAndOnlyByEditors() throws Exception {
        Map<String, Object> body = Map.of("bidRef", "BID-2027-001", "lineRef", "A.07", "question", "Joint onboarding?",
                "wording", "Joint clients onboard digitally.", "owner", CED);
        assertThat(code(fail(withBody(post(LIB + "/promotions"), body), CED, 409))).isEqualTo("LIBRARY-STATE");
        assertThat(code(fail(withBody(post(LIB + "/promotions"), body), FNL, 403))).isEqualTo("ACCESS-NO-PERMISSION");
        assertThat(code(fail(get(LIB + "/promotions/candidates"), FNL, 403))).isEqualTo("ACCESS-NO-PERMISSION");
        assertThat(code(fail(get(LIB + "/promotions"), PLP, 403))).isEqualTo("ACCESS-SCREEN");
    }

    @Test
    void nameCheckFindsShortNamesAndScrubs() {
        List<String> known = List.of("Northgate Mutual Bank", "Ashcombe & Hale Private Bank");
        assertThat(NameCheck.find("Northgate runs this daily.", known)).containsExactly("Northgate Mutual Bank");
        assertThat(NameCheck.find("Northgateway is a product.", known)).isEmpty();
        assertThat(NameCheck.scrub("Ashcombe & Hale Private Bank sees it. For Ashcombe  &  Hale it runs daily.", known))
                .isEqualTo("The bank sees it. For the bank it runs daily.");
    }

    // ================================================================== proof

    @Test
    void sellerSeesOnlyUsableProofAndExpiredProofCannotBePicked() throws Exception {
        JsonNode r = ok(get(LIB + "/proof"), SEL);
        assertThat(refs(r)).containsExactlyInAnyOrder("PRF-0001", "PRF-0003");
        assertThat(item(r, "PRF-0001").at("/actions/pick/ok").asBoolean()).isTrue();
        fail(get(LIB + "/proof/PRF-0004"), SEL, 404);
        JsonNode picked = ok(withBody(post(LIB + "/proof/PRF-0001/actions/pick"), Map.of("usedFor", "OPP-2027-004")), SEL);
        assertThat(picked.get("useCount").asInt()).isEqualTo(1);
        // The editor sees the expired one, and it can never be picked.
        JsonNode all = ok(get(LIB + "/proof"), CED);
        assertThat(all.at("/counts/expired").asInt()).isEqualTo(1);
        assertThat(item(all, "PRF-0004").get("state").asText()).isEqualTo("expired");
        assertThat(code(fail(withBody(post(LIB + "/proof/PRF-0004/actions/pick"), Map.of("usedFor", "x")), CED, 403)))
                .isEqualTo("ACCESS-NO-PERMISSION");
    }

    @Test
    void proofGoesThroughLegalAndAChangeSendsItBack() throws Exception {
        JsonNode p = created(post(LIB + "/proof"), CED, Map.of("kind", "CASE_STUDY", "title", "Adviser reviews in half the time",
                "summary", "Client reviews prepared in half the time for 200 advisers.", "client", "Pellam Bank",
                "useUntil", "2027-12-31"));
        String ref = p.get("ref").asText();
        JsonNode noConsent = fail(post(LIB + "/proof/" + ref + "/actions/send-to-legal").header("If-Match", "\"1\""), CED, 422);
        assertThat(code(noConsent)).isEqualTo("VAL-REQ");
        ok(put(LIB + "/proof/" + ref).header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"consent\":\"Named in proposals and deal rooms until the end of 2027.\"}"), CED);
        assertThat(ok(post(LIB + "/proof/" + ref + "/actions/send-to-legal").header("If-Match", "\"2\""), CED).get("state").asText())
                .isEqualTo("with_legal");
        assertThat(code(fail(post(LIB + "/proof/" + ref + "/actions/confirm").header("If-Match", "\"3\""), CED, 403))).isEqualTo("ACCESS-NO-PERMISSION");
        JsonNode confirmed = ok(post(LIB + "/proof/" + ref + "/actions/confirm").header("If-Match", "\"3\""), LEG);
        assertThat(confirmed.get("state").asText()).isEqualTo("usable");
        assertThat(confirmed.at("/legalBy/login").asText()).isEqualTo(LEG);
        // Moving the date after legal confirmed it sends it back to draft.
        JsonNode moved = ok(put(LIB + "/proof/" + ref).header("If-Match", "\"4\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"useUntil\":\"2028-06-30\"}"), CED);
        assertThat(moved.get("state").asText()).isEqualTo("draft");
        // Legal declines with a note.
        ok(post(LIB + "/proof/" + ref + "/actions/send-to-legal").header("If-Match", "\"5\""), CED);
        assertThat(code(fail(post(LIB + "/proof/" + ref + "/actions/decline").header("If-Match", "\"6\""), LEG, 422))).isEqualTo("VAL-REQ");
        JsonNode declined = ok(withBody(post(LIB + "/proof/" + ref + "/actions/decline").header("If-Match", "\"6\""),
                Map.of("note", "The consent ends in 2027.")), LEG);
        assertThat(declined.get("state").asText()).isEqualTo("not_covered");
        assertThat(declined.at("/access/legalNote").asText()).isEqualTo("edit");
    }

    @Test
    void legalSeesTheQueueAndCannotEditTheProof() throws Exception {
        JsonNode r = ok(get(LIB + "/proof").param("state", "with_legal"), LEG);
        assertThat(refs(r)).containsExactly("PRF-0006");
        assertThat(item(r, "PRF-0006").at("/actions/confirm/ok").asBoolean()).isTrue();
        assertThat(code(fail(put(LIB + "/proof/PRF-0006").header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"x\"}"), LEG, 403))).isEqualTo("ACCESS-NO-PERMISSION");
    }

    // ================================================================== helpers

    private static List<String> refs(JsonNode list) {
        List<String> out = new ArrayList<>();
        list.get("items").forEach(i -> out.add(i.get("ref").asText()));
        return out;
    }

    private static List<String> candidateRefs(JsonNode list) {
        List<String> out = new ArrayList<>();
        list.get("items").forEach(i -> out.add(i.get("bidRef").asText() + "/" + i.get("lineRef").asText()));
        return out;
    }

    private static JsonNode item(JsonNode list, String ref) {
        for (JsonNode i : list.get("items")) {
            if (i.get("ref").asText().equals(ref)) {
                return i;
            }
        }
        throw new AssertionError("no item " + ref);
    }

    private MockHttpServletRequestBuilder withBody(MockHttpServletRequestBuilder req, Map<String, Object> body) throws Exception {
        return req.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body))
                .header("Idempotency-Key", UUID.randomUUID().toString());
    }

    private JsonNode created(MockHttpServletRequestBuilder req, String login, Map<String, Object> body) throws Exception {
        MvcResult r = raw(withBody(req, body), login);
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(201);
        return json.readTree(r.getResponse().getContentAsString());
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

    private MvcResult raw(MockHttpServletRequestBuilder req, String login) throws Exception {
        return mvc.perform(req.header("Authorization", "Bearer " + token(login))).andReturn();
    }

    private JsonNode ok(MockHttpServletRequestBuilder req, String login) throws Exception {
        MvcResult r = raw(req, login);
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(200);
        return json.readTree(r.getResponse().getContentAsString());
    }

    private JsonNode fail(MockHttpServletRequestBuilder req, String login, int status) throws Exception {
        MvcResult r = raw(req, login);
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(status);
        return json.readTree(r.getResponse().getContentAsString());
    }

    private static String code(JsonNode problem) {
        return problem.at("/errors/0/code").asText();
    }

    private int count(String sql) {
        return jdbc.sql(sql).query(Integer.class).single();
    }
}
