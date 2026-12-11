package com.intellect.dealstudio.bidsetup;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.List;

import org.junit.jupiter.api.Test;

/** The band rules of LibraryMatcher, without a database. */
class LibraryMatcherTest {

    static final LocalDate TODAY = LocalDate.of(2027, 1, 11);
    final LibraryMatcher m = new LibraryMatcher(null, true, 0.8, 0.6, 0.1, 0.75, "STANDARD");

    static LibraryMatcher.Candidate ans(String ref, String q, String a, String release, LocalDate due) {
        return new LibraryMatcher.Candidate(1, ref, "Topic", q, a, "Product guide", release, due,
                LibraryMatcher.words(q), LibraryMatcher.words("Topic " + q + " " + a));
    }

    final LibraryMatcher.Candidate encrypt = ans("ANS-0011", "How is data encrypted at rest and in transit?",
            "Data is encrypted at rest and in transit. Keys are managed in a key store the bank controls.", "R26.3",
            LocalDate.of(2027, 6, 30));

    @Test
    void aCloseCurrentClearMatchIsStrongWithTheDefaultFit() {
        var r = m.match("Data shall be encrypted in transit and at rest, with keys managed by the bank.", List.of(encrypt), "R26.3", TODAY);
        assertThat(r).isPresent();
        assertThat(r.get().band()).isEqualTo("STRONG");
        assertThat(r.get().fit()).isEqualTo("STANDARD");
        assertThat(r.get().sourceWhere()).endsWith("ANS-0011");
    }

    @Test
    void anotherReleaseOrAnOverdueReviewOnlyEarnsCheck() {
        String req = "Data shall be encrypted in transit and at rest, with keys managed by the bank.";
        assertThat(m.match(req, List.of(encrypt), "R27.1", TODAY).get().band()).isEqualTo("CHECK");
        var overdue = ans("ANS-0011", encrypt.question(), encrypt.answer(), "R26.3", LocalDate.of(2027, 1, 4));
        var r = m.match(req, List.of(overdue), "R26.3", TODAY).get();
        assertThat(r.band()).isEqualTo("CHECK");
        assertThat(r.fit()).isNull();
    }

    @Test
    void anAnswerThatLeavesMuchOfTheRequirementUnsaidIsCheck() {
        var audit = ans("ANS-0012", "Is every change to client data kept in an audit trail?",
                "Yes. Every change to client data is kept in the audit trail with who made it and when.", "R26.3", null);
        var r = m.match("Every change to client data, orders and configuration shall be audited with who, what and when, "
                + "kept for at least seven years and not editable.", List.of(audit), "R26.3", TODAY);
        assertThat(r.get().band()).isEqualTo("CHECK");
    }

    @Test
    void twoEquallyCloseAnswersAreCheck() {
        var twin = ans("ANS-0099", encrypt.question(), encrypt.answer(), "R26.3", null);
        var r = m.match("Data shall be encrypted in transit and at rest, with keys managed by the bank.", List.of(encrypt, twin), "R26.3", TODAY);
        assertThat(r.get().band()).isEqualTo("CHECK");
    }

    @Test
    void aWeakOverlapOrATwoWordQuestionIsNoSource() {
        assertThat(m.match("Orders shall route to brokers over FIX.", List.of(encrypt), "R26.3", TODAY)).isEmpty();
        var tiny = ans("ANS-0098", "Data encrypted?", "Yes.", "R26.3", null);
        assertThat(m.match("Data shall be encrypted.", List.of(tiny), "R26.3", TODAY)).isEmpty();
    }

    @Test
    void switchedOffMatchesNothing() {
        var off = new LibraryMatcher(null, false, 0.8, 0.6, 0.1, 0.75, "STANDARD");
        assertThat(off.match("Data shall be encrypted in transit and at rest.", List.of(encrypt), "R26.3", TODAY)).isEmpty();
        assertThat(off.candidates("WEALTH", "EMACH_WEALTH", "UK")).isEmpty();
    }
}
