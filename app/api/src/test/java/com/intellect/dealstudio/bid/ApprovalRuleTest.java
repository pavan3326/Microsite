package com.intellect.dealstudio.bid;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.intellect.dealstudio.bid.ApprovalRule.Asker;
import com.intellect.dealstudio.bid.ApprovalRule.LineFacts;
import com.intellect.dealstudio.bid.ApprovalRule.Outcome;
import com.intellect.dealstudio.bid.ApprovalRule.Person;
import com.intellect.dealstudio.bid.ApprovalRule.SignoffRule;
import com.intellect.dealstudio.bid.ApprovalRule.Verdict;

/** The workbench's approval rule, case by case, including every refusal. */
class ApprovalRuleTest {

    static final Person ASHA = new Person(1, "Asha Rao");        // functional lead, approver
    static final Person DANIEL = new Person(3, "Daniel Mensah"); // product reviewer
    static final Person SOFIA = new Person(4, "Sofia Costa");    // commercial
    static final Person TOM = new Person(5, "Tom Hale");         // bid manager, not an approver
    static final Map<String, Person> SIGNERS = Map.of("COMMERCIAL", SOFIA, "PRODUCT", DANIEL);
    static final List<SignoffRule> RULES = List.of(
            new SignoffRule("DOWNGRADE", "PRODUCT", 1), new SignoffRule("COSTED", "COMMERCIAL", 2),
            new SignoffRule("DATED", "PRODUCT", 3), new SignoffRule("PARTNER", "COMMERCIAL", 4),
            new SignoffRule("PERSONAL", "PRODUCT", 5));

    static LineFacts line(String status, Set<String> flags) {
        return new LineFacts(status, "An answer.", "STANDARD", flags, null, null, 1L);
    }

    static Verdict as(Person me, boolean approver, LineFacts l) {
        return ApprovalRule.approvalOf(l, new Asker(me, approver, SIGNERS), RULES);
    }

    @Test
    void approverApprovesACleanLine() {
        Verdict v = as(ASHA, true, line("DRAFTED", Set.of()));
        assertThat(v.ok()).isTrue();
        assertThat(v.label()).isEqualTo("Approve");
        assertThat(v.outcome()).isEqualTo(Outcome.APPROVED);
    }

    @Test
    void nonApproverIsRefusedOnACleanLine() {
        Verdict v = as(TOM, false, line("DRAFTED", Set.of()));
        assertThat(v.ok()).isFalse();
        assertThat(v.roleRefusal()).isTrue();
        assertThat(v.reason()).isEqualTo("Answers are approved by the functional, technical or product leads.");
    }

    @Test
    void approvedLineIsRefused() {
        assertThat(as(ASHA, true, line("APPROVED", Set.of())).reason()).isEqualTo("Already approved. Edit it to reopen.");
    }

    @Test
    void lineWithoutAnswerIsRefused() {
        LineFacts l = new LineFacts("DRAFTED", "  ", "STANDARD", Set.of(), null, null, 1L);
        assertThat(as(ASHA, true, l).reason()).isEqualTo("No answer yet. Ask an expert or write it.");
    }

    @Test
    void nameAndClaimFlagsBlockBeforeAnythingElse() {
        assertThat(as(ASHA, true, line("DRAFTED", Set.of("NAME", "COSTED"))).reason())
                .isEqualTo("Remove the other client's name first.");
        assertThat(as(ASHA, true, line("DRAFTED", Set.of("CLAIM"))).reason())
                .isEqualTo("The answer says more than its source. Fix it first.");
    }

    @Test
    void lineWithoutFitIsRefused() {
        LineFacts l = new LineFacts("DRAFTED", "An answer.", null, Set.of(), null, null, 1L);
        assertThat(as(ASHA, true, l).reason()).isEqualTo("Pick our fit first.");
    }

    @Test
    void pricedLineNeedsDaysAndDatedLineNeedsARelease() {
        assertThat(as(ASHA, true, line("DRAFTED", Set.of("COSTED"))).reason())
                .isEqualTo("Add the days before a priced line goes forward.");
        assertThat(as(ASHA, true, line("DRAFTED", Set.of("DATED"))).reason())
                .isEqualTo("Pick the release before a dated line goes forward.");
    }

