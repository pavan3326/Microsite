package com.intellect.dealstudio.bidsetup;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.intellect.dealstudio.bidsetup.BidSetupDao.Row;
import com.intellect.dealstudio.bidsetup.ImportRows.Mapping;
import com.intellect.dealstudio.bidsetup.ImportRows.Section;
import com.intellect.dealstudio.bidsetup.SheetReader.Grid;

class ImportRowsTest {

    static final List<Section> SECTIONS = List.of(new Section("A", "Client onboarding and KYC"),
            new Section("B", "Portfolio management and mandates"));

    @Test
    void csvWithQuotesNewlinesAndASemicolonSeparator() {
        Grid g = SheetReader.csv("﻿Ref;Text\n\"A.01\";\"Line one,\nstill one\"\n\n;\nA.02;Two\n".getBytes(StandardCharsets.UTF_8));
        assertThat(g.rows()).hasSize(3);
        assertThat(g.rows().get(1).cells()).containsExactly("A.01", "Line one,\nstill one");
        assertThat(g.rows().get(2).rowNo()).isEqualTo(6);
    }

    @Test
    void headerIsTheFirstRowWithTwoFilledCellsAndColumnsAreSuggestedFromIt() {
        Grid g = SheetReader.csv("Bank RFP\nNotes go here\nRequirement ID,Area,Description,MoSCoW\nA.01,A,Do it,Must\n".getBytes());
        int h = ImportRows.detectHeader(g);
        assertThat(h).isEqualTo(3);
        Mapping m = ImportRows.suggest(g, h);
        assertThat(m.reference()).isZero();
        assertThat(m.section()).isEqualTo(1);
        assertThat(m.requirement()).isEqualTo(2);
        assertThat(m.priority()).isEqualTo(3);
        assertThat(ImportRows.letter(0)).isEqualTo("A");
        assertThat(ImportRows.letter(27)).isEqualTo("AB");
    }

    @Test
    void sectionsMatchByCodeNameOrReferencePrefix() {
        assertThat(ImportRows.resolveSection("Client Onboarding and KYC", "X1", SECTIONS)).isEqualTo("A");
        assertThat(ImportRows.resolveSection("B. Portfolio management and mandates", null, SECTIONS)).isEqualTo("B");
        assertThat(ImportRows.resolveSection("Section b", null, SECTIONS)).isEqualTo("B");
        assertThat(ImportRows.resolveSection("", "A.17", SECTIONS)).isEqualTo("A");
        assertThat(ImportRows.resolveSection("Payments", "A.17", SECTIONS)).isNull();
        // 10 Dec 2026: letters straight into digits, as many bank sheets number their lines.
        assertThat(ImportRows.resolveSection("", "A1", SECTIONS)).isEqualTo("A");
        assertThat(ImportRows.resolveSection("", "b12", SECTIONS)).isEqualTo("B");
        assertThat(ImportRows.resolveSection("", "Z9", SECTIONS)).isNull();
    }

    @Test
    void theBanksSectionHeadingsAreSkippedNotFlagged() {
        Grid g = SheetReader.csv("Ref,Objective\nA. Client & party records,\nA1,Hold one record\nA2,\nB. Reference data,\nB1,Keep instruments\n".getBytes());
        List<Row> rows = ImportRows.build(g, new Mapping(1, 0, null, 1, null), SECTIONS);
        assertThat(rows).extracting(Row::ref).containsExactly("A1", "A2", "B1");
        // A real line with its requirement missing is still flagged.
        assertThat(ImportRows.problems(rows).get(rows.get(1).key())).contains("noRequirement");
        assertThat(ImportRows.isHeading("1. Prospect management")).isTrue();
        assertThat(ImportRows.isHeading("A1")).isFalse();
        assertThat(ImportRows.isHeading("A.01")).isFalse();
    }

