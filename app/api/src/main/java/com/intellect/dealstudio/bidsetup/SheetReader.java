package com.intellect.dealstudio.bidsetup;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;

/**
 * Reads the bank's requirement spreadsheet into a grid of text: the first sheet of an xlsx or xls workbook (Apache
 * POI, cells as Excel shows them), or a csv file (UTF-8, comma, semicolon or tab, quoted fields). Empty rows are
 * dropped; every kept row keeps its spreadsheet row number, so a person can find it in the bank's file.
 *
 * <p>The web app's stand-in reads xlsx and csv the same way (bid-setup/sheet.ts); keep the two together.
 */
public final class SheetReader {

    public static final long MAX_BYTES = 10L * 1024 * 1024;
    public static final int MAX_ROWS = 5000;
    public static final int MAX_COLUMNS = 60;

    private SheetReader() {
    }

    public record GridRow(int rowNo, List<String> cells) {
    }

    public record Grid(String sheetName, List<GridRow> rows) {
        public int width() {
            return rows.stream().mapToInt(r -> r.cells().size()).max().orElse(0);
        }
    }

    /** XLSX, XLS or CSV from the file name, checked against the file's first bytes. */
    public static String kindOf(String fileName, byte[] bytes) {
        String n = fileName == null ? "" : fileName.toLowerCase(Locale.ROOT).strip();
        String kind = n.endsWith(".xlsx") ? "XLSX" : n.endsWith(".xls") ? "XLS" : n.endsWith(".csv") ? "CSV" : null;
        if (kind == null) {
            throw new ApiException(ErrorCode.IMPORT_FILE_TYPE,
                    "Upload the RFP as an Excel workbook (xlsx or xls) or a csv file.", "file");
        }
        boolean zip = bytes.length >= 4 && bytes[0] == 'P' && bytes[1] == 'K';
        boolean ole = bytes.length >= 8 && (bytes[0] & 0xFF) == 0xD0 && (bytes[1] & 0xFF) == 0xCF && (bytes[2] & 0xFF) == 0x11
                && (bytes[3] & 0xFF) == 0xE0;
        if (("XLSX".equals(kind) && !zip) || ("XLS".equals(kind) && !ole) || ("CSV".equals(kind) && (zip || ole))) {
            throw new ApiException(ErrorCode.IMPORT_UNREADABLE,
                    "This file is not the kind its name says. Save it again from Excel and upload that copy.", "file");
        }
        return kind;
    }

    public static Grid read(String kind, byte[] bytes) {
        Grid g = "CSV".equals(kind) ? csv(bytes) : workbook(bytes);
        if (g.rows().isEmpty()) {
            throw new ApiException(ErrorCode.IMPORT_UNREADABLE, "The first sheet of this file is empty.", "file");
        }
        if (g.rows().size() > MAX_ROWS) {
            throw new ApiException(ErrorCode.IMPORT_UNREADABLE,
                    "This file has more than 5,000 rows. Split it by section and import each part.", "file");
        }
        if (g.width() > MAX_COLUMNS) {
            throw new ApiException(ErrorCode.IMPORT_UNREADABLE,
                    "This file has more than 60 columns. Keep the requirement columns and upload again.", "file");
        }
        return g;
    }

    private static Grid workbook(byte[] bytes) {
        try (Workbook wb = WorkbookFactory.create(new ByteArrayInputStream(bytes))) {
            if (wb.getNumberOfSheets() == 0) {
                throw new ApiException(ErrorCode.IMPORT_UNREADABLE, "The first sheet of this file is empty.", "file");
            }
            Sheet sheet = wb.getSheetAt(0);
            DataFormatter fmt = new DataFormatter(Locale.UK);
            // A formula cell reads as the value Excel last showed (its cached result), never as the formula text.
            fmt.setUseCachedValuesForFormulaCells(true);
            List<GridRow> rows = new ArrayList<>();
            for (Row r : sheet) {
                if (rows.size() > MAX_ROWS) {
                    break;
                }
                List<String> cells = new ArrayList<>();
                int last = Math.min(r.getLastCellNum(), MAX_COLUMNS + 1);
                for (int c = 0; c < last; c++) {
                    Cell cell = r.getCell(c, Row.MissingCellPolicy.RETURN_BLANK_AS_NULL);
                    cells.add(clean(cell == null ? "" : fmt.formatCellValue(cell)));
                }
                addRow(rows, r.getRowNum() + 1, cells);
            }
            return new Grid(sheet.getSheetName(), rows);
        } catch (ApiException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            throw new ApiException(ErrorCode.IMPORT_UNREADABLE,
                    "We could not read this workbook. If it has a password, remove it and upload again.", "file");
        }
    }

    static Grid csv(byte[] bytes) {
        String text = new String(bytes, StandardCharsets.UTF_8);
        if (text.startsWith("﻿")) {
            text = text.substring(1);
        }
        char sep = separator(text);
        List<GridRow> rows = new ArrayList<>();
        List<String> cells = new ArrayList<>();
        StringBuilder cell = new StringBuilder();
        boolean quoted = false;
        int rowNo = 1;
        int startRow = 1;
        for (int i = 0; i < text.length(); i++) {
            char ch = text.charAt(i);
            if (quoted) {
                if (ch == '"') {
                    if (i + 1 < text.length() && text.charAt(i + 1) == '"') {
                        cell.append('"');
                        i++;
                    } else {
                        quoted = false;
                    }
                } else {
                    if (ch == '\n') {
                        rowNo++;
                    }
                    cell.append(ch);
                }
            } else if (ch == '"' && cell.isEmpty()) {
                quoted = true;
            } else if (ch == sep) {
                cells.add(clean(cell.toString()));
                cell.setLength(0);
            } else if (ch == '\n' || ch == '\r') {
                if (ch == '\r' && i + 1 < text.length() && text.charAt(i + 1) == '\n') {
                    i++;
                }
                cells.add(clean(cell.toString()));
                cell.setLength(0);
                addRow(rows, startRow, cells);
                cells = new ArrayList<>();
                rowNo++;
                startRow = rowNo;
                if (rows.size() > MAX_ROWS) {
                    break;
                }
            } else {
                cell.append(ch);
            }
        }
        if (!cell.isEmpty() || !cells.isEmpty()) {
            cells.add(clean(cell.toString()));
            addRow(rows, startRow, cells);
        }
        return new Grid(null, rows);
    }

    /** The separator the first line uses most: comma, semicolon or tab. */
    private static char separator(String text) {
        int end = text.indexOf('\n');
        String first = end < 0 ? text : text.substring(0, end);
        int commas = count(first, ','), semis = count(first, ';'), tabs = count(first, '\t');
        if (tabs > commas && tabs > semis) {
            return '\t';
        }
        return semis > commas ? ';' : ',';
    }

    private static int count(String s, char c) {
        int n = 0;
        for (int i = 0; i < s.length(); i++) {
            if (s.charAt(i) == c) {
                n++;
            }
        }
        return n;
    }

    private static void addRow(List<GridRow> rows, int rowNo, List<String> cells) {
        int last = cells.size();
        while (last > 0 && cells.get(last - 1).isEmpty()) {
            last--;
        }
        if (last > 0) {
            rows.add(new GridRow(rowNo, List.copyOf(cells.subList(0, last))));
        }
    }

    /** Line endings as \n, non-breaking spaces as spaces, outer space trimmed. */
    static String clean(String s) {
        return s.replace("\r\n", "\n").replace('\r', '\n').replace(' ', ' ').strip();
    }
}
