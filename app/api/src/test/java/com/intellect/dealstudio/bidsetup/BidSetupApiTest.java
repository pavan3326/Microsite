package com.intellect.dealstudio.bidsetup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.apache.poi.hssf.usermodel.HSSFWorkbook;
import org.apache.poi.ss.usermodel.Sheet;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Bid set-up, RFP import and scale mapping end to end on H2 with the demo data: the three access checks, the screen
 * and field policy, every refusal, audit and outbox. Each test rolls back.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class BidSetupApiTest {

    static final String API = "/api/ds/v1";
    static final Path XLSX = Path.of("..", "db", "demo-files", "sample_rfp_harrowgate_pryce.xlsx");
    static final Path CSV = Path.of("..", "db", "demo-files", "sample_rfp_harrowgate_pryce.csv");
    static final String XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    private final Map<String, String> tokens = new HashMap<>();

    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper json;
    @Autowired
    JdbcClient jdbc;

    // ------------------------------------------------------------------ options and people

    @Test
    void bidManagerSeesOpportunitiesInScopeTemplatesAndLibraryScales() throws Exception {
        JsonNode o = ok(get(API + "/bid-setup/options"), "tom.hale");
        List<String> opps = texts(o.get("opportunities"), "ref");
        assertThat(opps).contains("OPP-2027-011", "OPP-2027-015", "OPP-2027-004").doesNotContain("OPP-2027-021");
        assertThat(find(o.get("opportunities"), "ref", "OPP-2027-004").get("bidRef").asText()).isEqualTo("BID-2027-001");
        assertThat(texts(o.get("templates"), "code")).containsExactly("WEALTH_PLATFORM_RFP", "SHORT_RFI", "SECURITY_QUESTIONNAIRE");
        assertThat(find(o.get("templates"), "code", "WEALTH_PLATFORM_RFP").get("sections")).hasSize(6);
        assertThat(texts(o.get("scales"), "code")).contains("DEMO_BANK_FIVE", "GULF_FOUR_POINT", "UK_ZERO_TO_THREE")
                .noneMatch(c -> c.startsWith("BID:"));
    }

    @Test
    void optionsAreRefusedToSomeoneWhoCannotSetUpBids() throws Exception {
        assertThat(code(fail(get(API + "/bid-setup/options"), "asha.rao", 403))).isEqualTo("ACCESS-NO-PERMISSION");
    }

    @Test
    void peopleAreTheHoldersOfEachRoleAtTheOpportunitysScope() throws Exception {
        JsonNode p = ok(get(API + "/bid-setup/opportunities/OPP-2027-011/people"), "tom.hale");
        assertThat(texts(p.get("sectionOwners"), "login"))
                .containsExactlyInAnyOrder("asha.rao", "li.wei", "daniel.mensah", "kenji.sato", "clara.novak")
                .doesNotContain("noor.haddad");
        assertThat(texts(p.get("productReviewers"), "login")).containsExactly("daniel.mensah");
        assertThat(texts(p.get("commercialReviewers"), "login")).containsExactly("sofia.costa");
        assertThat(texts(p.get("finalApprovers"), "login")).containsExactly("jordan.lee");
        assertThat(code(fail(get(API + "/bid-setup/opportunities/OPP-2027-021/people"), "tom.hale", 403)))
                .isEqualTo("ACCESS-OUT-OF-SCOPE");
        assertThat(code(fail(get(API + "/bid-setup/opportunities/OPP-9999/people"), "tom.hale", 404))).isEqualTo("NOT-FOUND");
    }

    // ------------------------------------------------------------------ create

    @Test
    void createsABidFromTheTemplateWithItsOwnScaleTeamAuditAndEvent() throws Exception {
        int events = count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'bid.created'");
        JsonNode b = created(newBid("OPP-2027-011"));
        String bid = b.get("ref").asText();
        assertThat(bid).startsWith("BID-2027-");
        assertThat(b.get("account").asText()).isEqualTo("Harrowgate & Pryce Wealth");
        assertThat(b.get("dueAt").asText()).isEqualTo("2027-02-26T17:00:00Z");
        assertThat(b.get("timeZone").asText()).isEqualTo("Europe/London");
        assertThat(b.get("dueTime").asText()).isEqualTo("17:00");
        assertThat(b.at("/trackerTemplate/code").asText()).isEqualTo("WEALTH_PLATFORM_RFP");
        assertThat(b.at("/scale/own").asBoolean()).isTrue();
        assertThat(b.get("sections")).hasSize(6);
        assertThat(b.at("/sections/4/sectionOwner/login").asText()).isEqualTo("li.wei");
        assertThat(b.at("/signOff/finalApprover/login").asText()).isEqualTo("jordan.lee");
        assertThat(b.get("importStatus").asText()).isEqualTo("none");
        assertThat(b.at("/access/dueAt").asText()).isEqualTo("edit");

        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'bid.created'")).isEqualTo(events + 1);
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'bid.created' AND ENTITY_ID = '" + bid + "'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_BID_TEAM t JOIN DS_BID_BID b ON b.BID_ID = t.BID_ID WHERE b.BID_REF = '" + bid + "'"))
                .isEqualTo(6); // tom, asha, daniel, li, sofia and jordan: daniel owns a section and reviews, counted once
    }

    @Test
    void commercialSetsTheBidsDayRateOnTheScaleAndOthersReadIt() throws Exception {
        // 10-Dec-2026: the day rate was read everywhere (line cost, submission exposure) and set nowhere.
        String bid = created(newBid("OPP-2027-011")).get("ref").asText();
        String path = API + "/bids/" + bid + "/scale-mapping";
        JsonNode m = ok(get(path), "sofia.costa");
        assertThat(m.at("/access/dayRate").asText()).isEqualTo("edit");
        assertThat(m.path("dayRate").isMissingNode() || m.get("dayRate").isNull()).isTrue(); // not set yet
        String v = "\"" + m.get("version").asText() + "\"";
        // checked before anything is written
        assertField(fail(put(path).header("If-Match", v).contentType(MediaType.APPLICATION_JSON)
                .content("{\"dayRate\":{\"amount\":0,\"currency\":\"USD\"}}"), "sofia.costa", 422), "VAL-RANGE", "dayRate.amount");
        assertField(fail(put(path).header("If-Match", v).contentType(MediaType.APPLICATION_JSON)
                .content("{\"dayRate\":{\"amount\":950,\"currency\":\"US\"}}"), "sofia.costa", 422), "VAL-FMT", "dayRate.currency");
        // the functional lead reads the rate but may not set it
        assertThat(ok(get(path), "asha.rao").at("/access/dayRate").asText()).isEqualTo("read");
        fail(put(path).header("If-Match", v).contentType(MediaType.APPLICATION_JSON)
                .content("{\"dayRate\":{\"amount\":950,\"currency\":\"USD\"}}"), "asha.rao", 403);
        JsonNode saved = ok(put(path).header("If-Match", v).contentType(MediaType.APPLICATION_JSON)
                .content("{\"dayRate\":{\"amount\":950.5,\"currency\":\"usd\"}}"), "sofia.costa");
        assertThat(saved.at("/dayRate/amount").decimalValue()).isEqualByComparingTo("950.5");
        assertThat(saved.at("/dayRate/currency").asText()).isEqualTo("USD");
        // a rate alone never copies the library scale
        assertThat(saved.get("own").asBoolean()).isEqualTo(m.get("own").asBoolean());
        assertThat(count("SELECT COUNT(*) FROM DS_BID_BID WHERE BID_REF = '" + bid + "' AND DAY_RATE = 950.5 AND DAY_RATE_CCY = 'USD'"))
                .isEqualTo(1);
        assertThat(ok(get(path), "tom.hale").at("/dayRate/currency").asText()).isEqualTo("USD");
    }

    @Test
    void theSalesLeadWorkingTheOpportunityJoinsTheNewBidsTeam() throws Exception {
        // 10-Dec-2026 write sweep: the sales lead reads the bid but was never on its team (ACCESS-NOT-ON-TEAM).
        jdbc.sql("DELETE FROM DS_WF_TEAM WHERE RESOURCE_ID = 'OPP-2027-011'").update();
        jdbc.sql("DELETE FROM DS_WF_RESOURCE WHERE RESOURCE_ID = 'OPP-2027-011'").update();
        jdbc.sql("INSERT INTO DS_WF_RESOURCE (RESOURCE_ID, BU_CODE, PRODUCT_LINE, REGION_CODE, OPP_TYPE)"
                + " VALUES ('OPP-2027-011', 'WEALTH', 'EMACH_WEALTH', 'UK', 'NEW_LOGO')").update();
        jdbc.sql("INSERT INTO DS_WF_TEAM (RESOURCE_ID, USER_ID) SELECT 'OPP-2027-011', USER_ID FROM DS_IAM_USER"
                + " WHERE LOGIN IN ('sam.okafor', 'asha.rao')").update();
        String bid = created(newBid("OPP-2027-011")).get("ref").asText();
        String team = "SELECT COUNT(*) FROM DS_BID_TEAM t JOIN DS_BID_BID b ON b.BID_ID = t.BID_ID JOIN DS_IAM_USER u"
                + " ON u.USER_ID = t.USER_ID WHERE b.BID_REF = '" + bid + "' AND u.LOGIN = ";
        assertThat(count(team + "'sam.okafor' AND t.TEAM_ROLE = 'Sales lead'")).isEqualTo(1);
        // someone on the opportunity's team without the sales lead role is not added as one
        assertThat(count(team + "'asha.rao' AND t.TEAM_ROLE = 'Sales lead'")).isZero();
    }

    @Test
    void theBidsScaleIsACopySoTheLibraryIsUntouched() throws Exception {
        String bid = created(newBid("OPP-2027-011")).get("ref").asText();
        assertThat(count("SELECT COUNT(*) FROM DS_BID_RESPONSE_SCALE WHERE SCOPE_TYPE = 'BID' AND SCOPE_VALUE = '" + bid + "'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_BID_SCALE_CODE c JOIN DS_BID_RESPONSE_SCALE s ON s.SCALE_ID = c.SCALE_ID"
                + " WHERE s.SCALE_CODE = 'BID:" + bid + "'")).isEqualTo(4);
    }

    @Test
    void createRefusals() throws Exception {
        assertThat(code(createFail(newBid("OPP-2027-004"), "tom.hale", 409))).isEqualTo("BID-EXISTS");
        assertThat(code(createFail(newBid("OPP-2027-021"), "tom.hale", 403))).isEqualTo("ACCESS-OUT-OF-SCOPE");
        assertThat(code(createFail(newBid("OPP-2027-011"), "asha.rao", 403))).isEqualTo("ACCESS-NO-PERMISSION");
        assertThat(code(createFail(newBid("OPP-404"), "tom.hale", 422))).isEqualTo("VAL-UNKNOWN");

        Map<String, Object> b = newBid("OPP-2027-011");
        b.remove("dueTime");
        assertField(createFail(b, "tom.hale", 422), "VAL-REQ", "dueTime");
        b = newBid("OPP-2027-011");
        b.put("dueDate", "2026-01-05");
        assertField(createFail(b, "tom.hale", 422), "VAL-RANGE", "dueDate");
        b = newBid("OPP-2027-011");
        b.put("dueDate", "26/02/2027");
        assertField(createFail(b, "tom.hale", 422), "VAL-FMT", "dueDate");
        b = newBid("OPP-2027-011");
        b.put("timeZone", "Mars/Olympus");
        assertField(createFail(b, "tom.hale", 422), "VAL-RANGE", "timeZone");
        b = newBid("OPP-2027-011");
        b.put("template", "NONE");
        assertField(createFail(b, "tom.hale", 422), "VAL-UNKNOWN", "template");
        b = newBid("OPP-2027-011");
        b.put("productReviewer", "asha.rao");
        assertField(createFail(b, "tom.hale", 422), "VAL-RANGE", "productReviewer");
        b = newBid("OPP-2027-011");
        b.put("sections", List.of(Map.of("code", "A", "name", "Onboarding", "owner", "noor.haddad")));
        assertField(createFail(b, "tom.hale", 422), "VAL-RANGE", "sections[0].owner");
        b = newBid("OPP-2027-011");
        b.put("sections", List.of(Map.of("code", "A", "name", "One", "owner", "asha.rao"),
                Map.of("code", "a", "name", "Two", "owner", "li.wei")));
        assertField(createFail(b, "tom.hale", 422), "VAL-RANGE", "sections[1].code");
        b = newBid("OPP-2027-011");
        b.put("sections", List.of());
        assertField(createFail(b, "tom.hale", 422), "VAL-REQ", "sections");
    }

    @Test
    void dueTimeIsReadInTheBanksZone() throws Exception {
        Map<String, Object> b = newBid("OPP-2027-015");
        b.put("timeZone", "Asia/Dubai");
        b.put("scale", "GULF_FOUR_POINT");
        JsonNode bid = created(b);
        assertThat(bid.get("dueAt").asText()).isEqualTo("2027-02-26T13:00:00Z");
        assertThat(bid.get("dueTime").asText()).isEqualTo("17:00");
    }

    // ------------------------------------------------------------------ read and change the set-up

    @Test
    void readersSeeTheirFieldsOnlyAndOthersAreRefused() throws Exception {
        String bid = created(newBid("OPP-2027-011")).get("ref").asText();
        String ref = API + "/bids/" + bid + "/setup";
        JsonNode asha = ok(get(ref), "asha.rao");
        assertThat(asha.has("dueAt")).isTrue();
        assertThat(asha.has("trackerTemplate")).isFalse();
        assertThat(asha.has("account")).isFalse();
        assertThat(asha.at("/access/dueAt").asText()).isEqualTo("read");
        assertThat(asha.at("/signOff/finalApprover").isMissingNode()).isTrue();
        JsonNode sofia = ok(get(ref), "sofia.costa");
        assertThat(sofia.has("scale")).isTrue();
        assertThat(code(fail(get(ref), "sam.okafor", 403))).isEqualTo("ACCESS-NOT-ON-TEAM");
        assertThat(code(fail(get(API + "/bids/BID-2099-001/setup"), "tom.hale", 404))).isEqualTo("NOT-FOUND");
    }

    @Test
    void changingASectionOwnerMovesItsOpenLinesAndRaisesLineAssigned() throws Exception {
        String bid = importedBid();
        JsonNode s = ok(get(API + "/bids/" + bid + "/setup"), "tom.hale");
        int before = count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'line.assigned'");
        JsonNode after = ok(put(API + "/bids/" + bid + "/setup").header("If-Match", "\"" + s.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("sections", List.of(Map.of("code", "D", "owner", "kenji.sato"))))), "tom.hale");
        assertThat(after.at("/sections/3/sectionOwner/login").asText()).isEqualTo("kenji.sato");
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'line.assigned'")).isEqualTo(before + 9);
        assertThat(count("SELECT COUNT(*) FROM DS_BID_REQUIREMENT_LINE l JOIN DS_IAM_USER u ON u.USER_ID = l.OWNER_ID"
                + " JOIN DS_BID_BID b ON b.BID_ID = l.BID_ID WHERE b.BID_REF = '" + bid + "' AND u.LOGIN = 'kenji.sato'")).isEqualTo(9);
        // The old version is now stale; a line owner cannot change the set-up.
        JsonNode stale = fail(put(API + "/bids/" + bid + "/setup").header("If-Match", "\"" + s.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"finalApprover\":\"jordan.lee\"}"), "tom.hale", 412);
        assertThat(code(stale)).isEqualTo("VERSION-STALE");
        assertThat(code(fail(put(API + "/bids/" + bid + "/setup").header("If-Match", "\"9\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"finalApprover\":\"jordan.lee\"}"), "asha.rao", 403)))
                .isEqualTo("ACCESS-NO-PERMISSION");
    }

    @Test
    void sectionNamesAreSetAtCreateOnly() throws Exception {
        String bid = created(newBid("OPP-2027-011")).get("ref").asText();
        JsonNode s = ok(get(API + "/bids/" + bid + "/setup"), "tom.hale");
        JsonNode p = fail(put(API + "/bids/" + bid + "/setup").header("If-Match", "\"" + s.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sections\":[{\"code\":\"A\",\"name\":\"Onboarding\",\"owner\":\"asha.rao\"}]}"), "tom.hale", 422);
        assertThat(code(p)).isEqualTo("VAL-UNKNOWN");
    }

    @Test
    void aSignedOffBidRefusesEverySetUpWriteWithBidLocked() throws Exception {
        String bid = created(newBid("OPP-2027-011")).get("ref").asText();
        JsonNode s = ok(get(API + "/bids/" + bid + "/setup"), "tom.hale");
        JsonNode m = ok(get(API + "/bids/" + bid + "/scale-mapping"), "asha.rao");
        for (String status : List.of("SUBMITTED", "LOCKED")) {
            jdbc.sql("UPDATE DS_BID_BID SET STATUS = '" + status + "' WHERE BID_REF = '" + bid + "'").update();
            JsonNode p = fail(put(API + "/bids/" + bid + "/setup").header("If-Match", "\"" + s.get("version").asText() + "\"")
                    .contentType(MediaType.APPLICATION_JSON).content("{\"finalApprover\":\"jordan.lee\"}"), "tom.hale", 409);
            assertThat(code(p)).isEqualTo("BID-LOCKED");
            assertThat(code(upload(bid, xlsx(), "tom.hale", 409))).isEqualTo("BID-LOCKED");
            JsonNode q = fail(put(API + "/bids/" + bid + "/scale-mapping").header("If-Match", "\"" + m.get("version").asText() + "\"")
                    .contentType(MediaType.APPLICATION_JSON).content("{\"fits\":{\"Partner\":\"PC\"}}"), "asha.rao", 409);
            assertThat(code(q)).isEqualTo("BID-LOCKED");
            // Reading still works, and nothing was written.
            assertThat(ok(get(API + "/bids/" + bid + "/setup"), "tom.hale").get("status").asText()).isEqualTo(status.toLowerCase());
            assertThat(count("SELECT COUNT(*) FROM DS_BID_IMPORT i JOIN DS_BID_BID b ON b.BID_ID = i.BID_ID WHERE b.BID_REF = '"
                    + bid + "'")).isZero();
        }
    }

    @Test
    void responsesAreNotKeptSoEachPersonSeesTheirOwnFields() throws Exception {
        // The ETag is the version and is the same for everyone; the body differs by role. A browser that kept the bid
        // manager's copy would revalidate it for the next person, get 304 and show the wrong fields. So: never kept,
        // and varied by the caller for any shared cache.
        String path = API + "/bids/BID-2027-001/scale-mapping";
        MvcResult tom = mvc.perform(get(path).header("Authorization", "Bearer " + token("tom.hale"))).andReturn();
        assertThat(tom.getResponse().getHeader("Cache-Control")).isEqualTo("no-store");
        assertThat(tom.getResponse().getHeaders("Vary")).contains("Authorization");
        assertThat(tom.getResponse().getHeader("ETag")).isNotBlank();
        MvcResult sofia = mvc.perform(get(path).header("Authorization", "Bearer " + token("sofia.costa"))).andReturn();
        assertThat(json.readTree(tom.getResponse().getContentAsString()).at("/access/moneyRulePerCode").asText())
                .isEqualTo("read");
        assertThat(json.readTree(sofia.getResponse().getContentAsString()).at("/access/moneyRulePerCode").asText())
                .isEqualTo("edit");
        MvcResult plan = mvc.perform(get(API + "/bids/BID-2027-001/setup").header("Authorization", "Bearer " + token("tom.hale")))
                .andReturn();
        assertThat(plan.getResponse().getHeader("Cache-Control")).isEqualTo("no-store");
    }

    // ------------------------------------------------------------------ import

    @Test
    void uploadReadsTheSheetAndSuggestsTheColumns() throws Exception {
        String bid = created(newBid("OPP-2027-011")).get("ref").asText();
        JsonNode i = upload(bid, xlsx(), "tom.hale", 201);
        assertThat(i.get("status").asText()).isEqualTo("uploaded");
        assertThat(i.get("fileKind").asText()).isEqualTo("xlsx");
        assertThat(i.get("sheet").asText()).isEqualTo("Requirements");
        assertThat(i.get("headerRow").asInt()).isEqualTo(3);
        assertThat(i.at("/columns/0/header").asText()).isEqualTo("Req ID");
        assertThat(i.at("/mapping/reference").asInt()).isZero();
        assertThat(i.at("/mapping/section").asInt()).isEqualTo(1);
        assertThat(i.at("/mapping/requirement").asInt()).isEqualTo(2);
        assertThat(i.at("/mapping/priority").asInt()).isEqualTo(3);
        assertThat(i.get("preview")).hasSize(5);
        assertThat(i.has("rows")).isFalse();
        // The demo bids' committed imports (V160) are there too; this upload is the one waiting for its columns.
        assertThat(count("SELECT COUNT(*) FROM DS_BID_IMPORT WHERE FILE_SHA256 IS NOT NULL AND FILE_SIZE > 0 AND STATUS = 'UPLOADED'")).isEqualTo(1);
    }

    @Test
    void mapThenFixTheMisreadLinesThenCreateThem() throws Exception {
        String bid = created(newBid("OPP-2027-011")).get("ref").asText();
        JsonNode i = upload(bid, xlsx(), "tom.hale", 201);
        i = mapColumns(bid, i);
        assertThat(i.get("rows")).hasSize(58);
        assertThat(count(i.get("counts"), "B", "imported")).isEqualTo(10);
        assertThat(count(i.get("counts"), "E", "imported")).isEqualTo(11);
        JsonNode b06 = find(i.get("rows"), "ref", "B.06");
        assertThat(texts(b06.get("problems"))).contains("looksMerged");
        assertThat(b06.at("/suggestion/kind").asText()).isEqualTo("split");
        assertThat(b06.at("/suggestion/ref").asText()).isEqualTo("B.07");
        assertThat(i.get("blockers").asInt()).isEqualTo(1); // the E.08 continuation row has no reference

        // Commit is refused while a line needs fixing.
        assertThat(code(fail(commitReq(bid, i, false), "tom.hale", 422))).isEqualTo("IMPORT-ROWS-UNFIXED");

        i = putStep(bid, i, "counts", Map.of("counts", Map.of("A", 10, "B", 11, "C", 10, "D", 9, "E", 10, "F", 10)));
        i = splitSuggested(bid, i, "B.06");
        i = splitSuggested(bid, i, "D.04");
        i = splitSuggested(bid, i, "F.03");
        JsonNode cont = i.get("rows").get(indexOfNoRef(i.get("rows")));
        assertThat(cont.at("/suggestion/kind").asText()).isEqualTo("merge");
        i = postStep(bid, i, "rows/actions/merge", Map.of("rows", List.of(cont.at("/suggestion/with").asLong(), cont.get("id").asLong())));
        assertThat(i.get("rows")).hasSize(60);
        assertThat(i.get("blockers").asInt()).isZero();
        assertThat(texts(i.get("counts"), "status")).containsOnly("match");
        assertThat(find(i.get("rows"), "ref", "B.07").get("requirement").asText()).startsWith("The solution shall record a reason");
        assertThat(find(i.get("rows"), "ref", "E.08").get("origin").asText()).isEqualTo("merged");

        int assigned = count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'line.assigned'");
        JsonNode done = ok(commitReq(bid, i, false), "tom.hale");
        assertThat(done.get("status").asText()).isEqualTo("committed");
        assertThat(done.get("linesCreated").asInt()).isEqualTo(60);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'rfp.ingested' AND AGGREGATE_ID = '" + bid + "'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'line.assigned'")).isEqualTo(assigned + 60);

        // The workbench serves the new lines: drafted, each owned by its section's owner.
        JsonNode lines = ok(get(API + "/bids/" + bid + "/lines"), "asha.rao");
        assertThat(lines.get("total").asInt()).isEqualTo(60);
        JsonNode e01 = find(lines.get("items"), "ref", "E.01");
        assertThat(e01.get("status").asText()).isEqualTo("drafted");
        assertThat(e01.at("/owner/login").asText()).isEqualTo("li.wei");

        // Nothing changes after commit.
        assertThat(code(fail(commitReq(bid, done, false), "tom.hale", 409))).isEqualTo("IMPORT-STATE");
        assertThat(code(upload(bid, xlsx(), "tom.hale", 409))).isEqualTo("IMPORT-STATE");
    }

    @Test
    void countDifferencesNeedConfirmingBeforeCommit() throws Exception {
        String bid = created(newBid("OPP-2027-011")).get("ref").asText();
        JsonNode i = mapColumns(bid, upload(bid, csvFile(), "tom.hale", 201));
        assertThat(i.get("rows")).hasSize(58);
        JsonNode cont = i.get("rows").get(indexOfNoRef(i.get("rows")));
        i = postStep(bid, i, "rows/actions/merge", Map.of("rows", List.of(cont.at("/suggestion/with").asLong(), cont.get("id").asLong())));
        JsonNode p = fail(commitReq(bid, i, false), "tom.hale", 422);
        assertThat(code(p)).isEqualTo("IMPORT-COUNTS");
        JsonNode done = ok(commitReq(bid, i, true), "tom.hale");
        assertThat(done.get("linesCreated").asInt()).isEqualTo(57);
    }

    @Test
    void importedLinesArriveBandedAgainstTheApprovedAnswerLibrary() throws Exception {
        // Pin the review dates the bands depend on, so the test does not change with the calendar.
        String pin = "UPDATE DS_LIB_ANSWER SET REVIEW_DUE = DATE '2099-12-31' WHERE ANSWER_REF IN ('ANS-0001', 'ANS-0012')";
        jdbc.sql(pin).update();
        try {
            String bid = importedBid();
            JsonNode lines = ok(get(API + "/bids/" + bid + "/lines"), "asha.rao");

            // A.01 asks what library answer ANS-0001 answers, for the bid's release: a strong match, fit Standard.
            JsonNode a01 = find(lines.get("items"), "ref", "A.01");
            assertThat(a01.get("band").asText()).isEqualTo("strong");
            assertThat(a01.get("origin").asText()).isEqualTo("library");
            assertThat(a01.get("fit").asText()).isEqualTo("Standard");
            assertThat(a01.get("answer").asText()).startsWith("Yes. Individual and joint clients onboard digitally.");

            // F.03 also asks for seven-year retention, which ANS-0012 does not cover: the answer to read, fit left open.
            JsonNode f03 = find(lines.get("items"), "ref", "F.03");
            assertThat(f03.get("band").asText()).isEqualTo("check");
            assertThat(f03.get("origin").asText()).isEqualTo("library");
            assertThat(f03.has("fit") && !f03.get("fit").isNull()).isFalse();

            // Nothing in the library speaks to C.01: no source, left blank on purpose.
            JsonNode c01 = find(lines.get("items"), "ref", "C.01");
            assertThat(c01.get("band").asText()).isEqualTo("none");
            assertThat(c01.has("answer") && !c01.get("answer").asText().isBlank()).isFalse();

            assertThat(count("SELECT COUNT(*) FROM DS_BID_REQUIREMENT_LINE l JOIN DS_BID_BID b ON b.BID_ID = l.BID_ID"
                    + " WHERE b.BID_REF = '" + bid + "' AND l.BAND = 'STRONG' AND l.SOURCE_WHERE LIKE '%ANS-0001'")).isEqualTo(1);
            String detail = jdbc.sql("SELECT DETAIL_JSON FROM DS_AUD_EVENT WHERE ACTION = 'rfp.committed' AND ENTITY_ID LIKE :b"
                    + " ORDER BY AUDIT_ID DESC FETCH FIRST 1 ROWS ONLY").param("b", bid + "%").query(String.class).single();
            assertThat(detail).contains("libraryBands").contains("\"strong\"");
        } finally {
            jdbc.sql("UPDATE DS_LIB_ANSWER SET REVIEW_DUE = DATE '2027-09-30' WHERE ANSWER_REF = 'ANS-0001'").update();
            jdbc.sql("UPDATE DS_LIB_ANSWER SET REVIEW_DUE = DATE '2027-04-30' WHERE ANSWER_REF = 'ANS-0012'").update();
        }
    }

    @Test
    void importStepRefusals() throws Exception {
        String bid = created(newBid("OPP-2027-011")).get("ref").asText();
        assertThat(code(upload(bid, new MockMultipartFile("file", "rfp.txt", "text/plain", "x".getBytes()), "tom.hale", 415)))
                .isEqualTo("IMPORT-FILE-TYPE");
        assertThat(code(upload(bid, new MockMultipartFile("file", "rfp.xlsx", XLSX_TYPE, "Req ID,Text\n".getBytes()), "tom.hale", 422)))
                .isEqualTo("IMPORT-UNREADABLE");
        assertThat(code(upload(bid, new MockMultipartFile("file", "rfp.csv", "text/csv", new byte[0]), "tom.hale", 422)))
                .isEqualTo("VAL-REQ");
        assertThat(code(upload(bid, xlsx(), "asha.rao", 403))).isEqualTo("ACCESS-NO-PERMISSION");
        assertThat(code(upload("BID-2027-001", xlsx(), "tom.hale", 409))).isEqualTo("IMPORT-STATE");

        JsonNode i = upload(bid, xlsx(), "tom.hale", 201);
        String path = API + "/bids/" + bid + "/imports/" + i.get("id").asText();
        assertThat(code(fail(put(path + "/mapping").header("If-Match", "\"99\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"reference\":0,\"requirement\":2}"), "tom.hale", 412))).isEqualTo("VERSION-STALE");
        assertThat(code(fail(put(path + "/mapping").header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"reference\":0}"), "tom.hale", 422))).isEqualTo("VAL-REQ");
        assertThat(code(fail(put(path + "/mapping").header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"reference\":0,\"requirement\":0}"), "tom.hale", 422))).isEqualTo("VAL-RANGE");
        assertThat(code(fail(put(path + "/counts").header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"counts\":{\"A\":1}}"), "tom.hale", 409))).isEqualTo("IMPORT-STATE");
        i = mapColumns(bid, i);
        assertThat(code(fail(put(path + "/counts").header("If-Match", "\"" + i.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"counts\":{\"Z\":1}}"), "tom.hale", 422))).isEqualTo("VAL-UNKNOWN");
        JsonNode b06 = find(i.get("rows"), "ref", "B.06");
        assertThat(code(fail(post(path + "/rows/" + b06.get("id").asText() + "/actions/split")
                .header("If-Match", "\"" + i.get("version").asText() + "\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"parts\":[{\"text\":\"The solution shall run pre-trade compliance checks.\"},{\"ref\":\"B.07\",\"text\":\"Something new.\"}]}"),
                "tom.hale", 422))).isEqualTo("VAL-RANGE");
        assertThat(code(fail(post(path + "/rows/actions/merge").header("If-Match", "\"" + i.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"rows\":[1,3]}"), "tom.hale", 422))).isEqualTo("VAL-RANGE");
        // The functional lead reads the lines but cannot fix them.
        JsonNode asha = ok(get(API + "/bids/" + bid + "/imports/current"), "asha.rao");
        assertThat(asha.has("rows")).isTrue();
        assertThat(asha.has("fileName")).isFalse();
        assertThat(asha.has("columns")).isFalse();
        assertThat(code(fail(post(path + "/rows/actions/merge").header("If-Match", "\"" + i.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"rows\":[1,2]}"), "asha.rao", 403))).isEqualTo("ACCESS-NO-PERMISSION");
        // 10 Dec 2026: one part changes only the reference and keeps the bank's words; changed words are still refused.
        assertThat(code(fail(post(path + "/rows/" + b06.get("id").asText() + "/actions/split")
                .header("If-Match", "\"" + i.get("version").asText() + "\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"parts\":[{\"ref\":\"B.6A\",\"text\":\"Something else.\"}]}"), "tom.hale", 422))).isEqualTo("VAL-RANGE");
        String words = b06.get("requirement").asText();
        JsonNode renamed = postStep(bid, i, "rows/" + b06.get("id").asText() + "/actions/split",
                Map.of("parts", List.of(Map.of("ref", "B.6A", "text", words))));
        assertThat(find(renamed.get("rows"), "ref", "B.6A").get("requirement").asText()).isEqualTo(words);
        assertThat(renamed.get("rows").size()).isEqualTo(i.get("rows").size());
    }

    @Test
    void anOldExcelWorkbookIsReadToo() throws Exception {
        String bid = created(newBid("OPP-2027-011")).get("ref").asText();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (HSSFWorkbook wb = new HSSFWorkbook()) {
            Sheet s = wb.createSheet("RFP");
            String[][] rows = {{"Ref", "Section", "Requirement"}, {"A.01", "Client onboarding and KYC", "Onboard joint clients."},
                    {"E.01", "Integration and data", "Load prices daily."}};
            for (int r = 0; r < rows.length; r++) {
                var row = s.createRow(r);
                for (int c = 0; c < 3; c++) {
                    row.createCell(c).setCellValue(rows[r][c]);
                }
            }
            wb.write(out);
        }
        JsonNode i = upload(bid, new MockMultipartFile("file", "old.xls", "application/vnd.ms-excel", out.toByteArray()),
                "tom.hale", 201);
        assertThat(i.get("fileKind").asText()).isEqualTo("xls");
        i = putStep(bid, i, "mapping", Map.of("reference", 0, "section", 1, "requirement", 2));
        assertThat(i.get("rows")).hasSize(2);
        assertThat(i.at("/rows/1/sectionCode").asText()).isEqualTo("E");
    }

    // ------------------------------------------------------------------ scale mapping

    @Test
    void functionalLeadMapsFitsCommercialSetsMoneyRulesAndTheLibraryStaysPut() throws Exception {
        String path = API + "/bids/BID-2027-001/scale-mapping";
        JsonNode s = ok(get(path), "asha.rao");
        assertThat(s.get("own").asBoolean()).isFalse();
        assertThat(s.get("fits")).hasSize(6);
        assertThat(s.at("/access/bankCodeForEachOfOurFits").asText()).isEqualTo("edit");
        assertThat(s.at("/access/moneyRulePerCode").asText()).isEqualTo("read");

        Map<String, Object> fits = new LinkedHashMap<>(Map.of("Standard", "A", "Configure", "A", "Extend", "C",
                "Roadmap", "E", "Partner", "C", "Not supported", "N"));
        int events = count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'scale.published'");
        JsonNode after = ok(put(path).header("If-Match", "\"" + s.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("fits", fits))), "asha.rao");
        assertThat(after.get("own").asBoolean()).isTrue();
        assertThat(find(after.get("fits"), "fit", "Partner").get("code").asText()).isEqualTo("C");
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'scale.published'")).isEqualTo(events + 1);
        assertThat(count("""
                SELECT COUNT(*) FROM DS_BID_SCALE_FIT f JOIN DS_BID_RESPONSE_SCALE s ON s.SCALE_ID = f.SCALE_ID
                 WHERE s.SCALE_CODE = 'DEMO_BANK_FIVE' AND f.OUR_FIT = 'PARTNER' AND f.BANK_CODE = 'P'""")).isEqualTo(1);
        // The workbench reads the bid's mapping.
        assertThat(ok(get(API + "/bids/BID-2027-001/scale"), "asha.rao").at("/ourFit/Partner").asText()).isEqualTo("C");

        String v = "\"" + after.get("version").asText() + "\"";
        assertThat(code(fail(put(path).header("If-Match", v).contentType(MediaType.APPLICATION_JSON)
                .content("{\"moneyRules\":{\"E\":\"free\"}}"), "asha.rao", 403))).isEqualTo("FIELD-READ-ONLY");
        JsonNode money = ok(put(path).header("If-Match", v).contentType(MediaType.APPLICATION_JSON)
                .content("{\"moneyRules\":{\"E\":\"free\"}}"), "sofia.costa");
        assertThat(find(money.get("codes"), "code", "E").get("moneyRule").asText()).isEqualTo("free");
        assertThat(code(fail(put(path).header("If-Match", v).contentType(MediaType.APPLICATION_JSON)
                .content("{\"moneyRules\":{\"E\":\"none\"}}"), "sofia.costa", 412))).isEqualTo("VERSION-STALE");
        String v2 = "\"" + money.get("version").asText() + "\"";
        assertThat(code(fail(put(path).header("If-Match", v2).contentType(MediaType.APPLICATION_JSON)
                .content("{\"moneyRules\":{\"E\":\"maybe\"}}"), "sofia.costa", 422))).isEqualTo("VAL-RANGE");
        assertThat(code(fail(put(path).header("If-Match", v2).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fits\":{\"Standard\":\"A\"}}"), "asha.rao", 422))).isEqualTo("VAL-REQ");
        fits.put("Extend", "Q");
        assertThat(code(fail(put(path).header("If-Match", v2).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("fits", fits))), "asha.rao", 422))).isEqualTo("VAL-RANGE");
        assertThat(code(fail(put(path).header("If-Match", v2).contentType(MediaType.APPLICATION_JSON)
                .content("{\"moneyRules\":{\"E\":\"none\"}}"), "tom.hale", 403))).isEqualTo("FIELD-READ-ONLY");
        assertThat(code(fail(get(path), "li.wei", 403))).isEqualTo("ACCESS-SCREEN");
    }

    // ------------------------------------------------------------------ helpers

    private Map<String, Object> newBid(String opp) {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("opportunity", opp);
        b.put("dueDate", "2027-02-26");
        b.put("dueTime", "17:00");
        b.put("timeZone", "Europe/London");
        b.put("template", "WEALTH_PLATFORM_RFP");
        b.put("scale", "UK_ZERO_TO_THREE");
        List<Map<String, Object>> sections = new ArrayList<>();
        String[][] s = {{"A", "Client onboarding and KYC", "asha.rao"}, {"B", "Portfolio management and mandates", "asha.rao"},
                {"C", "Orders and execution", "daniel.mensah"}, {"D", "Reporting and statements", "asha.rao"},
                {"E", "Integration and data", "li.wei"}, {"F", "Security and access", "li.wei"}};
        for (String[] x : s) {
            sections.add(Map.of("code", x[0], "name", x[1], "owner", x[2]));
        }
        b.put("sections", sections);
        b.put("productReviewer", "daniel.mensah");
        b.put("commercialReviewer", "sofia.costa");
        b.put("finalApprover", "jordan.lee");
        return b;
    }

    /** A bid with the sample's 60 lines created. */
    private String importedBid() throws Exception {
        String bid = created(newBid("OPP-2027-011")).get("ref").asText();
        JsonNode i = mapColumns(bid, upload(bid, xlsx(), "tom.hale", 201));
        i = splitSuggested(bid, i, "B.06");
        i = splitSuggested(bid, i, "D.04");
        i = splitSuggested(bid, i, "F.03");
        JsonNode cont = i.get("rows").get(indexOfNoRef(i.get("rows")));
        i = postStep(bid, i, "rows/actions/merge", Map.of("rows", List.of(cont.at("/suggestion/with").asLong(), cont.get("id").asLong())));
        ok(commitReq(bid, i, true), "tom.hale");
        return bid;
    }

    private JsonNode created(Map<String, Object> body) throws Exception {
        MvcResult r = mvc.perform(post(API + "/bids").header("Authorization", "Bearer " + token("tom.hale"))
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body))).andReturn();
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(201);
        return json.readTree(r.getResponse().getContentAsString());
    }

    private JsonNode createFail(Map<String, Object> body, String login, int status) throws Exception {
        return fail(post(API + "/bids").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)), login, status);
    }

    private MockMultipartFile xlsx() throws Exception {
        return new MockMultipartFile("file", "sample_rfp_harrowgate_pryce.xlsx", XLSX_TYPE, Files.readAllBytes(XLSX));
    }

    private MockMultipartFile csvFile() throws Exception {
        return new MockMultipartFile("file", "sample_rfp_harrowgate_pryce.csv", "text/csv",
                Files.readString(CSV, StandardCharsets.UTF_8).getBytes(StandardCharsets.UTF_8));
    }

    private JsonNode upload(String bid, MockMultipartFile f, String login, int status) throws Exception {
        return fail(multipart(API + "/bids/" + bid + "/imports").file(f), login, status);
    }

    private JsonNode mapColumns(String bid, JsonNode i) throws Exception {
        return putStep(bid, i, "mapping", Map.of("reference", 0, "section", 1, "requirement", 2, "priority", 3));
    }

    private JsonNode putStep(String bid, JsonNode i, String tail, Object body) throws Exception {
        return ok(put(API + "/bids/" + bid + "/imports/" + i.get("id").asText() + "/" + tail)
                .header("If-Match", "\"" + i.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)), "tom.hale");
    }

    private JsonNode postStep(String bid, JsonNode i, String tail, Object body) throws Exception {
        return ok(post(API + "/bids/" + bid + "/imports/" + i.get("id").asText() + "/" + tail)
                .header("If-Match", "\"" + i.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)), "tom.hale");
    }

    private MockHttpServletRequestBuilder commitReq(String bid, JsonNode i, boolean accept) throws Exception {
        return post(API + "/bids/" + bid + "/imports/" + i.get("id").asText() + "/actions/commit")
                .header("If-Match", "\"" + i.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content(accept ? "{\"acceptCountDifferences\":true}" : "{}");
    }

    /** Splits a row where the service suggests: the text before the second reference, then the rest. */
    private JsonNode splitSuggested(String bid, JsonNode i, String ref) throws Exception {
        JsonNode row = find(i.get("rows"), "ref", ref);
        String text = row.get("requirement").asText();
        int at = row.at("/suggestion/at").asInt();
        String second = row.at("/suggestion/ref").asText();
        String rest = text.substring(at + second.length()).strip();
        return postStep(bid, i, "rows/" + row.get("id").asText() + "/actions/split",
                Map.of("parts", List.of(Map.of("text", text.substring(0, at).strip()), Map.of("ref", second, "text", rest))));
    }

    private static int indexOfNoRef(JsonNode rows) {
        for (int k = 0; k < rows.size(); k++) {
            if (!rows.get(k).has("ref")) {
                return k;
            }
        }
        throw new AssertionError("no row without a reference");
    }

    private static int count(JsonNode counts, String code, String field) {
        return find(counts, "code", code).get(field).asInt();
    }

    private static JsonNode find(JsonNode arr, String key, String value) {
        for (JsonNode n : arr) {
            if (value.equals(n.path(key).asText())) {
                return n;
            }
        }
        throw new AssertionError("no " + key + "=" + value);
    }

    private static List<String> texts(JsonNode arr, String key) {
        List<String> out = new ArrayList<>();
        arr.forEach(n -> out.add(n.path(key).asText()));
        return out;
    }

    private static List<String> texts(JsonNode arr) {
        List<String> out = new ArrayList<>();
        arr.forEach(n -> out.add(n.asText()));
        return out;
    }

    private static void assertField(JsonNode p, String code, String field) {
        assertThat(code(p)).as(p.toString()).isEqualTo(code);
        assertThat(p.at("/errors/0/field").asText()).isEqualTo(field);
    }

    private String token(String login) throws Exception {
        if (!tokens.containsKey(login)) {
            MvcResult r = mvc.perform(post(API + "/session/actions/demo-sign-in")
                    .contentType(MediaType.APPLICATION_JSON).content("{\"login\":\"" + login + "\"}")).andReturn();
            assertThat(r.getResponse().getStatus()).as("demo sign-in for " + login).isEqualTo(200);
            tokens.put(login, json.readTree(r.getResponse().getContentAsString()).get("token").asText());
        }
        return tokens.get(login);
    }

    private JsonNode ok(MockHttpServletRequestBuilder req, String login) throws Exception {
        return fail(req, login, 200);
    }

    private JsonNode fail(MockHttpServletRequestBuilder req, String login, int status) throws Exception {
        MvcResult r = mvc.perform(req.header("Authorization", "Bearer " + token(login))).andReturn();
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
