package com.intellect.dealstudio.meeting;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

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
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.jobs.OverdueActionJob;

/** Internal meetings end to end on H2: record, upload, draft, confirm, visibility, actions and the overdue job. */
@SpringBootTest(properties = "dealstudio.jobs.enabled=false")
@AutoConfigureMockMvc
@Transactional
class MeetingApiTest {

    static final String BID = "/api/ds/v1/bids/BID-2027-001";
    static final Path SAMPLE = Path.of("..", "db", "demo-files", "sample_minutes_solution_review.docx");
    static final String DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    static final String VTT = """
            WEBVTT

            1
            00:00:01.000 --> 00:00:04.000
            <v Asha Rao>Thanks all. Let's start with section C.

            2
            00:00:05.000 --> 00:00:09.000
            <v Li Wei>Action: I will send the API list by 16 Dec 2026

            3
            00:00:10.000 --> 00:00:14.000
            <v Tom Hale>Decision: we submit the response on the bank's portal
            """;

    private final Map<String, String> tokens = new HashMap<>();

    @Autowired
    private MockMvc mvc;
    @Autowired
    private ObjectMapper json;
    @Autowired
    private JdbcClient jdbc;
    @Autowired
    private OverdueActionJob overdue;
    @Autowired
    private RequestMappingHandlerMapping mappings;

    // ------------------------------------------------------------------ upload and draft

    @Test
    void wordMinutesDraftDecisionsAndActionsEachWithItsSourceLine() throws Exception {
        long id = newSolutionReview("tom.hale");
        JsonNode d = ok(multipart("/api/ds/v1/meetings/" + id + "/minutes")
                .file(new MockMultipartFile("document", "sample_minutes_solution_review.docx", DOCX, Files.readAllBytes(SAMPLE))),
                "tom.hale");
        assertThat(d.get("source").asText()).isEqualTo("UPLOADED_DOCUMENT");
        assertThat(d.get("reader").asText()).isEqualTo("RULES_V1");
        assertThat(d.at("/document/sha256").asText()).hasSize(64);
        assertThat(d.get("summary").asText()).contains("batch file items");

        JsonNode decisions = d.get("decisions");
        assertThat(decisions).hasSize(2);
        assertThat(decisions.get(0).get("text").asText()).isEqualTo("We answer the batch file questions as Configure, not Extend");
        assertThat(decisions.get(0).get("reason").asText()).startsWith("the file layouts");
        assertThat(decisions.get(1).at("/decidedBy/login").asText()).isEqualTo("li.wei");
        decisions.forEach(x -> assertThat(x.get("sourceLine").isInt()).isTrue());

        JsonNode actions = d.get("actions");
        assertThat(actions).hasSize(4);
        assertThat(actions.get(0).at("/owner/login").asText()).isEqualTo("li.wei");
        assertThat(actions.get(0).get("dueDate").asText()).isEqualTo("2026-12-18");
        assertThat(actions.get(1).at("/owner/login").asText()).as("case and spacing insensitive").isEqualTo("daniel.mensah");
        assertThat(actions.get(1).get("dueDate").asText()).isEqualTo("2026-12-15");
        assertThat(actions.get(2).has("owner")).as("left blank, not guessed").isFalse();
        assertThat(actions.get(2).get("ownerRaw").asText()).isEqualTo("Priya");
        assertThat(actions.get(2).has("dueDate")).as("'next week' is not guessed").isFalse();
        assertThat(actions.get(3).at("/owner/login").asText()).isEqualTo("tom.hale");
        assertThat(actions.get(3).get("dueDate").asText()).isEqualTo("2026-12-12");
        // The owner and date the reader took out are removed from the action; the source line keeps them.
        assertThat(actions.get(3).get("text").asText()).isEqualTo("Book the pricing review");
        assertThat(actions.get(3).get("ownerRaw").asText()).isEqualTo("Tom Hale");
        int line = actions.get(3).get("sourceLine").asInt();
        JsonNode src = d.get("sourceLines");
        assertThat(src).hasSize(15);
        assertThat(src.get(line - 1).get("number").asInt()).isEqualTo(line);
        assertThat(src.get(line - 1).get("text").asText()).isEqualTo("AP: Tom Hale to book the pricing review by 12 Dec 2026");
        // Attendees are drafted from the "Attendees:" line and matched like owners.
        assertThat(d.get("attendees")).hasSize(4);
        d.get("attendees").forEach(a -> assertThat(a.get("matched").asBoolean()).isTrue());
        assertThat(d.get("attendees").get(3).at("/person/login").asText()).isEqualTo("daniel.mensah");
        assertThat(d.get("attendees").get(0).get("sourceLine").asInt()).isEqualTo(3);
        List<Integer> lines = new ArrayList<>();
        actions.forEach(x -> lines.add(x.get("sourceLine").asInt()));
        assertThat(lines).isSorted().doesNotHaveDuplicates().allMatch(n -> n > 0);

        assertThat(d.get("unmatched").toString()).contains("\"field\":\"owner\"", "\"value\":\"Priya\"", "\"value\":\"next week\"");
        assertThat(d.get("canConfirm").asBoolean()).isFalse();
        // A draft creates nothing.
        assertThat(count("SELECT COUNT(*) FROM DS_MTG_ACTION WHERE MEETING_ID = " + id)).isZero();
        assertThat(count("SELECT COUNT(*) FROM DS_MTG_DECISION WHERE MEETING_ID = " + id)).isZero();
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'minutes.drafted' AND AGGREGATE_ID = '" + id + "'"))
                .isEqualTo(1);
    }

