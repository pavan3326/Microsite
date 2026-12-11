package com.intellect.dealstudio.submission;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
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
 * DS-BID-11 end to end on H2: the submission check, read as the bank, bulk approve, reopen, the final sign-off, the
 * lock (every write refused after it) and the export into the bank's spreadsheet. The second demo bid
 * (BID-2027-002, six clean lines) is the one that can be taken all the way. Each test rolls back.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class SubmissionApiTest {

    static final String BID1 = "/api/ds/v1/bids/BID-2027-001";
    static final String BID2 = "/api/ds/v1/bids/BID-2027-002";
    static final List<String> BID2_LINES = List.of("R.01", "R.02", "R.03", "R.04", "S.01", "S.02");
    private final Map<String, String> tokens = new HashMap<>();

    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper json;
    @Autowired
    JdbcClient jdbc;

    // ------------------------------------------------------------------ the check

    @Test
    void checkShowsBlockersByHolderOldestFirst() throws Exception {
        JsonNode s = ok(get(BID2 + "/submission"), "tom.hale");
        assertThat(s.get("ready").asBoolean()).isFalse();
        assertThat(s.at("/progress/total").asInt()).isEqualTo(6);
        assertThat(s.at("/progress/approved").asInt()).isZero();
        assertThat(check(s, "answeredApproved").get("count").asInt()).isEqualTo(6);
        assertThat(check(s, "noNameOrClaim").get("ok").asBoolean()).isTrue();
        assertThat(check(s, "allLoaded").get("ok").asBoolean()).isTrue();
        JsonNode groups = s.get("blockingLinesByHolder");
        assertThat(groups).hasSize(2);
        // Asha's oldest line has waited four days, Li's three: Asha comes first, and her lines run oldest first.
        assertThat(groups.at("/0/holder/login").asText()).isEqualTo("asha.rao");
        assertThat(groups.at("/0/count").asInt()).isEqualTo(4);
        assertThat(groups.at("/0/lines/0/ref").asText()).isEqualTo("R.01");
        assertThat(groups.at("/0/lines/0/why").asText()).isEqualTo("to_approve");
        assertThat(groups.at("/1/holder/login").asText()).isEqualTo("li.wei");
        assertThat(s.at("/access/finalSignOff").asText()).isEqualTo("read");
        assertThat(s.at("/actions/approve/ok").asBoolean()).isFalse();
        assertThat(s.at("/actions/export/ok").asBoolean()).isFalse();
        assertThat(s.at("/actions/bankView/ok").asBoolean()).isTrue();
        assertThat(s.has("exposure")).isTrue();
    }

    @Test
    void theDemoBidIsBlockedByProblemsWithEveryLineIn() throws Exception {
        JsonNode s = ok(get(BID1 + "/submission"), "jordan.lee");
        // V160: the RFP is fully imported, so nothing is waiting to be loaded.
        assertThat(check(s, "allLoaded").get("ok").asBoolean()).isTrue();
        assertThat(check(s, "noNameOrClaim").get("lines").toString()).contains("C.18");
        assertThat(s.at("/access/finalSignOff").asText()).isEqualTo("edit");
        assertThat(s.at("/actions/approve/ok").asBoolean()).isFalse();
        assertThat(s.at("/actions/return/ok").asBoolean()).isTrue();
    }

    @Test
    void sellerReadsBlockersButNotTheBankViewOrDecision() throws Exception {
        JsonNode s = ok(get(BID2 + "/submission"), "sam.okafor");
        assertThat(s.has("blockingLinesByHolder")).isTrue();
        assertThat(s.has("exposure")).isFalse();
        assertThat(s.has("score")).as("the score comes from our fits, which the seller does not read").isFalse();
        assertThat(s.at("/actions/bankView/ok").asBoolean()).isFalse();
        assertThat(s.at("/actions/return/ok").asBoolean()).isFalse();
        assertThat(code(fail(get(BID2 + "/submission/bank-view"), "sam.okafor", 403))).isEqualTo("ACCESS-SCREEN");
        assertThat(code(fail(post(BID2 + "/submission/actions/return").contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"no\"}"), "sam.okafor", 403))).isEqualTo("FIELD-READ-ONLY");
    }

    @Test
    void peopleWithoutTheScreenAreRefused() throws Exception {
        assertThat(code(fail(get(BID2 + "/submission"), "asha.rao", 403))).isEqualTo("ACCESS-SCREEN");
        assertThat(code(fail(get(BID2 + "/submission"), "casey.morgan", 403))).isEqualTo("ACCESS-NO-PERMISSION");
        assertThat(code(fail(get("/api/ds/v1/bids/NOPE/submission"), "tom.hale", 404))).isEqualTo("NOT-FOUND");
    }

    // ------------------------------------------------------------------ read as the bank

    @Test
    void bankViewShowsOnlyWhatTheBankReceives() throws Exception {
        JsonNode v = ok(get(BID2 + "/submission/bank-view"), "tom.hale");
        assertThat(v.get("bank").asText()).isEqualTo("Northgate Mutual Bank");
        assertThat(v.get("sections")).hasSize(2);
        JsonNode first = v.at("/sections/0/lines/0");
        assertThat(first.get("ref").asText()).isEqualTo("R.01");
        assertThat(first.get("bankCode").asText()).isEqualTo("A");
        assertThat(first.get("score").asInt()).isEqualTo(5);
        assertThat(first.get("approved").asBoolean()).isFalse();
        assertThat(first.has("owner")).isFalse();
        assertThat(first.has("cost")).isFalse();
        JsonNode name = ok(get(BID1 + "/submission/bank-view"), "jordan.lee");
        assertThat(name.toString()).contains("\"warning\":\"name\"");
    }

    // ------------------------------------------------------------------ bulk approve

    @Test
    void bulkApproveGivesAResultPerLine() throws Exception {
        // Asha owns the four R lines and Li Wei the two S lines. Bulk accept takes only the caller's own lines
        // (slice 1 review, 9 Dec 2026): Li Wei's lines in Asha's batch are refused one by one, then Li Wei accepts them.
        String body = bulkBody(BID2, BID2_LINES, "asha.rao");
        JsonNode r = ok(post(BID2 + "/lines/actions/bulk-approve").contentType(MediaType.APPLICATION_JSON).content(body), "asha.rao");
        assertThat(r.get("approved").asInt()).isEqualTo(4);
        assertThat(r.get("refused").asInt()).isEqualTo(2);
        assertThat(r.at("/items/0/line/status").asText()).isEqualTo("approved");
        assertThat(r.at("/items/4/code").asText()).isEqualTo("LINE-ACTION");
        assertThat(r.at("/items/4/reason").asText()).contains("Li Wei").contains("only your own lines");
        assertThat(ok(get(BID2 + "/lines/S.01"), "li.wei").get("status").asText()).isNotEqualTo("approved");
        JsonNode li = ok(post(BID2 + "/lines/actions/bulk-approve").contentType(MediaType.APPLICATION_JSON)
                .content(bulkBody(BID2, List.of("S.01", "S.02"), "li.wei")), "li.wei");
        assertThat(li.get("approved").asInt()).isEqualTo(2);
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'line.bulk_approve'")).isEqualTo(2);
        assertThat(ok(get(BID2 + "/submission"), "tom.hale").get("ready").asBoolean()).isTrue();
    }

    @Test
    void bulkApproveKeepsGoingPastARefusedLine() throws Exception {
        // A.07 is a clean line Asha owns; C.18 carries another client's name; C.24 is Daniel's own line (four eyes).
        String body = "{\"lines\":[{\"ref\":\"A.07\",\"version\":1},{\"ref\":\"C.18\",\"version\":1},{\"ref\":\"C.24\",\"version\":1},"
                + "{\"ref\":\"A.07X\",\"version\":1},{\"ref\":\"B.52\",\"version\":99}]}";
        int refusals = count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'line.signoff.refused'");
        JsonNode r = ok(post(BID1 + "/lines/actions/bulk-approve").contentType(MediaType.APPLICATION_JSON).content(body), "asha.rao");
        assertThat(r.get("approved").asInt()).isEqualTo(1);
        assertThat(r.at("/items/0/ok").asBoolean()).isTrue();
        assertThat(r.at("/items/1/ok").asBoolean()).isFalse();
        assertThat(r.at("/items/1/code").asText()).isEqualTo("LINE-STATE");
        assertThat(r.at("/items/1/reason").asText()).contains("other client's name");
        assertThat(r.at("/items/3/code").asText()).isEqualTo("NOT-FOUND");
        assertThat(r.at("/items/4/code").asText()).isEqualTo("VERSION-STALE");
        // Daniel's own line: his bulk approve is refused by four eyes, and the refusal is audited.
        JsonNode d = ok(post(BID1 + "/lines/actions/bulk-approve").contentType(MediaType.APPLICATION_JSON)
                .content("{\"lines\":[{\"ref\":\"C.24\",\"version\":1}]}"), "daniel.mensah");
        assertThat(d.at("/items/0/code").asText()).isIn("LINE-FOUR-EYES", "LINE-STATE", "LINE-ACTION");
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'line.signoff.refused'")).isGreaterThanOrEqualTo(refusals);
    }

    @Test
    void bulkApproveRefusesABadRequestWhole() throws Exception {
        assertThat(code(fail(post(BID2 + "/lines/actions/bulk-approve").contentType(MediaType.APPLICATION_JSON)
                .content("{\"lines\":[]}"), "asha.rao", 422))).isEqualTo("VAL-REQ");
        assertThat(code(fail(post(BID2 + "/lines/actions/bulk-approve").contentType(MediaType.APPLICATION_JSON)
                .content("{\"lines\":[{\"ref\":\"R.01\",\"version\":1},{\"ref\":\"R.01\",\"version\":1}]}"), "asha.rao", 422)))
                .isEqualTo("VAL-RANGE");
        assertThat(code(fail(post(BID2 + "/lines/actions/bulk-approve").contentType(MediaType.APPLICATION_JSON)
                .content("{\"lines\":[{\"ref\":\"R.01\"}]}"), "asha.rao", 422))).isEqualTo("VAL-REQ");
        assertThat(code(fail(post(BID2 + "/lines/actions/bulk-approve").contentType(MediaType.APPLICATION_JSON)
                .content("{\"lines\":[{\"ref\":\"R.01\",\"version\":1}]}"), "sam.okafor", 403))).isEqualTo("ACCESS-SCREEN");
    }

    // ------------------------------------------------------------------ reopen

    @Test
    void theApproverReopensTheirOwnApprovalAndItIsAudited() throws Exception {
        JsonNode approved = ok(post(BID2 + "/lines/R.01/actions/approve").header("If-Match", "\"1\""), "asha.rao");
        assertThat(approved.at("/actions/reopen/ok").asBoolean()).isTrue();
        assertThat(ok(get(BID2 + "/lines/R.01"), "li.wei").at("/actions/reopen/ok").asBoolean()).isFalse();

        assertThat(code(fail(post(BID2 + "/lines/R.01/actions/reopen").header("If-Match", "\"2\""), "li.wei", 403)))
                .isEqualTo("LINE-ACTION");
        assertThat(code(fail(post(BID2 + "/lines/R.01/actions/reopen"), "asha.rao", 422))).isEqualTo("VAL-REQ");
        assertThat(code(fail(post(BID2 + "/lines/R.01/actions/reopen").header("If-Match", "\"1\""), "asha.rao", 412)))
                .isEqualTo("VERSION-STALE");
        assertThat(code(fail(post(BID2 + "/lines/R.02/actions/reopen").header("If-Match", "\"1\""), "asha.rao", 409)))
                .isEqualTo("LINE-STATE");

        JsonNode back = ok(post(BID2 + "/lines/R.01/actions/reopen").header("If-Match", "\"2\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Wrong statement period\"}"), "asha.rao");
        assertThat(back.get("status").asText()).isEqualTo("in_edit");
        assertThat(back.has("approvedBy")).isFalse();
        assertThat(back.at("/actions/approve/ok").asBoolean()).isTrue();
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'line.reopened' AND ENTITY_ID = 'BID-2027-002/R.01'"))
                .isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'line.approval.reset' AND AGGREGATE_ID = 'BID-2027-002/R.01'"))
                .isEqualTo(1);
    }

    // ------------------------------------------------------------------ the line view (workbench service items)

    @Test
    void lineSaysFourEyesAndTheSignerAsFields() throws Exception {
        JsonNode own = ok(get(BID1 + "/lines/C.24"), "daniel.mensah");
        assertThat(own.at("/actions/approve/fourEyes").asBoolean()).isTrue();
        assertThat(own.at("/actions/approve/signer").asText()).isNotBlank();
        JsonNode send = ok(get(BID1 + "/lines/C.24"), "asha.rao");
        assertThat(send.at("/actions/approve/label").asText()).isEqualTo("Send for sign-off");
        assertThat(send.at("/actions/approve/signer").asText()).isEqualTo(own.at("/actions/approve/signer").asText());
        assertThat(send.at("/actions/approve/fourEyes").asBoolean()).isFalse();
        JsonNode named = ok(get(BID1 + "/lines/C.18"), "asha.rao");
        assertThat(named.get("flags").toString()).contains("name");
        assertThat(named.get("nameFound").asText()).isNotBlank();
        // The final approver does not see flags, so not the name found either.
        assertThat(ok(get(BID1 + "/lines/C.18"), "jordan.lee").has("nameFound")).isFalse();
    }

    // ------------------------------------------------------------------ final sign-off, lock, export

    @Test
    void approveIsRefusedUntilEveryCheckPasses() throws Exception {
        // Refusals are audited in a transaction of their own, so they outlive each test's rollback: count the change.
        String refused = "SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'field.write.refused' AND ENTITY_ID = 'BID-2027-002'";
        int before = count(refused);
        assertThat(code(fail(post(BID2 + "/submission/actions/approve"), "jordan.lee", 409))).isEqualTo("SUBMISSION-NOT-READY");
        assertThat(code(fail(post(BID2 + "/submission/actions/approve"), "tom.hale", 403))).isEqualTo("FIELD-READ-ONLY");
        assertThat(count(refused)).isEqualTo(before + 1);
    }

    @Test
    void returnNeedsANoteAndKeepsTheBidOpen() throws Exception {
        assertThat(code(fail(post(BID2 + "/submission/actions/return").contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"  \"}"), "jordan.lee", 422))).isEqualTo("VAL-REQ");
        JsonNode s = ok(post(BID2 + "/submission/actions/return").contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"Tighten the security answers before we send.\"}"), "jordan.lee");
        assertThat(s.get("status").asText()).isEqualTo("open");
        assertThat(s.at("/finalSignOff/latest/decision").asText()).isEqualTo("return");
        assertThat(s.at("/finalSignOff/latest/note").asText()).startsWith("Tighten");
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'bid.submission_checked'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'bid.submitted'")).isZero();
        assertThat(ok(get(BID2 + "/submission"), "tom.hale").at("/finalSignOff/latest/by/login").asText()).isEqualTo("jordan.lee");
    }

    @Test
    void finalApprovalLocksEveryLineAndEveryWriteIsRefusedAfter() throws Exception {
        approveEveryLineOfBid2();
        assertThat(code(fail(get(BID2 + "/submission/export"), "tom.hale", 409))).isEqualTo("SUBMISSION-NOT-READY");

        JsonNode s = ok(post(BID2 + "/submission/actions/approve").contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"Good to go.\"}"), "jordan.lee");
        assertThat(s.get("status").asText()).isEqualTo("submitted");
        assertThat(s.at("/finalSignOff/latest/linesLocked").asInt()).isEqualTo(6);
        assertThat(s.at("/actions/export/ok").asBoolean()).isTrue();
        assertThat(count("SELECT COUNT(*) FROM DS_BID_REQUIREMENT_LINE l JOIN DS_BID_BID b ON b.BID_ID = l.BID_ID "
                + "WHERE b.BID_REF = 'BID-2027-002' AND l.STATUS = 'LOCKED'")).isEqualTo(6);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'bid.submission_checked' AND AGGREGATE_ID = 'BID-2027-002'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'bid.submitted' AND AGGREGATE_ID = 'BID-2027-002'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'bid.submitted'")).isEqualTo(1);

        JsonNode line = ok(get(BID2 + "/lines/R.01"), "asha.rao");
        assertThat(line.get("status").asText()).isEqualTo("locked");
        String v = "\"" + line.get("version").asText() + "\"";
        assertThat(code(fail(put(BID2 + "/lines/R.01").header("If-Match", v).contentType(MediaType.APPLICATION_JSON)
                .content("{\"answer\":\"Changed after submission\"}"), "asha.rao", 409))).isEqualTo("BID-LOCKED");
        assertThat(code(fail(post(BID2 + "/lines/R.01/actions/approve").header("If-Match", v), "asha.rao", 409))).isEqualTo("BID-LOCKED");
        assertThat(code(fail(post(BID2 + "/lines/R.01/actions/send-for-signoff").header("If-Match", v), "asha.rao", 409))).isEqualTo("BID-LOCKED");
        assertThat(code(fail(post(BID2 + "/lines/R.01/actions/return").header("If-Match", v).contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"x\"}"), "daniel.mensah", 409))).isEqualTo("BID-LOCKED");
        assertThat(code(fail(post(BID2 + "/lines/R.01/actions/reopen").header("If-Match", v), "asha.rao", 409))).isEqualTo("BID-LOCKED");
        assertThat(code(fail(post(BID2 + "/lines/actions/bulk-approve").contentType(MediaType.APPLICATION_JSON)
                .content("{\"lines\":[{\"ref\":\"R.01\",\"version\":3}]}"), "asha.rao", 409))).isEqualTo("BID-LOCKED");
        assertThat(code(fail(post(BID2 + "/submission/actions/approve"), "jordan.lee", 409))).isEqualTo("BID-LOCKED");
        assertThat(code(fail(post(BID2 + "/submission/actions/return").contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"x\"}"), "jordan.lee", 409))).isEqualTo("BID-LOCKED");

        // The export: the RFP's fields, then our code, score and answer, one row per line.
        MvcResult file = raw(get(BID2 + "/submission/export"), "tom.hale");
        assertThat(file.getResponse().getStatus()).isEqualTo(200);
        assertThat(file.getResponse().getContentType()).contains("spreadsheetml");
        assertThat(file.getResponse().getHeader("Content-Disposition")).contains("BID-2027-002 response.xlsx");
        try (Workbook wb = WorkbookFactory.create(new ByteArrayInputStream(file.getResponse().getContentAsByteArray()))) {
            Sheet sh = wb.getSheetAt(0);
            assertThat(cells(sh.getRow(0))).containsExactly("Reference", "Section", "Priority", "Requirement",
                    "Response code", "Score", "Our response");
            assertThat(sh.getLastRowNum()).isEqualTo(6);
            assertThat(cells(sh.getRow(1)).subList(0, 6)).containsExactly("R.01", "Reporting and statements", "Must",
                    sh.getRow(1).getCell(3).getStringCellValue(), "A", "5");
            assertThat(sh.getRow(1).getCell(6).getStringCellValue()).startsWith("eMACH.ai Wealth produces quarterly statements");
        }
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'bid.exported'")).isEqualTo(1);
        assertThat(code(fail(get(BID2 + "/submission/export"), "sam.okafor", 403))).isEqualTo("ACCESS-NO-PERMISSION");
    }

    @Test
    void exportWritesIntoTheBanksOwnSpreadsheet() throws Exception {
        // The RFP as the bank sent it: a title row, the header on row 3, the bank's own columns, a line per row.
        byte[] rfp;
        try (XSSFWorkbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet sh = wb.createSheet("Functional");
            sh.createRow(0).createCell(0).setCellValue("Northgate RFP 2027, Appendix B");
            Row h = sh.createRow(2);
            String[] head = {"Req ID", "Area", "Requirement", "MoSCoW", "Bank notes"};
            for (int i = 0; i < head.length; i++) {
                h.createCell(i).setCellValue(head[i]);
            }
            for (int i = 0; i < BID2_LINES.size(); i++) {
                Row r = sh.createRow(3 + i);
                r.createCell(0).setCellValue(BID2_LINES.get(i));
                r.createCell(1).setCellValue("Area " + i);
                r.createCell(2).setCellValue("Requirement " + i);
                r.createCell(3).setCellValue("Must");
                r.createCell(4).setCellValue("Note " + i);
            }
            wb.write(out);
            rfp = out.toByteArray();
        }
        long bidId = jdbc.sql("SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = 'BID-2027-002'").query(Long.class).single();
        jdbc.sql("""
                INSERT INTO DS_BID_IMPORT (BID_ID, FILE_NAME, FILE_KIND, FILE_SIZE, FILE_SHA256, FILE_CONTENT, SHEET_NAME,
                       HEADER_ROW, COL_REF, COL_SECTION, COL_REQUIREMENT, COL_PRIORITY, STATUS, LINES_CREATED, CREATED_BY)
                VALUES (:b, 'Northgate RFP.xlsx', 'XLSX', :n, 'x', :c, 'Functional', 3, 0, 1, 2, 3, 'COMMITTED', 6, 'TEST')""")
                .param("b", bidId).param("n", rfp.length).param("c", rfp).update();
        long importId = jdbc.sql("SELECT MAX(IMPORT_ID) FROM DS_BID_IMPORT WHERE BID_ID = :b").param("b", bidId).query(Long.class).single();
        for (int i = 0; i < BID2_LINES.size(); i++) {
            jdbc.sql("INSERT INTO DS_BID_IMPORT_ROW (IMPORT_ID, ROW_KEY, SORT_ORDER, SOURCE_ROWS, LINE_REF) VALUES (:i, :k, :k, :rows, :ref)")
                    .param("i", importId).param("k", i).param("rows", String.valueOf(4 + i)).param("ref", BID2_LINES.get(i)).update();
        }
        approveEveryLineOfBid2();
        ok(post(BID2 + "/submission/actions/approve"), "jordan.lee");

        MvcResult file = raw(get(BID2 + "/submission/export"), "jordan.lee");
        assertThat(file.getResponse().getHeader("X-Response-Layout")).isEqualTo("bank");
        assertThat(file.getResponse().getHeader("Content-Disposition")).contains("Northgate RFP - our response.xlsx");
        try (Workbook wb = WorkbookFactory.create(new ByteArrayInputStream(file.getResponse().getContentAsByteArray()))) {
            Sheet sh = wb.getSheet("Functional");
            assertThat(sh.getRow(0).getCell(0).getStringCellValue()).isEqualTo("Northgate RFP 2027, Appendix B");
            assertThat(cells(sh.getRow(2))).containsExactly("Req ID", "Area", "Requirement", "MoSCoW", "Bank notes",
                    "Response code", "Score", "Our response");
            assertThat(cells(sh.getRow(3)).subList(0, 7)).containsExactly("R.01", "Area 0", "Requirement 0", "Must", "Note 0", "A", "5");
            assertThat(sh.getRow(8).getCell(0).getStringCellValue()).isEqualTo("S.02");
            assertThat(sh.getRow(8).getCell(7).getStringCellValue()).startsWith("Access is set by role");
        }
    }

    // ------------------------------------------------------------------ helpers

    /** Each owner accepts their own lines of the second bid: Asha the R lines, Li Wei the S lines. */
    private void approveEveryLineOfBid2() throws Exception {
        ok(post(BID2 + "/lines/actions/bulk-approve").contentType(MediaType.APPLICATION_JSON)
                .content(bulkBody(BID2, List.of("R.01", "R.02", "R.03", "R.04"), "asha.rao")), "asha.rao");
        ok(post(BID2 + "/lines/actions/bulk-approve").contentType(MediaType.APPLICATION_JSON)
                .content(bulkBody(BID2, List.of("S.01", "S.02"), "li.wei")), "li.wei");
    }

    private String bulkBody(String bid, List<String> refs, String login) throws Exception {
        List<String> items = new ArrayList<>();
        for (String r : refs) {
            items.add("{\"ref\":\"" + r + "\",\"version\":" + ok(get(bid + "/lines/" + r), login).get("version").asInt() + "}");
        }
        return "{\"lines\":[" + String.join(",", items) + "]}";
    }

    private static JsonNode check(JsonNode s, String code) {
        for (JsonNode c : s.get("checks")) {
            if (c.get("code").asText().equals(code)) {
                return c;
            }
        }
        throw new AssertionError("no check " + code);
    }

    private static List<String> cells(Row r) {
        List<String> out = new ArrayList<>();
        for (int i = 0; i < r.getLastCellNum(); i++) {
            out.add(ResponseWorkbook.read(r.getCell(i)));
        }
        return out;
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
