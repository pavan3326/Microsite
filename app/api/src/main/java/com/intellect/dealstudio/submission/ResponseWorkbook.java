package com.intellect.dealstudio.submission;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The response in the bank's own spreadsheet (SC-D23). When the RFP came in as a spreadsheet, we write into that
 * workbook: the bank's sheet, header and columns stay as they were, and our three columns go to the right of the
 * header (response code, score, our response), on the row each line came from. Without an imported spreadsheet, the
 * layout is the RFP's own fields (reference, section, priority, requirement) followed by the same three columns.
 */
final class ResponseWorkbook {

    private static final Logger LOG = LoggerFactory.getLogger(ResponseWorkbook.class);

    /** Our three columns, in this order, after the bank's. */
    static final List<String> OUR_HEADERS = List.of("Response code", "Score", "Our response");
    static final List<String> PLAIN_HEADERS = List.of("Reference", "Section", "Priority", "Requirement");

    private ResponseWorkbook() {
    }

    /** One line as the bank receives it. Code and score are absent when the line has no fit. */
    record Answer(String ref, String section, String priority, String requirement, String code, BigDecimal score,
                  String answer) {
    }

    /** The file and how it was laid out: {@code bankLayout} is true when the bank's own workbook was used. */
    record Result(byte[] bytes, boolean bankLayout, int rowsWritten) {
    }

    static Result write(SubmissionDao.SourceFile source, List<SubmissionDao.SourceRow> rows, List<Answer> answers) {
        if (source != null && source.content() != null && ("XLSX".equals(source.kind()) || "XLS".equals(source.kind()))
                && source.headerRow() != null) {
            try {
                return intoBankWorkbook(source, rows, answers);
            } catch (IOException | RuntimeException e) {
                // The original cannot be reopened (corrupt, password, unusual format): fall back to the plain layout
                // rather than fail the export. Logged without file content.
                LOG.warn("Could not write into the imported RFP workbook ({}); using the plain layout", e.getClass().getSimpleName());
            }
        }
        return plain(answers);
    }

    private static Result intoBankWorkbook(SubmissionDao.SourceFile source, List<SubmissionDao.SourceRow> rows,
                                           List<Answer> answers) throws IOException {
        try (Workbook wb = WorkbookFactory.create(new ByteArrayInputStream(source.content()))) {
            Sheet sheet = source.sheetName() != null && wb.getSheet(source.sheetName()) != null
                    ? wb.getSheet(source.sheetName()) : wb.getSheetAt(0);
            int headerIdx = source.headerRow() - 1;   // HEADER_ROW is the spreadsheet's 1-based row number
            Row header = sheet.getRow(headerIdx);
            if (header == null) {
                header = sheet.createRow(headerIdx);
            }
            // Our columns go after the widest row from the header down, so nothing the bank wrote past its headers
            // (unlabelled notes, later-filled columns) is overwritten.
            int first = Math.max(0, header.getLastCellNum());
            for (int r = headerIdx + 1; r <= sheet.getLastRowNum(); r++) {
                Row row = sheet.getRow(r);
                if (row != null) {
                    first = Math.max(first, row.getLastCellNum());
                }
            }
            CellStyle head = headerStyle(wb, header);
            for (int i = 0; i < OUR_HEADERS.size(); i++) {
                Cell c = header.createCell(first + i, CellType.STRING);
                c.setCellValue(OUR_HEADERS.get(i));
                c.setCellStyle(head);
            }
            Map<String, Answer> byRef = new LinkedHashMap<>();
            answers.forEach(a -> byRef.put(a.ref(), a));
            Map<Integer, List<Answer>> byRow = new LinkedHashMap<>();
            for (SubmissionDao.SourceRow r : rows) {
                Answer a = r.lineRef() == null ? null : byRef.get(r.lineRef());
                Integer rowNo = firstRow(r.sourceRows());
                if (a != null && rowNo != null) {
                    byRow.computeIfAbsent(rowNo, k -> new ArrayList<>()).add(a);
                }
            }
            CellStyle wrap = wrapStyle(wb);
            CellStyle num = numberStyle(wb);
            int written = 0;
            for (Map.Entry<Integer, List<Answer>> e : byRow.entrySet()) {
                Row row = sheet.getRow(e.getKey() - 1);
                if (row == null) {
                    row = sheet.createRow(e.getKey() - 1);
                }
                List<Answer> as = e.getValue();
                // A row the bid manager split into several lines carries each answer, marked with its reference.
                Answer a = as.get(0);
                String text = as.size() == 1 ? nz(a.answer())
                        : String.join("\n\n", as.stream().map(x -> x.ref() + ": " + nz(x.answer())).toList());
                String code = as.size() == 1 ? a.code()
                        : String.join(", ", as.stream().map(x -> x.code() == null ? "" : x.code()).toList());
                writeOurs(row, first, code, as.size() == 1 ? a.score() : null, text, wrap, num);
                written += as.size();
            }
            // A line with no row in the bank's sheet (added during the bid, or a row we could not place) still goes:
            // below the bank's data, with its reference and requirement, so the response is never short.
            java.util.Set<String> placed = new java.util.HashSet<>();
            byRow.values().forEach(as -> as.forEach(x -> placed.add(x.ref())));
            List<Answer> rest = answers.stream().filter(x -> !placed.contains(x.ref())).toList();
            if (!rest.isEmpty()) {
                int at = sheet.getLastRowNum() + 2;
                text(sheet.createRow(at++), 0, "Lines added during the response", head);
                for (Answer x : rest) {
                    Row row = sheet.createRow(at++);
                    text(row, 0, x.ref(), null);
                    if (first > 1) {
                        text(row, 1, x.requirement(), wrap);
                    }
                    writeOurs(row, first, x.code(), x.score(), nz(x.answer()), wrap, num);
                    written++;
                }
                LOG.info("Export: {} lines had no row in the bank's sheet and were added below its data", rest.size());
            }
            sheet.setColumnWidth(first, 14 * 256);
            sheet.setColumnWidth(first + 1, 8 * 256);
            sheet.setColumnWidth(first + 2, 80 * 256);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            wb.write(out);
            return new Result(out.toByteArray(), true, written);
        }
    }