    @Test
    void transcriptDraftsTheSpeakersActionWithItsLineInTheFile() throws Exception {
        long id = newSolutionReview("tom.hale");
        JsonNode d = ok(multipart("/api/ds/v1/meetings/" + id + "/minutes")
                .file(new MockMultipartFile("document", "call.vtt", "text/vtt", VTT.getBytes(StandardCharsets.UTF_8))), "tom.hale");
        assertThat(d.get("source").asText()).isEqualTo("MEETING_TRANSCRIPT");
        assertThat(d.get("actions")).hasSize(1);
        JsonNode a = d.get("actions").get(0);
        assertThat(a.at("/owner/login").asText()).isEqualTo("li.wei");
        assertThat(a.get("dueDate").asText()).isEqualTo("2026-12-16");
        assertThat(a.get("sourceLine").asInt()).isEqualTo(9);
        assertThat(d.get("decisions")).hasSize(1);
        assertThat(d.get("decisions").get(0).get("sourceLine").asInt()).isEqualTo(13);
    }

    @Test
    void otherFileTypesAndRenamedFilesAreRefused() throws Exception {
        long id = newSolutionReview("tom.hale");
        assertThat(code(fail(multipart("/api/ds/v1/meetings/" + id + "/minutes")
                .file(new MockMultipartFile("document", "notes.doc", "application/msword", new byte[] {1, 2, 3})), "tom.hale", 422)))
                .isEqualTo("VAL-FMT");
        assertThat(code(fail(multipart("/api/ds/v1/meetings/" + id + "/minutes")
                .file(new MockMultipartFile("document", "notes.pdf", "application/pdf", "plain text".getBytes())), "tom.hale", 422)))
                .isEqualTo("VAL-FMT");
        assertThat(code(fail(multipart("/api/ds/v1/meetings/" + id + "/minutes")
                .file(new MockMultipartFile("document", "call.vtt", "text/vtt", "no header".getBytes())), "tom.hale", 422)))
                .isEqualTo("VAL-FMT");
    }

    @Test
    void sourceLinesFollowTheDocumentFieldAndSurviveAnEdit() throws Exception {
        long id = newSolutionReview("tom.hale");
        JsonNode d = uploadSample(id);
        JsonNode again = ok(get("/api/ds/v1/meetings/" + id + "/draft"), "asha.rao");
        assertThat(again.get("sourceLines")).isEqualTo(d.get("sourceLines"));
        assertThat(again.at("/access/sourceLines").asText()).isEqualTo("edit");
        JsonNode edited = ok(put("/api/ds/v1/meetings/" + id + "/draft").header("If-Match", "\"" + d.get("version").asLong() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"summary\":\"Changed.\"}"), "tom.hale");
        assertThat(edited.get("sourceLines")).isEqualTo(d.get("sourceLines"));
    }