    @Test
    void pricedLineGoesToCommercialForSignoff() {
        LineFacts l = new LineFacts("DRAFTED", "An answer.", "EXTEND", Set.of("COSTED"), 14, null, 1L);
        Verdict v = as(ASHA, true, l);
        assertThat(v.ok()).isTrue();
        assertThat(v.label()).isEqualTo("Send for sign-off");
        assertThat(v.outcome()).isEqualTo(Outcome.SIGNOFF);
        assertThat(v.signer()).isEqualTo(SOFIA);
    }

    @Test
    void signerSignsOffAndOthersWait() {
        LineFacts l = new LineFacts("SIGNOFF", "An answer.", "EXTEND", Set.of("COSTED"), 14, null, 1L);
        Verdict sofia = as(SOFIA, false, l);
        assertThat(sofia.ok()).isTrue();
        assertThat(sofia.label()).isEqualTo("Sign off");
        assertThat(sofia.outcome()).isEqualTo(Outcome.APPROVED);
        Verdict asha = as(ASHA, true, l);
        assertThat(asha.ok()).isFalse();
        assertThat(asha.reason()).isEqualTo("Waiting for Sofia Costa to sign off.");
    }

    @Test
    void nonApproverOnAFlaggedLineOnlyReads() {
        LineFacts l = new LineFacts("DRAFTED", "An answer.", "ROADMAP", Set.of("DATED"), null, "R27.1", 1L);
        Verdict v = as(TOM, false, l);
        assertThat(v.ok()).isFalse();
        assertThat(v.roleRefusal()).isTrue();
        assertThat(v.reason()).isEqualTo("Tom Hale reads this line. Daniel Mensah signs it off.");
    }

    @Test
    void downgradeOutranksPriceInTheSignoffOrder() {
        LineFacts l = new LineFacts("DRAFTED", "An answer.", "EXTEND", Set.of("COSTED", "DOWNGRADE"), 10, null, 1L);
        Verdict v = as(ASHA, true, l);
        assertThat(v.flagCode()).isEqualTo("DOWNGRADE");
        assertThat(v.signer()).isEqualTo(DANIEL);
    }

    @Test
    void firstReviewerSigningPassesTheLineToTheSecond() {
        LineFacts l = new LineFacts("SIGNOFF", "An answer.", "EXTEND", Set.of("COSTED", "DOWNGRADE"), 10, null, 1L, Set.of());
        Verdict daniel = as(DANIEL, true, l);
        assertThat(daniel.isSignoff()).isTrue();
        assertThat(daniel.outcome()).isEqualTo(Outcome.SIGNOFF);
        assertThat(daniel.next()).isEqualTo(SOFIA);
        LineFacts afterDaniel = new LineFacts("SIGNOFF", "An answer.", "EXTEND", Set.of("COSTED", "DOWNGRADE"), 10, null,
                1L, Set.of("PRODUCT"));
        Verdict sofia = as(SOFIA, false, afterDaniel);
        assertThat(sofia.isSignoff()).isTrue();
        assertThat(sofia.outcome()).isEqualTo(Outcome.APPROVED);
        assertThat(as(DANIEL, true, afterDaniel).reason()).isEqualTo("Waiting for Sofia Costa to sign off.");
    }

    @Test
    void lockedLineIsRefused() {
        assertThat(as(ASHA, true, line("LOCKED", Set.of())).reason()).contains("locked");
        assertThat(ApprovalRule.returnOf(line("LOCKED", Set.of()), new Asker(SOFIA, false, SIGNERS)).ok()).isFalse();
    }

    @Test
    void returnRules() {
        Asker sofia = new Asker(SOFIA, false, SIGNERS);
        Asker asha = new Asker(ASHA, true, SIGNERS);
        assertThat(ApprovalRule.returnOf(line("SIGNOFF", Set.of()), sofia).ok()).isTrue();
        assertThat(ApprovalRule.returnOf(line("APPROVED", Set.of()), sofia).reason())
                .isEqualTo("Approved lines are reopened by editing them.");
        assertThat(ApprovalRule.returnOf(line("DRAFTED", Set.of()), asha).reason())
                .isEqualTo("You own this line. Edit it instead.");
        LineFacts empty = new LineFacts("DRAFTED", null, null, Set.of(), null, null, 1L);
        assertThat(ApprovalRule.returnOf(empty, sofia).reason()).isEqualTo("Nothing to return yet.");
    }

