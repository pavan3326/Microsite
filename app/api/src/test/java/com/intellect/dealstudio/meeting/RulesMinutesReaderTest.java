package com.intellect.dealstudio.meeting;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayOutputStream;
import java.time.LocalDate;
import java.util.List;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.Test;

import com.intellect.dealstudio.meeting.MinutesReader.Context;
import com.intellect.dealstudio.meeting.MinutesReader.Draft;
import com.intellect.dealstudio.meeting.MinutesReader.Member;

/** The rules-based reader on its own: what it finds, and what it leaves blank rather than guess. */
class RulesMinutesReaderTest {

    static final List<Member> TEAM = List.of(new Member(1, "asha.rao", "Asha Rao"), new Member(2, "li.wei", "Li Wei"),
            new Member(3, "daniel.mensah", "Daniel Mensah"), new Member(4, "dan.cole", "Dan Cole"));
    static final Context CTX = new Context(TEAM, LocalDate.of(2026, 12, 9));
    final RulesMinutesReader reader = new RulesMinutesReader();
    final TextExtractor extractor = new TextExtractor();

    Draft read(String text) {
        return reader.read(TextExtractor.plain(text), CTX);
    }

    @Test
    void aPipeTableWithActionOwnerAndDueColumnsBecomesActions() {
        Draft d = read("""
                Notes
                We agreed the plan.

                | Action | Owner | Due |
                | --- | --- | --- |
                | Draft section B | ASHA   RAO | 2026-12-18 |
                | Check releases | Daniel Mensah | 3 Jan |
                """);
        assertThat(d.summary()).isEqualTo("We agreed the plan.");
        assertThat(d.actions()).hasSize(2);
        assertThat(d.actions().get(0).ownerId()).isEqualTo(1L);
        assertThat(d.actions().get(0).sourceLine()).isEqualTo(6);
        assertThat(d.actions().get(1).dueDate()).as("no year, before the meeting: next year").isEqualTo(LocalDate.of(2027, 1, 3));
        assertThat(d.actions().get(1).sourceLine()).isEqualTo(7);
    }

    @Test
    void weekdaysAndAmbiguousFirstNamesAreLeftBlank() {
        Draft d = read("""
                Actions
                - Dan to call the bank by Friday
                - Li Wei to send the diagram, due 18/12/2026
                """);
        assertThat(d.actions().get(0).ownerId()).as("two people are called Dan").isNull();
        assertThat(d.actions().get(0).dueDate()).isNull();
        assertThat(d.actions().get(1).ownerId()).isEqualTo(2L);
        assertThat(d.actions().get(1).dueDate()).isEqualTo(LocalDate.of(2026, 12, 18));
    }

    @Test
    void prefixedLinesAreFoundAnywhere() {
        Draft d = read("""
                Some talk first.
                AP: owner: Asha Rao; due: 2026-12-20; update the tracker
                Decision: we bid on the full scope because the bank asked for one supplier
                """);
        assertThat(d.actions()).hasSize(1);
        assertThat(d.actions().get(0).ownerId()).isEqualTo(1L);
        assertThat(d.actions().get(0).dueDate()).isEqualTo(LocalDate.of(2026, 12, 20));
        assertThat(d.decisions().get(0).text()).isEqualTo("we bid on the full scope");
        assertThat(d.decisions().get(0).reason()).isEqualTo("the bank asked for one supplier");
        assertThat(d.decisions().get(0).sourceLine()).isEqualTo(3);
    }

    @Test
    void aPdfIsReadThroughPdfBox() throws Exception {
        byte[] pdf;
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                cs.setLeading(16);
                cs.newLineAtOffset(72, 700);
                cs.showText("Action: Li Wei to send the API list by 16 Dec 2026");
                cs.newLine();
                cs.showText("Decision: lead with the event stream");
                cs.endText();
            }
            doc.save(out);
            pdf = out.toByteArray();
        }
        MinutesText t = extractor.extract(extractor.kindOf("minutes.pdf", pdf), pdf);
        Draft d = reader.read(t, CTX);
        assertThat(d.actions()).hasSize(1);
        assertThat(d.actions().get(0).ownerId()).isEqualTo(2L);
        assertThat(d.actions().get(0).dueDate()).isEqualTo(LocalDate.of(2026, 12, 16));
        assertThat(d.decisions()).hasSize(1);
    }

    @Test
    void linesIndentedWithATabAreStillReadAsLines() {
        Draft d = read("Actions\n\t- Asha Rao to draft section B by 18 Dec\n\t- Li Wei to confirm the API by 20 Dec\n");
        assertThat(d.actions()).hasSize(2);
        assertThat(d.actions().get(0).ownerId()).isEqualTo(1L);
        assertThat(d.actions().get(1).dueDate()).isEqualTo(LocalDate.of(2026, 12, 20));
    }
}
