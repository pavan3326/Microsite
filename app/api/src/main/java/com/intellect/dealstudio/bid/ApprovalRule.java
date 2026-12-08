package com.intellect.dealstudio.bid;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * The workbench's single approval rule, server-side. Source: the requirements workbench prototype
 * (approvalOf, returnOf and signoffKey), which the scope's line states and sign-off rules follow.
 *
 * <p>In order: an approved line is done; a line needs an answer, no other client's name, no claim beyond its source,
 * and a fit; a priced line needs days and a dated line a release. Then, if any open flag needs a second person
 * (the first in the sign-off rules' priority order), that person signs it off, others send it to them, and people
 * without approval rights only read. Otherwise an approver approves.
 *
 * <p>Pure: no database, no clock. The service gathers the facts and acts on the verdict.
 */
public final class ApprovalRule {

    static final String LOCKED = "This line is locked because the response was submitted.";

    private ApprovalRule() {
    }

    public enum Outcome { APPROVED, SIGNOFF }

    /**
     * The facts the rule reads about a line. Flags are the open ones, upper case. {@code authorId} is whoever last wrote the content (answer, fit,
     * money or promise); {@code waitingFor} is the person a line in sign-off waits on. {@code signedKinds} are the reviewer
     * kinds (COMMERCIAL, PRODUCT) that have signed since the line last changed.
     */
    public record LineFacts(String status, String answer, String fit, Set<String> flags, Number costDays,
                            String promiseRelease, Long ownerId, Set<String> signedKinds, Long authorId,
                            Person waitingFor) {

        public LineFacts(String status, String answer, String fit, Set<String> flags, Number costDays,
                         String promiseRelease, Long ownerId, Set<String> signedKinds, Long authorId) {
            this(status, answer, fit, flags, costDays, promiseRelease, ownerId, signedKinds, authorId, null);
        }

        public LineFacts(String status, String answer, String fit, Set<String> flags, Number costDays,
                         String promiseRelease, Long ownerId, Set<String> signedKinds) {
            this(status, answer, fit, flags, costDays, promiseRelease, ownerId, signedKinds, null, null);
        }

        public LineFacts(String status, String answer, String fit, Set<String> flags, Number costDays,
                         String promiseRelease, Long ownerId) {
            this(status, answer, fit, flags, costDays, promiseRelease, ownerId, Set.of(), null, null);
        }

        /** True when this person owns the line or wrote its current answer (decision D1). */
        boolean ownedOrWrittenBy(Person p) {
            return p != null && ((ownerId != null && ownerId == p.userId()) || (authorId != null && authorId == p.userId()));
        }
    }

    /** One sign-off rule: a flag, which reviewer it needs, and its priority (lowest wins). */
    public record SignoffRule(String flagCode, String signerKind, int priority) {
    }

    /** A named person, as the messages show them. */
    public record Person(long userId, String name) {
    }

    /**
     * Who is asking. {@code approver} means one of their roles on this bid carries line approval.
     * {@code signers} maps a signer kind (COMMERCIAL, PRODUCT) to the person the bid names for it.
     */
    public record Asker(Person me, boolean approver, Map<String, Person> signers, boolean fourEyes,
                        Map<String, List<Person>> alternates, Person finalApprover) {

        /** Without segregation of duties: the named reviewer signs whoever owns the line. */
        public Asker(Person me, boolean approver, Map<String, Person> signers) {
            this(me, approver, signers, false, Map.of(), null);
        }
    }

    /**
     * {@code roleRefusal} is true when the line is ready but this person may not take the step: the API answers that
     * with 403. Otherwise a refusal is about the line's state, answered with 409.
     * {@code signer} is the reviewer the step concerns. When a reviewer signs and another reviewer kind still has to
     * sign, the outcome is SIGNOFF and {@code next} is that reviewer.
     * {@code fourEyes} is true when the refusal is segregation of duties: the person is the named reviewer but owns
     * or wrote the line (decision D1). The API answers that with LINE-FOUR-EYES.
     */
    public record Verdict(boolean ok, String label, Outcome outcome, String reason, String flagCode, Person signer,
                          Person next, boolean roleRefusal, boolean fourEyes) {

        Verdict(boolean ok, String label, Outcome outcome, String reason, String flagCode, Person signer,
                Person next, boolean roleRefusal) {
            this(ok, label, outcome, reason, flagCode, signer, next, roleRefusal, false);
        }

        static Verdict no(String reason) {
            return new Verdict(false, null, null, reason, null, null, null, false);
        }

        public boolean isSignoff() {
            return ok && "Sign off".equals(label);
        }
    }

    public record ReturnVerdict(boolean ok, String reason) {
    }

    /** The first open flag that needs a second person, by the rules' priority. */
    public static Optional<SignoffRule> signoffKey(Set<String> flags, List<SignoffRule> rules) {
        return signoffKey(flags, rules, Set.of());
    }

    /** The first open flag whose reviewer kind has not signed yet. */
    public static Optional<SignoffRule> signoffKey(Set<String> flags, List<SignoffRule> rules, Set<String> signedKinds) {
        return rules.stream()
                .filter(r -> flags.contains(r.flagCode()) && !signedKinds.contains(r.signerKind()))
                .min(Comparator.comparingInt(SignoffRule::priority));
    }

    /**
     * Who signs a reviewer kind on this line (decision D1). The bid's named reviewer, unless segregation of duties is
     * on and that person owns or wrote the line; then the first other holder of the same reviewer role on the bid,
     * then the final approver. Null when the bid names nobody, or nobody independent of the line is left.
     */
    public static Person routedSigner(String kind, LineFacts l, Asker a) {
        return routedSigner(kind, l, a, true);
    }

    /**
     * {@code current} is true for the reviewer kind the line is waiting on now. Only that kind honours the person the
     * line was sent to; the next kind in a two-reviewer line is routed fresh.
     */
    static Person routedSigner(String kind, LineFacts l, Asker a, boolean current) {
        // A line already sent waits on one person. Honour that while they are still independent of the line, so the
        // person the line names is the person who can sign, even if the team changed since it was sent.
        if (current && "SIGNOFF".equals(l.status()) && l.waitingFor() != null
                && (!a.fourEyes() || !l.ownedOrWrittenBy(l.waitingFor()))) {
            return l.waitingFor();
        }
        Person named = a.signers().get(kind);
        if (named == null || !a.fourEyes() || !l.ownedOrWrittenBy(named)) {
            return named;
        }
        for (Person alt : a.alternates().getOrDefault(kind, List.of())) {
            if (!l.ownedOrWrittenBy(alt)) {
                return alt;
            }
        }
        if (a.finalApprover() != null && !l.ownedOrWrittenBy(a.finalApprover())) {
            return a.finalApprover();
        }
        return null;
    }

    private static String noSigner(String kind, LineFacts l, Asker a) {
        if (a.signers().get(kind) == null) {
            return "This bid has no " + kind.toLowerCase() + " reviewer named. Ask the bid manager to name one.";
        }
        return "Nobody on this bid can sign off this line without signing their own work. Add another "
                + kind.toLowerCase() + " reviewer to the bid.";
    }

    public static Verdict approvalOf(LineFacts l, Asker a, List<SignoffRule> rules) {
        if ("LOCKED".equals(l.status())) {
            return Verdict.no(LOCKED);
        }
        if ("APPROVED".equals(l.status())) {
            return Verdict.no("Already approved. Edit it to reopen.");
        }
        if (l.answer() == null || l.answer().isBlank()) {
            return Verdict.no("No answer yet. Ask an expert or write it.");
        }
        if (l.flags().contains("NAME")) {
            return Verdict.no("Remove the other client's name first.");
        }
        if (l.flags().contains("CLAIM")) {
            return Verdict.no("The answer says more than its source. Fix it first.");
        }
        if (l.fit() == null) {
            return Verdict.no("Pick our fit first.");
        }
        if (l.flags().contains("COSTED") && (l.costDays() == null || l.costDays().doubleValue() <= 0)) {
            return Verdict.no("Add the days before a priced line goes forward.");
        }
        if (l.flags().contains("DATED") && (l.promiseRelease() == null || l.promiseRelease().isBlank())) {
            return Verdict.no("Pick the release before a dated line goes forward.");
        }
        Optional<SignoffRule> key = signoffKey(l.flags(), rules, l.signedKinds());
        if (key.isPresent()) {
            Person by = routedSigner(key.get().signerKind(), l, a);
            if (by == null) {
                return Verdict.no(noSigner(key.get().signerKind(), l, a));
            }
            String flag = key.get().flagCode();
            if (by.userId() == a.me().userId()) {
                // A line can need two reviewer kinds. Signing one passes the line to the next, if any is left.
                Set<String> after = new java.util.HashSet<>(l.signedKinds());
                after.add(key.get().signerKind());
                Optional<SignoffRule> remaining = signoffKey(l.flags(), rules, after);
                if (remaining.isPresent()) {
                    Person next = routedSigner(remaining.get().signerKind(), l, a, false);
                    if (next == null) {
                        return Verdict.no(noSigner(remaining.get().signerKind(), l, a));
                    }
                    return new Verdict(true, "Sign off", Outcome.SIGNOFF, null, flag, by, next, false);
                }
                return new Verdict(true, "Sign off", Outcome.APPROVED, null, flag, by, null, false);
            }
            // D1: the named reviewer owns or wrote this line, so the sign-off was routed to someone else.
            Person named = a.signers().get(key.get().signerKind());
            boolean selfReview = a.fourEyes() && named != null && named.userId() == a.me().userId()
                    && l.ownedOrWrittenBy(a.me());
            String routedNote = selfReview ? "You own or wrote this line, so you cannot sign it off. " : "";
            if ("SIGNOFF".equals(l.status())) {
                return new Verdict(false, null, null, routedNote + "Waiting for " + by.name() + " to sign off.",
                        flag, by, null, selfReview, selfReview);
            }
            if (!a.approver()) {
                return new Verdict(false, null, null, selfReview ? routedNote + by.name() + " signs it off."
                        : a.me().name() + " reads this line. " + by.name() + " signs it off.", flag, by, null, true, selfReview);
            }
            // An owner may still send the line on; approve() refuses the self sign-off with LINE-FOUR-EYES.
            return new Verdict(true, "Send for sign-off", Outcome.SIGNOFF, selfReview ? routedNote + by.name()
                    + " signs it off instead." : null, flag, by, null, false, selfReview);
        }
        if (!a.approver()) {
            return new Verdict(false, null, null, "Answers are approved by the functional, technical or product leads.",
                    null, null, null, true);
        }
        return new Verdict(true, "Approve", Outcome.APPROVED, null, null, null, null, false);
    }

    public static ReturnVerdict returnOf(LineFacts l, Asker a) {
        if ("LOCKED".equals(l.status())) {
            return new ReturnVerdict(false, LOCKED);
        }
        if ("APPROVED".equals(l.status())) {
            return new ReturnVerdict(false, "Approved lines are reopened by editing them.");
        }
        if (l.answer() == null || l.answer().isBlank()) {
            return new ReturnVerdict(false, "Nothing to return yet.");
        }
        if (l.ownerId() != null && l.ownerId() == a.me().userId()) {
            return new ReturnVerdict(false, "You own this line. Edit it instead.");
        }
        return new ReturnVerdict(true, null);
    }
}