    private static Result plain(List<Answer> answers) {
        try (XSSFWorkbook wb = new XSSFWorkbook()) {
            Sheet sheet = wb.createSheet("Response");
            Row header = sheet.createRow(0);
            CellStyle head = headerStyle(wb, null);
            List<String> headers = new ArrayList<>(PLAIN_HEADERS);
            headers.addAll(OUR_HEADERS);
            for (int i = 0; i < headers.size(); i++) {
                Cell c = header.createCell(i, CellType.STRING);
                c.setCellValue(headers.get(i));
                c.setCellStyle(head);
            }
            CellStyle wrap = wrapStyle(wb);
            CellStyle num = numberStyle(wb);
            int r = 1;
            for (Answer a : answers) {
                Row row = sheet.createRow(r++);
                text(row, 0, a.ref(), null);
                text(row, 1, a.section(), null);
                text(row, 2, a.priority(), null);
                text(row, 3, a.requirement(), wrap);
                writeOurs(row, PLAIN_HEADERS.size(), a.code(), a.score(), nz(a.answer()), wrap, num);
            }
            sheet.createFreezePane(0, 1);
            int[] widths = {12, 28, 10, 60, 14, 8, 80};
            for (int i = 0; i < widths.length; i++) {
                sheet.setColumnWidth(i, widths[i] * 256);
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            wb.write(out);
            return new Result(out.toByteArray(), false, answers.size());
        } catch (IOException e) {
            throw new IllegalStateException("Could not write the response workbook", e);
        }
    }

    private static void writeOurs(Row row, int first, String code, BigDecimal score, String answer, CellStyle wrap,
                                  CellStyle num) {
        text(row, first, code, null);
        if (score != null) {
            Cell c = row.createCell(first + 1, CellType.NUMERIC);
            c.setCellValue(score.doubleValue());
            c.setCellStyle(num);
        } else {
            row.createCell(first + 1, CellType.BLANK);   // no fit: blank, never a zero
        }
        text(row, first + 2, answer, wrap);
    }

    private static void text(Row row, int col, String v, CellStyle style) {
        Cell c = row.createCell(col, v == null ? CellType.BLANK : CellType.STRING);
        if (v != null) {
            c.setCellValue(v);
        }
        if (style != null) {
            c.setCellStyle(style);
        }
    }

    /** "14" or "14,15" (merged rows): the first spreadsheet row, 1-based. */
    static Integer firstRow(String sourceRows) {
        if (sourceRows == null) {
            return null;
        }
        String first = sourceRows.split(",")[0].strip();
        try {
            int n = Integer.parseInt(first);
            return n > 0 ? n : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    /** Our header cells look like the bank's: copy its style when it has one, else bold. */
    private static CellStyle headerStyle(Workbook wb, Row bankHeader) {
        if (bankHeader != null && bankHeader.getLastCellNum() > 0) {
            Cell last = bankHeader.getCell(bankHeader.getLastCellNum() - 1);
            if (last != null && last.getCellStyle() != null) {
                CellStyle s = wb.createCellStyle();
                s.cloneStyleFrom(last.getCellStyle());
                return s;
            }
        }
        CellStyle s = wb.createCellStyle();
        Font f = wb.createFont();
        f.setBold(true);
        s.setFont(f);
        return s;
    }

    private static CellStyle wrapStyle(Workbook wb) {
        CellStyle s = wb.createCellStyle();
        s.setWrapText(true);
        s.setVerticalAlignment(VerticalAlignment.TOP);
        return s;
    }

    private static CellStyle numberStyle(Workbook wb) {
        CellStyle s = wb.createCellStyle();
        s.setAlignment(HorizontalAlignment.RIGHT);
        s.setVerticalAlignment(VerticalAlignment.TOP);
        return s;
    }

    /** Reads a cell as text, for tests and checks. */
    static String read(Cell c) {
        return c == null ? null : new DataFormatter(Locale.UK).formatCellValue(c);
    }
}