    @Test
    void aDraftMadeBeforeSourceLinesWereKeptRebuildsThemFromTheExtractedText() throws Exception {
        long id = newSolutionReview("tom.hale");
        JsonNode d = uploadSample(id);
        long minutesId = d.get("minutesId").asLong();
        com.fasterxml.jackson.databind.node.ObjectNode stored = (com.fasterxml.jackson.databind.node.ObjectNode) json.readTree(
                jdbc.sql("SELECT DRAFT_JSON FROM DS_MTG_MINUTES WHERE MINUTES_ID = " + minutesId).query(String.class).single());
        stored.remove("sourceLines");
        jdbc.sql("UPDATE DS_MTG_MINUTES SET DRAFT_JSON = :d, EXTRACTED_TEXT = :x WHERE MINUTES_ID = :id")
                .param("d", stored.toString()).param("x", "1: Title\n2: First part\n10:30 the call\n3: Action: x")
                .param("id", minutesId).update();
        JsonNode lines = ok(get("/api/ds/v1/meetings/" + id + "/draft"), "tom.hale").get("sourceLines");
        assertThat(lines).hasSize(3);
        assertThat(lines.get(1).get("text").asText()).isEqualTo("First part\n10:30 the call");
        assertThat(lines.get(2).get("number").asInt()).isEqualTo(3);
    }

    @Test
    void anUnmatchedAttendeeIsFlaggedButDoesNotBlockAndConfirmAddsTheMatchedOnes() throws Exception {
        long id = newSolutionReview("tom.hale", List.of("asha.rao"));
        JsonNode d = ok(post("/api/ds/v1/meetings/" + id + "/minutes").contentType(MediaType.APPLICATION_JSON)
                .content("{\"text\":\"Attendees: Asha Rao, Li Wei, Priya Nair\\nSummary\\nWe met.\\nAction: Li Wei to send the list by 18 Dec 2026\"}"),
                "tom.hale");
        assertThat(d.get("actions").get(0).get("text").asText()).isEqualTo("Send the list");
        assertThat(d.get("unmatched").toString()).contains("\"field\":\"attendee\"", "\"value\":\"Priya Nair\"");
        assertThat(d.get("canConfirm").asBoolean()).as("an unknown attendee does not block").isTrue();
        assertThat(d.get("attendees").get(2).get("matched").asBoolean()).isFalse();

        // The recorder drops Li from the drafted attendees, then confirms.
        long li = userId("li.wei");
        JsonNode bad = fail(put("/api/ds/v1/meetings/" + id + "/draft").header("If-Match", "\"" + d.get("version").asLong() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"attendees\":[{\"userId\":999999}]}"), "tom.hale", 422);
        assertThat(code(bad)).isEqualTo("VAL-UNKNOWN");
        JsonNode edited = ok(put("/api/ds/v1/meetings/" + id + "/draft").header("If-Match", "\"" + d.get("version").asLong() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"attendees\":[{\"id\":\"p1\"},{\"id\":\"p3\"},{\"userId\":"
                        + userId("daniel.mensah") + "}]}"), "tom.hale");
        assertThat(edited.get("attendees")).hasSize(3);
        assertThat(edited.get("attendees").get(2).get("name").asText()).isEqualTo("Daniel Mensah");
        JsonNode m = ok(post("/api/ds/v1/meetings/" + id + "/minutes/actions/confirm")
                .header("If-Match", "\"" + edited.get("version").asLong() + "\""), "tom.hale");
        assertThat(m.get("attendees").toString()).contains("daniel.mensah", "asha.rao", "tom.hale").doesNotContain("li.wei");
        assertThat(count("SELECT COUNT(*) FROM DS_MTG_ATTENDEE WHERE MEETING_ID = " + id + " AND USER_ID = " + li)).isZero();
    }