    // ---------------------------------------------------------------- D1: segregation of duties

    static final Person JORDAN = new Person(7, "Jordan Lee");     // final approver
    static final Person PRIYA = new Person(11, "Priya Nair");     // a second product reviewer on the bid

    /** A dated line owned by Daniel, who is also the bid's product reviewer (D3). */
    static LineFacts danielsDatedLine(String status) {
        return new LineFacts(status, "An answer.", "ROADMAP", Set.of("DATED"), null, "R27.2", DANIEL.userId(), Set.of(), null);
    }

    static Verdict fourEyes(Person me, boolean approver, LineFacts l, List<Person> otherProductReviewers) {
        Asker a = new Asker(me, approver, SIGNERS, true, Map.of("PRODUCT", otherProductReviewers), JORDAN);
        return ApprovalRule.approvalOf(l, a, RULES);
    }

    @Test
    void ownerWhoIsTheReviewerCannotSignOffTheirOwnLine() {
        Verdict v = fourEyes(DANIEL, true, danielsDatedLine("IN_EDIT"), List.of());
        assertThat(v.fourEyes()).isTrue();
        assertThat(v.signer()).isEqualTo(JORDAN);
        assertThat(v.reason()).startsWith("You own or wrote this line, so you cannot sign it off.");
    }

    @Test
    void ownersLineRoutesToAnotherHolderOfTheReviewerRoleFirst() {
        LineFacts l = danielsDatedLine("IN_EDIT");
        Asker a = new Asker(ASHA, true, SIGNERS, true, Map.of("PRODUCT", List.of(PRIYA)), JORDAN);
        assertThat(ApprovalRule.routedSigner("PRODUCT", l, a)).isEqualTo(PRIYA);
        Verdict signs = fourEyes(PRIYA, true, l, List.of(PRIYA));
        assertThat(signs.ok()).isTrue();
        assertThat(signs.label()).isEqualTo("Sign off");
    }

    @Test
    void ownersLineFallsThroughToTheFinalApproverWhenNoOtherReviewerIsOnTheBid() {
        LineFacts l = danielsDatedLine("SIGNOFF");
        Asker a = new Asker(ASHA, true, SIGNERS, true, Map.of("PRODUCT", List.of()), JORDAN);
        assertThat(ApprovalRule.routedSigner("PRODUCT", l, a)).isEqualTo(JORDAN);
        Verdict v = fourEyes(JORDAN, false, l, List.of());
        assertThat(v.ok()).isTrue();
        assertThat(v.outcome()).isEqualTo(Outcome.APPROVED);
    }

    @Test
    void theWriterOfAnAnswerCannotSignItOffEither() {
        LineFacts l = new LineFacts("IN_EDIT", "An answer.", "ROADMAP", Set.of("DATED"), null, "R27.2", ASHA.userId(),
                Set.of(), DANIEL.userId());
        Verdict v = fourEyes(DANIEL, true, l, List.of());
        assertThat(v.fourEyes()).isTrue();
        assertThat(v.signer()).isEqualTo(JORDAN);
    }

    @Test
    void nobodyIndependentLeftIsRefusedPlainly() {
        LineFacts l = new LineFacts("IN_EDIT", "An answer.", "ROADMAP", Set.of("DATED"), null, "R27.2", DANIEL.userId(),
                Set.of(), JORDAN.userId());
        Verdict v = fourEyes(ASHA, true, l, List.of());
        assertThat(v.ok()).isFalse();
        assertThat(v.reason()).startsWith("Nobody on this bid can sign off this line without signing their own work.");
    }

    @Test
    void withSegregationOffTheNamedReviewerSignsTheirOwnLine() {
        Verdict v = ApprovalRule.approvalOf(danielsDatedLine("IN_EDIT"), new Asker(DANIEL, true, SIGNERS), RULES);
        assertThat(v.ok()).isTrue();
        assertThat(v.label()).isEqualTo("Sign off");
        assertThat(v.fourEyes()).isFalse();
    }
}