    @Test
    void ourOwnAnswerColumnsAreNeverGuessedAsTheBanks() {
        // The shape of a returned response sheet: the bank's reference and objective, then our columns.
        Grid g = SheetReader.csv("Ref,Objective,Response,Notes,SPOC,Internal Fitment,Intellect Modules\nA1,Hold one record,S,x,y,Available,Wealth\n".getBytes());
        Mapping m = ImportRows.suggest(g, 1);
        assertThat(m.reference()).isEqualTo(0);
        assertThat(m.requirement()).isEqualTo(1);
        assertThat(m.section()).isNull();
        Grid scope = SheetReader.csv("2.0,Scope of Work,Intellect Response,SPOC\n2.1,Open accounts,We do,L\n".getBytes());
        assertThat(ImportRows.suggest(scope, 1).requirement()).isEqualTo(1);
    }

    @Test
    void problemsAndSuggestions() {
        List<Row> rows = Arrays.asList(
                row(1, "A.01", "A", "Shall do X. A.02 Shall do Y."),
                row(2, null, "A", "and the rest of it."),
                row(3, "A.03", null, "Shall do Z."),
                row(4, "A.03", "A", null));
        var p = ImportRows.problems(rows);
        assertThat(p.get(1L)).containsExactly("looksMerged");
        assertThat(p.get(2L)).containsExactly("noReference");
        assertThat(p.get(3L)).containsExactly("duplicateReference", "unknownSection");
        assertThat(p.get(4L)).containsExactly("duplicateReference", "noRequirement");
        var s1 = ImportRows.suggestion(rows.get(0), null);
        assertThat(s1.kind()).isEqualTo("split");
        assertThat(s1.at()).isEqualTo(12);
        assertThat(s1.ref()).isEqualTo("A.02");
        var s2 = ImportRows.suggestion(rows.get(1), rows.get(0));
        assertThat(s2.kind()).isEqualTo("merge");
        assertThat(s2.with()).isEqualTo(1L);
    }

    @Test
    void aSplitMustKeepTheBanksWords() {
        String o = "Shall do X. A.02 Shall do Y.";
        assertThat(ImportRows.keepsText(o, Arrays.asList("A.01", "A.02"), List.of("Shall do X.", "Shall do Y."))).isTrue();
        assertThat(ImportRows.keepsText(o, Arrays.asList("A.01", "A.02"), List.of("Shall do X.", "A.02 Shall do Y."))).isTrue();
        assertThat(ImportRows.keepsText(o, Arrays.asList("A.01", "A.02"), List.of("Shall do X.", "Shall do Y and Z."))).isFalse();
        assertThat(ImportRows.keepsText(o, Arrays.asList("A.01", null), List.of("Shall do X.", "Shall do Y."))).isFalse();
        assertThat(ImportRows.keepsText(o, Arrays.asList("A.01", "A.02"), List.of("Shall do", "Shall do Y."))).isFalse();
    }

    @Test
    void lengthsAreCountedAsTheLineTableStoresThem() {
        // 15 Arabic letters are about 28 bytes: over the 20 the line's priority column holds.
        List<Row> rows = List.of(new Row(1, 1, "4", "A.01", "A", "A", "ضروري جداً جداًا",
                "Shall do X.", "FILE"));
        assertThat(ImportRows.problems(rows).get(1L)).containsExactly("longPriority");
    }

    @Test
    void aFormulaCellReadsAsTheValueExcelShows() throws Exception {
        var out = new java.io.ByteArrayOutputStream();
        try (var wb = new org.apache.poi.xssf.usermodel.XSSFWorkbook()) {
            var sh = wb.createSheet("RFP");
            var head = sh.createRow(0);
            head.createCell(0).setCellValue("Ref");
            head.createCell(1).setCellValue("Text");
            var r = sh.createRow(1);
            r.createCell(0).setCellFormula("\"A.\"&TEXT(ROW()-1,\"00\")");
            r.createCell(1).setCellValue("Onboard joint clients.");
            wb.getCreationHelper().createFormulaEvaluator().evaluateAll();
            wb.write(out);
        }
        Grid g = SheetReader.read("XLSX", out.toByteArray());
        assertThat(g.rows().get(1).cells().get(0)).isEqualTo("A.01");
    }

    private static Row row(long key, String ref, String section, String text) {
        return new Row(key, (int) key, String.valueOf(key + 3), ref, section, section, null, text, "FILE");
    }
}
