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
    void aDateWrittenInTheMinutesAnchorsADayWithNoYear() {
        // Recorded on 20 Jan 2027, but the minutes say they were held on 9 December 2026: "18 Dec" is that December,
        // not December 2027.
        Context late = new Context(TEAM, LocalDate.of(2027, 1, 20));
        Draft d = reader.read(TextExtractor.plain("""
                Solution review
                Date: 9 December 2026

                Actions
                - Li Wei to send the diagram, due 18 Dec
                """), late);
        assertThat(d.actions().get(0).dueDate()).isEqualTo(LocalDate.of(2026, 12, 18));
        // With no date line, the meeting record's date decides: the next 18 Dec after 20 Jan 2027.
        Draft plain = reader.read(TextExtractor.plain("""
                Actions
                - Li Wei to send the diagram, due 18 Dec
                """), late);
        assertThat(plain.actions().get(0).dueDate()).isEqualTo(LocalDate.of(2027, 12, 18));
        // A date line with no year is not trusted over the meeting's own date.
        Draft noYear = reader.read(TextExtractor.plain("""
                Date: 9 December
                Actions
                - Li Wei to send the diagram, due 18 Dec
                """), late);
        assertThat(noYear.actions().get(0).dueDate()).isEqualTo(LocalDate.of(2027, 12, 18));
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

    // ------------------------------------------------------------------ the action text without the owner and date

    @Test
    void theOwnerAndDateTakenOutOfAnActionLineAreRemovedFromItsText() {
        Draft d = read("""
                Actions
                - Li Wei to book the pricing review by 12 Dec 2026
                - owner: Asha Rao; due: 2026-12-20; update the tracker
                - Send the API list (owner: Li Wei, due 18/12/2026)
                - @Asha draft section B on 18 Dec.
                - Ask @Asha to draft section C
                - Dan to call the bank by Friday
                """);
        assertThat(d.actions()).extracting(MinutesReader.DraftAction::text).containsExactly(
                "Book the pricing review",
                "Update the tracker",
                "Send the API list",
                "Draft section B.",
                "Ask @Asha to draft section C",
                "Dan to call the bank by Friday");
        assertThat(d.actions().get(0).ownerId()).isEqualTo(2L);
        assertThat(d.actions().get(0).ownerRaw()).as("the phrase stays in the raw text").isEqualTo("Li Wei");
        assertThat(d.actions().get(0).dueDate()).isEqualTo(LocalDate.of(2026, 12, 12));
        assertThat(d.actions().get(0).dueRaw()).isEqualTo("12 Dec 2026");
        assertThat(d.actions().get(0).sourceLine()).as("the source line is kept").isEqualTo(2);
        assertThat(d.actions().get(2).ownerId()).isEqualTo(2L);
        assertThat(d.actions().get(2).dueDate()).isEqualTo(LocalDate.of(2026, 12, 18));
        assertThat(d.actions().get(3).ownerId()).isEqualTo(1L);
        assertThat(d.actions().get(3).dueDate()).isEqualTo(LocalDate.of(2026, 12, 18));
        assertThat(d.actions().get(4).ownerId()).as("a name inside the sentence is kept in it").isEqualTo(1L);
        assertThat(d.actions().get(5).ownerId()).as("nothing placed, nothing removed").isNull();
    }

    @Test
    void aSpeakersIWillIsRemovedWithTheDate() {
        MinutesText t = TextExtractor.plain("Li Wei: Action: I will send the API list by 16 Dec 2026");
        Draft d = reader.read(t, CTX);
        assertThat(d.actions().get(0).text()).isEqualTo("Send the API list");
        assertThat(d.actions().get(0).ownerId()).isEqualTo(2L);
    }

    @Test
    void tableActionsKeepTheirTextAsWritten() {
        Draft d = read("""
                | Action | Owner | Due |
                | Li Wei to check the release by 3 Jan | Li Wei | 3 Jan |
                """);
        assertThat(d.actions().get(0).text()).isEqualTo("Li Wei to check the release by 3 Jan");
    }

    @Test
    void tidyingTheSeamsNeverLeavesAnEmptyAction() {
        assertThat(RulesMinutesReader.without("Li Wei by 12 Dec", List.of(new int[] {0, 16}))).isEqualTo("Li Wei by 12 Dec");
        assertThat(RulesMinutesReader.without("send it, due 3 Jan.", List.of(new int[] {9, 18}))).isEqualTo("send it.");
        assertThat(RulesMinutesReader.without("eMACH demo by 12 Dec", List.of(new int[] {11, 20}))).isEqualTo("eMACH demo");
        assertThat(RulesMinutesReader.without("as is", List.of())).isEqualTo("as is");
    }

    @Test
    void aDateInsideTheTaskStaysInTheText() {
        Draft d = read("""
                Actions
                - Asha Rao to re-run the 30/09/2026 valuation for the bank
                - Li Wei to send the pack 18 Dec
                """);
        assertThat(d.actions().get(0).text()).isEqualTo("Re-run the 30/09/2026 valuation for the bank");
        assertThat(d.actions().get(0).dueDate()).as("still read as the due date").isEqualTo(LocalDate.of(2026, 9, 30));
        assertThat(d.actions().get(1).text()).isEqualTo("Send the pack");
    }

    @Test
    void aPresentLineUnderActionsIsStillAnAction() {
        Draft d = read("""
                Actions
                - Present: revised pricing to the CFO by 18 Dec
                """);
        assertThat(d.actions()).hasSize(1);
        assertThat(d.attendees()).isEmpty();
    }

    @Test
    void aRoleAfterADashStaysWithItsPerson() {
        Draft d = read("Attendees: Asha Rao - Head of Sales and Marketing, Li Wei & Daniel Mensah");
        assertThat(d.attendees()).extracting(MinutesReader.DraftAttendee::name)
                .containsExactly("Asha Rao", "Li Wei", "Daniel Mensah");
    }

    // ------------------------------------------------------------------ attendees

    @Test
    void anAttendeesLineIsMatchedToTheTeamAndUnknownNamesAreFlagged() {
        Draft d = read("""
                Attendees: Asha Rao (Functional lead), li wei, Priya Nair - bank CIO; Daniel Mensah and Asha Rao
                Summary
                We met.
                """);
        assertThat(d.attendees()).extracting(MinutesReader.DraftAttendee::name)
                .containsExactly("Asha Rao", "li wei", "Priya Nair", "Daniel Mensah");
        assertThat(d.attendees()).extracting(MinutesReader.DraftAttendee::userId).containsExactly(1L, 2L, null, 3L);
        assertThat(d.attendees()).allMatch(a -> a.sourceLine() == 1);
        assertThat(d.summary()).isEqualTo("We met.");
    }

    @Test
    void theListUnderAnAttendeesHeadingIsRead() {
        Draft d = read("""
                Present
                - Asha Rao
                - Dan
                - Li Wei

                Talked about the plan.
                """);
        assertThat(d.attendees()).extracting(MinutesReader.DraftAttendee::name).containsExactly("Asha Rao", "Dan", "Li Wei");
        assertThat(d.attendees().get(1).userId()).as("two people are called Dan").isNull();
        assertThat(d.attendees().get(2).sourceLine()).isEqualTo(4);
        assertThat(d.summary()).as("a blank line ends the list").isEqualTo("Talked about the plan.");
    }

    @Test
    void linesIndentedWithATabAreStillReadAsLines() {
        Draft d = read("Actions\n\t- Asha Rao to draft section B by 18 Dec\n\t- Li Wei to confirm the API by 20 Dec\n");
        assertThat(d.actions()).hasSize(2);
        assertThat(d.actions().get(0).ownerId()).isEqualTo(1L);
        assertThat(d.actions().get(1).dueDate()).isEqualTo(LocalDate.of(2026, 12, 20));
    }
}
