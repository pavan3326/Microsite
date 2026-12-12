package com.intellect.dealstudio.ai.usecase;

import java.nio.charset.StandardCharsets;
import java.util.List;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;

/**
 * Test helper (AI use-case framework, 11-Dec-2026): writes an RFP import with mapped rows for the demo bid
 * BID-2027-001 (spine-linked to OPP-2027-014 / Ashcombe & Hale), exactly as the bid set-up import preview stores
 * them (DS_BID_IMPORT + DS_BID_IMPORT_ROW). Each test runs in a rolled-back transaction.
 */
final class RfpImportFixture {

    record Row(String lineRef, String section, String priority, String text, String sourceRows) {}

    private RfpImportFixture() {}

    static long bidId(JdbcClient jdbc) {
        return jdbc.sql("SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = 'BID-2027-001'").query(Long.class).single();
    }

    /** Inserts a MAPPED import (previous open imports become REPLACED, like BidSetupDao.replaceOpenImports). */
    static long insertImport(JdbcClient jdbc, String fileName, String sheet, List<Row> rows) {
        long bidId = bidId(jdbc);
        jdbc.sql("UPDATE DS_BID_IMPORT SET STATUS = 'REPLACED' WHERE BID_ID = :b AND STATUS IN ('UPLOADED','MAPPED')")
                .param("b", bidId).update();
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO DS_BID_IMPORT (BID_ID, FILE_NAME, FILE_KIND, FILE_SIZE, FILE_SHA256, FILE_CONTENT, SHEET_NAME,
                                           HEADER_ROW, COL_REF, COL_SECTION, COL_REQUIREMENT, COL_PRIORITY, STATUS, CREATED_BY)
                VALUES (:b, :fn, 'XLSX', 10, :sha, :c, :sheet, 1, 1, 2, 3, 4, 'MAPPED', 'test')""")
                .param("b", bidId).param("fn", fileName)
                .param("sha", String.format("%064d", Math.abs(fileName.hashCode())))
                .param("c", "fixture".getBytes(StandardCharsets.UTF_8)).param("sheet", sheet)
                .update(kh, "IMPORT_ID");
        long importId = kh.getKey().longValue();
        int k = 0;
        for (Row r : rows) {
            k++;
            jdbc.sql("""
                    INSERT INTO DS_BID_IMPORT_ROW (IMPORT_ID, ROW_KEY, SORT_ORDER, SOURCE_ROWS, LINE_REF, SECTION_TEXT,
                                                   SECTION_CODE, PRIORITY, REQUIREMENT_TEXT, ORIGIN)
                    VALUES (:i, :k, :s, :src, :ref, :sec, NULL, :p, :t, 'FILE')""")
                    .param("i", importId).param("k", k).param("s", k).param("src", r.sourceRows())
                    .param("ref", r.lineRef()).param("sec", r.section()).param("p", r.priority()).param("t", r.text())
                    .update();
        }
        return importId;
    }

    static long importRowId(JdbcClient jdbc, long importId, String lineRef) {
        return jdbc.sql("SELECT IMPORT_ROW_ID FROM DS_BID_IMPORT_ROW WHERE IMPORT_ID = :i AND LINE_REF = :r")
                .param("i", importId).param("r", lineRef).query(Long.class).single();
    }
}