    @Test
    void actionsAndDecisionsCarryTheDealsName() throws Exception {
        JsonNode mine = ok(get("/api/ds/v1/actions/mine"), "li.wei");
        String title = jdbc.sql("SELECT TITLE FROM DS_BID_BID WHERE BID_REF = 'BID-2027-001'").query(String.class).single();
        assertThat(mine.get("items").get(0).get("dealName").asText()).isEqualTo(title);
        assertThat(ok(get(BID + "/actions"), "tom.hale").get("items").get(0).get("dealName").asText()).isEqualTo(title);
        JsonNode dec = ok(get(BID + "/decisions"), "elena.duarte").get("items").get(0);
        assertThat(dec.get("dealName").asText()).isEqualTo(title);
        assertThat(dec.get("bidRef").asText()).isEqualTo("BID-2027-001");
    }

    @Test
    void theOverdueEventIsAuditedAtTheProductLine() {
        overdue.enqueue();
        overdue.runReady();
        assertThat(jdbc.sql("SELECT DISTINCT SCOPE_TYPE || ':' || SCOPE_VALUE FROM DS_AUD_EVENT WHERE ACTION = 'action.overdue'")
                .query(String.class).list()).containsExactly("PRODUCT_LINE:EMACH_WEALTH");
    }

    // ------------------------------------------------------------------ confirm

    @Test
    void anUnmatchedOwnerBlocksConfirm() throws Exception {
        long id = newSolutionReview("tom.hale");
        JsonNode d = uploadSample(id);
        JsonNode refused = fail(post("/api/ds/v1/meetings/" + id + "/minutes/actions/confirm")
                .header("If-Match", "\"" + d.get("version").asLong() + "\""), "tom.hale", 422);
        assertThat(code(refused)).isEqualTo("MINUTES-INCOMPLETE");
        assertThat(refused.get("detail").asText()).contains("an owner for action a3", "a due date for action a3");
        assertThat(count("SELECT COUNT(*) FROM DS_MTG_ACTION WHERE MEETING_ID = " + id)).isZero();
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'minutes.confirmed'")).isZero();
    }

    @Test
    void confirmCreatesTheActionsAndDecisionsWithTheirEventsInOneGo() throws Exception {
        long id = newSolutionReview("tom.hale");
        JsonNode d = uploadSample(id);
        long sam = userId("sam.okafor");
        List<Map<String, Object>> rows = new ArrayList<>();
        for (JsonNode a : d.get("actions")) {
            Map<String, Object> r = new HashMap<>();
            r.put("id", a.get("id").asText());
            r.put("text", a.get("text").asText());
            boolean fix = "a3".equals(a.get("id").asText());
            r.put("ownerId", fix ? sam : a.at("/owner/userId").asLong());
            r.put("dueDate", fix ? "2026-12-19" : a.get("dueDate").asText());
            rows.add(r);
        }
        JsonNode edited = ok(put("/api/ds/v1/meetings/" + id + "/draft").header("If-Match", "\"" + d.get("version").asLong() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("actions", rows))), "tom.hale");
        assertThat(edited.get("canConfirm").asBoolean()).isTrue();
        assertThat(edited.get("unmatched")).isEmpty();
        assertThat(edited.get("actions").get(2).get("sourceLine").asInt()).as("kept id keeps its source line")
                .isEqualTo(d.get("actions").get(2).get("sourceLine").asInt());

        // Somebody else on the meeting team cannot confirm; the person who recorded it does.
        assertThat(code(fail(post("/api/ds/v1/meetings/" + id + "/minutes/actions/confirm")
                .header("If-Match", "\"" + edited.get("version").asLong() + "\""), "asha.rao", 403))).isEqualTo("MEETING-OWNER");
        JsonNode m = ok(post("/api/ds/v1/meetings/" + id + "/minutes/actions/confirm")
                .header("If-Match", "\"" + edited.get("version").asLong() + "\""), "tom.hale");
        assertThat(m.get("status").asText()).isEqualTo("confirmed");
        assertThat(m.get("confirmedVersion").asLong()).isEqualTo(1);
        assertThat(m.get("actions")).hasSize(4);
        assertThat(m.get("decisions")).hasSize(2);

        assertThat(count("SELECT COUNT(*) FROM DS_MTG_ACTION WHERE MEETING_ID = " + id + " AND SOURCE_LINE IS NOT NULL")).isEqualTo(4);
        assertThat(count("SELECT COUNT(*) FROM DS_MTG_DECISION WHERE MEETING_ID = " + id)).isEqualTo(2);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'minutes.confirmed' AND AGGREGATE_ID = '" + id + "'"))
                .isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'action.assigned'")).isEqualTo(4);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'decision.recorded'")).isEqualTo(2);
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'minutes.confirmed' AND ENTITY_ID = '" + id + "'"))
                .isEqualTo(1);
        // The draft is spent: confirming again is refused.
        assertThat(code(fail(post("/api/ds/v1/meetings/" + id + "/minutes/actions/confirm")
                .header("If-Match", "\"" + (edited.get("version").asLong() + 1) + "\""), "tom.hale", 409))).isEqualTo("MINUTES-STATE");
    }

    // ------------------------------------------------------------------ visibility and field policy

    @Test
    void aFunctionalLeadCannotReadACommercialInConfidenceMeetingTheyDidNotAttend() throws Exception {
        long pricing = meetingId("Pricing review");
        assertThat(code(fail(get("/api/ds/v1/meetings/" + pricing), "asha.rao", 404))).isEqualTo("NOT-FOUND");
        assertThat(ok(get(BID + "/meetings"), "asha.rao").toString()).doesNotContain("Pricing review").contains("Bid kick-off");
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'meeting.read.refused' AND ACTOR_LOGIN = 'asha.rao'"))
                .isPositive();

        JsonNode sofia = ok(get("/api/ds/v1/meetings/" + pricing), "sofia.costa");
        assertThat(sofia.get("pricePoints").asText()).contains("12 percent");
        assertThat(sofia.at("/access/pricePoints").asText()).isEqualTo("edit");
        JsonNode buh = ok(get("/api/ds/v1/meetings/" + pricing), "elena.duarte");
        assertThat(buh.at("/access/pricePoints").asText()).isEqualTo("read");
        // The bid manager attended, but price and margin points are not part of the role: the key is left out.
        JsonNode tom = ok(get("/api/ds/v1/meetings/" + pricing), "tom.hale");
        assertThat(tom.has("pricePoints")).isFalse();
        assertThat(tom.get("summary").asText()).isNotBlank();
    }

    @Test
    void aTechnicalLeadReadsOnlyMeetingsTheyAttended() throws Exception {
        long kickoff = meetingId("Bid kick-off");
        JsonNode li = ok(get("/api/ds/v1/meetings/" + kickoff), "li.wei");
        assertThat(li.has("visibility")).as("not a field the technical lead sees").isFalse();
        assertThat(li.has("pricePoints")).isFalse();
        long id = newSolutionReview("tom.hale", List.of("asha.rao"));
        assertThat(code(fail(get("/api/ds/v1/meetings/" + id), "li.wei", 404))).isEqualTo("NOT-FOUND");
        assertThat(ok(get("/api/ds/v1/meetings/" + id), "asha.rao").get("title").asText()).isEqualTo("Solution review");
    }

    @Test
    void recordingAMeetingFollowsTheFieldPolicy() throws Exception {
        assertThat(code(fail(post(BID + "/meetings").contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"x\",\"meetingType\":\"STRATEGY_CALL\",\"meetingAt\":\"2026-12-09T10:00:00Z\"}"), "li.wei", 403)))
                .isEqualTo("ACCESS-NO-PERMISSION");
        assertThat(code(fail(post(BID + "/meetings").contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"x\",\"meetingType\":\"PRICING_REVIEW\",\"meetingAt\":\"2026-12-09T10:00:00Z\","
                        + "\"pricePoints\":\"5 percent\"}"), "sam.okafor", 403))).isEqualTo("FIELD-READ-ONLY");
        JsonNode m = ok(post(BID + "/meetings").contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Second pricing review\",\"meetingType\":\"PRICING_REVIEW\",\"meetingAt\":\"2026-12-10T10:00:00Z\","
                        + "\"pricePoints\":\"Hold at list\",\"attendees\":[\"sam.okafor\"]}"), "sofia.costa");
        assertThat(m.get("visibility").asText()).as("D7 default").isEqualTo("COMMERCIAL_IN_CONFIDENCE");
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'meeting.recorded'")).isEqualTo(1);
    }

    @Test
    void theDecisionLogShowsOnlyWhatThePersonMaySee() throws Exception {
        assertThat(ok(get(BID + "/decisions"), "sam.okafor").get("total").asInt()).isEqualTo(3);
        assertThat(code(fail(get(BID + "/decisions"), "asha.rao", 403))).isEqualTo("ACCESS-SCREEN");
        JsonNode buh = ok(get(BID + "/decisions"), "elena.duarte");
        assertThat(buh.get("items").get(0).at("/sourceMeeting/title").asText()).isNotBlank();
        assertThat(buh.get("items").get(0).get("sourceLine").isInt()).isTrue();
    }

    @Test
    void minutesHaveNoDealRoomOrGuestRoute() {
        mappings.getHandlerMethods().forEach((info, handler) -> {
            if (handler.getBeanType().getPackageName().endsWith(".meeting")) {
                assertThat(info.getPatternValues()).allSatisfy(p -> {
                    assertThat(p).startsWith("/api/ds/v1/");
                    assertThat(p).doesNotContain("room").doesNotContain("guest");
                });
            }
        });
        assertThat(mappings.getHandlerMethods().values().stream().map(HandlerMethod::getBeanType)
                .filter(t -> t.getPackageName().endsWith(".meeting")).count()).isPositive();
    }

    // ------------------------------------------------------------------ actions

    @Test
    void closingAnActionWithoutANoteIsRefused() throws Exception {
        long action = actionId("Confirm which releases we can promise for roadmap lines.");
        assertThat(code(fail(put("/api/ds/v1/actions/" + action).header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"DONE\"}"), "daniel.mensah", 422))).isEqualTo("VAL-REQ");
        assertThat(code(fail(post("/api/ds/v1/actions/" + action + "/actions/close").header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"  \"}"), "daniel.mensah", 422))).isEqualTo("VAL-REQ");
        // Someone who neither owns it nor runs the bid cannot close it.
        assertThat(code(fail(post("/api/ds/v1/actions/" + action + "/actions/close").header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"done\"}"), "li.wei", 403))).isEqualTo("FIELD-READ-ONLY");
        JsonNode closed = ok(post("/api/ds/v1/actions/" + action + "/actions/close").header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"R27.2 for the planning lines.\"}"), "daniel.mensah");
        assertThat(closed.get("status").asText()).isEqualTo("DONE");
        assertThat(closed.get("closed").asBoolean()).isTrue();
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'action.closed' AND AGGREGATE_ID = '" + action + "'"))
                .isEqualTo(1);
    }

    @Test
    void myActionsListsWhatIOwnAcrossDeals() throws Exception {
        JsonNode mine = ok(get("/api/ds/v1/actions/mine"), "li.wei");
        assertThat(mine.get("total").asInt()).isEqualTo(1);
        JsonNode a = mine.get("items").get(0);
        assertThat(a.at("/sourceMeeting/title").asText()).isEqualTo("Bid kick-off");
        assertThat(a.at("/access/status").asText()).isEqualTo("edit");
        assertThat(a.at("/access/dueDate").asText()).isEqualTo("read");
    }

    @Test
    void theOverdueJobRaisesEachOverdueActionOnce() {
        long action = actionId("Confirm which releases we can promise for roadmap lines.");
        overdue.enqueue();
        overdue.enqueue(); // a second request while one waits queues nothing
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_QUEUE WHERE JOB_TYPE = 'ACTION_OVERDUE_SCAN' AND STATUS = 'READY'")).isEqualTo(1);
        assertThat(overdue.runReady()).isPositive();
        overdue.enqueue();
        assertThat(overdue.runReady()).isZero();
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'action.overdue' AND AGGREGATE_ID = '" + action + "'"))
                .isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_QUEUE WHERE JOB_TYPE = 'ACTION_OVERDUE_SCAN' AND STATUS = 'DONE'")).isEqualTo(2);
    }

    @Test
    void confirmedMinutesCannotBeReplacedSoNothingIsCreatedTwice() throws Exception {
        long kickoff = meetingId("Bid kick-off");
        assertThat(code(fail(multipart("/api/ds/v1/meetings/" + kickoff + "/minutes")
                .file(new MockMultipartFile("document", "minutes.docx", DOCX, Files.readAllBytes(SAMPLE))), "tom.hale", 409)))
                .isEqualTo("MINUTES-STATE");
        assertThat(count("SELECT COUNT(*) FROM DS_MTG_MINUTES WHERE MEETING_ID = " + kickoff)).isEqualTo(1);
    }

    @Test
    void editingAClosedActionKeepsItsClosedTimeAndReopeningLetsTheJobChaseItAgain() throws Exception {
        long done = actionId("Load the bank's tracker and assign every section.");
        String before = jdbc.sql("SELECT CAST(CLOSED_AT AS VARCHAR(40)) FROM DS_MTG_ACTION WHERE ACTION_ID = " + done)
                .query(String.class).single();
        ok(put("/api/ds/v1/actions/" + done).header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"closingNote\":\"Loaded and assigned on 23 November.\"}"), "tom.hale");
        assertThat(jdbc.sql("SELECT CAST(CLOSED_AT AS VARCHAR(40)) FROM DS_MTG_ACTION WHERE ACTION_ID = " + done)
                .query(String.class).single()).isEqualTo(before);

        long late = actionId("Confirm which releases we can promise for roadmap lines.");
        overdue.enqueue();
        overdue.runReady();
        ok(post("/api/ds/v1/actions/" + late + "/actions/close").header("If-Match", "\"1\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"Done for now.\"}"), "daniel.mensah");
        ok(put("/api/ds/v1/actions/" + late).header("If-Match", "\"2\"").contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"OPEN\"}"), "daniel.mensah");
        assertThat(count("SELECT COUNT(*) FROM DS_MTG_ACTION WHERE ACTION_ID = " + late + " AND OVERDUE_RAISED_AT IS NULL "
                + "AND CLOSED_AT IS NULL")).isEqualTo(1);
        overdue.enqueue();
        assertThat(overdue.runReady()).isEqualTo(1);
    }

    @Test
    void aScanWhoseWorkerDiedIsPickedUpAgain() {
        jdbc.sql("INSERT INTO DS_JOB_QUEUE (JOB_TYPE, PAYLOAD_JSON, STATUS, LOCKED_BY, LOCKED_AT, ATTEMPTS, CREATED_BY) "
                + "VALUES ('ACTION_OVERDUE_SCAN', '{}', 'RUNNING', 'gone:1', TIMESTAMP '2026-01-01 00:00:00', 1, 'test')").update();
        overdue.enqueue();
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_QUEUE WHERE JOB_TYPE = 'ACTION_OVERDUE_SCAN' AND STATUS = 'RUNNING'")).isZero();
        assertThat(overdue.runReady()).isPositive();
    }

    // ------------------------------------------------------------------ helpers

    private long newSolutionReview(String login) throws Exception {
        return newSolutionReview(login, List.of("asha.rao", "li.wei", "daniel.mensah"));
    }

    private long newSolutionReview(String login, List<String> attendees) throws Exception {
        JsonNode m = ok(post(BID + "/meetings").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of(
                "title", "Solution review", "meetingType", "SOLUTION_REVIEW", "meetingAt", "2026-12-09T10:00:00Z",
                "attendees", attendees))), login);
        return m.get("id").asLong();
    }

    private JsonNode uploadSample(long id) throws Exception {
        return ok(multipart("/api/ds/v1/meetings/" + id + "/minutes")
                .file(new MockMultipartFile("document", "minutes.docx", DOCX, Files.readAllBytes(SAMPLE))), "tom.hale");
    }

    private long meetingId(String title) {
        return jdbc.sql("SELECT MEETING_ID FROM DS_MTG_MEETING WHERE TITLE = :t").param("t", title).query(Long.class).single();
    }

    private long actionId(String text) {
        return jdbc.sql("SELECT ACTION_ID FROM DS_MTG_ACTION WHERE ACTION_TEXT = :t").param("t", text).query(Long.class).single();
    }

    private long userId(String login) {
        return jdbc.sql("SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = :l").param("l", login).query(Long.class).single();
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

    private int count(String sql) {
        return jdbc.sql(sql).query(Integer.class).single();
    }
}
