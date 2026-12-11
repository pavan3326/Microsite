package com.intellect.dealstudio.bid;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.BooleanSupplier;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.bid.ApprovalRule.Asker;
import com.intellect.dealstudio.bid.ApprovalRule.LineFacts;
import com.intellect.dealstudio.bid.ApprovalRule.Outcome;
import com.intellect.dealstudio.bid.ApprovalRule.ReturnVerdict;
import com.intellect.dealstudio.bid.ApprovalRule.SignoffRule;
import com.intellect.dealstudio.bid.ApprovalRule.Verdict;
import com.intellect.dealstudio.bid.BidDao.BidRow;
import com.intellect.dealstudio.bid.BidDao.LineRow;
import com.intellect.dealstudio.bid.BidDao.Person;
import com.intellect.dealstudio.bid.BidDao.ScaleCode;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldAccess;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.config.FieldPolicyService.Refusal;
import com.intellect.dealstudio.config.FieldRule;
import com.intellect.dealstudio.config.RecordRelation;
import com.intellect.dealstudio.config.SettingService;
import com.intellect.dealstudio.iam.AccessService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.Grant;
import com.intellect.dealstudio.iam.IamDao;
import com.intellect.dealstudio.iam.ScopedRecord;
import com.intellect.dealstudio.jobs.OutboxService;

/**
 * Formal bids: reading bids and lines, and the workbench's line changes (edit, approve, send for sign-off, return).
 *
 * <p>Every request passes the three access checks for the bid, then the screen check, then the field policy.
 * Every change is one transaction holding the line update, its flags, its audit entry and its outbox events.
 */
@Service
public class BidService {

    static final String SCREEN_SETUP = "DS-BID-01";
    static final String SCREEN_IMPORT = "DS-BID-02";
    static final String SCREEN_SCALE = "DS-BID-03";
    static final String SCREEN_WORKBENCH = "DS-BID-04";
    static final String SCREEN_EXPERT_QUERIES = "DS-BID-06";
    static final String SCREEN_READINESS = "DS-BID-08";
    static final List<String> BID_SCREENS = List.of(SCREEN_SETUP, SCREEN_WORKBENCH, SCREEN_READINESS);
    /** Any formal-bid screen that renders the bid picker (GET /bids), including Ask an expert (CED). */
    static final List<String> BID_LIST_SCREENS = List.of(
            SCREEN_SETUP, SCREEN_IMPORT, SCREEN_SCALE, SCREEN_WORKBENCH, SCREEN_EXPERT_QUERIES,
            SCREEN_READINESS, "DS-BID-09", "DS-BID-10", "DS-BID-12", "DS-BID-13");

    static final Set<String> BID_STRUCTURAL = Set.of("ref", "title", "status", "productLine", "release", "totalLines",
            "progress", "version", "sections", "signOff", "oppRef");
    static final BigDecimal MAX_DAYS = new BigDecimal("100000");
    static final BigDecimal MAX_MONEY = new BigDecimal("999999999999.9999");
    static final Set<String> WRITABLE = Set.of("answer", "fit", "downgradeReason", "costDays", "costNote", "promise",
            "partnerCost", "owner");

    private final BidDao dao;
    private final IamDao iam;
    private final AccessService access;
    private final FieldPolicyService policy;
    private final AuditService audit;
    private final OutboxService outbox;
    private final SettingService settings;
    private final Clock clock;

    public BidService(BidDao dao, IamDao iam, AccessService access, FieldPolicyService policy, AuditService audit,
                      OutboxService outbox, SettingService settings, Clock clock) {
        this.settings = settings;
        this.dao = dao;
        this.iam = iam;
        this.access = access;
        this.policy = policy;
        this.audit = audit;
        this.outbox = outbox;
        this.clock = clock;
    }

    /** A bid opened for one person: the roles they act in on it and whether they may approve lines. */
    record Opened(BidRow bid, Set<String> roles, boolean approver) {
    }

    // ================================================================== reads

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listBids(Caller c) {
        policy.requireAnyScreen(BID_LIST_SCREENS, c.roles());
        List<FieldRule> rules = policy.rules(SCREEN_SETUP, "bid");
        List<Map<String, Object>> out = new ArrayList<>();
        for (BidRow b : dao.bids()) {
            BooleanSupplier team = onTeam(b, c);
            ScopedRecord rec = scoped(b);
            if (!access.decide(c, "BID_READ", rec, team).allowed()) {
                continue;
            }
            Set<String> roles = access.rolesOn(c, rec, team);
            Map<String, FieldAccess> fa = FieldPolicyService.resolve(rules, roles, RecordRelation.NONE);
            out.add(FieldPolicyService.visible(bidSummary(b), fa, BID_STRUCTURAL));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getBid(Caller c, String bidRef) {
        Opened o = open(c, bidRef, BID_SCREENS);
        BidRow b = o.bid();
        Map<String, Object> m = bidSummary(b);
        Map<String, FieldAccess> sectionsFa = FieldPolicyService.resolve(policy.rules(SCREEN_SETUP, "sections"),
                o.roles(), RecordRelation.NONE);
        List<Map<String, Object>> sections = new ArrayList<>();
        for (BidDao.SectionRow s : dao.sections(b.bidId())) {
            Map<String, Object> sm = LineView.map("code", s.code(), "name", s.name(), "totalLines", s.totalLines(),
                    "loadedLines", s.loaded(), "approvedLines", s.approved(), "sectionOwner", LineView.person(s.owner()));
            sections.add(FieldPolicyService.visible(sm, sectionsFa, Set.of("code", "name", "totalLines", "loadedLines",
                    "approvedLines")));
        }
        m.put("sections", sections);
        Map<String, FieldAccess> signFa = FieldPolicyService.resolve(policy.rules(SCREEN_SETUP, "signOff"),
                o.roles(), RecordRelation.NONE);
        Map<String, Object> sign = LineView.map("productReviewer", LineView.person(b.productSigner()),
                "commercialReviewer", LineView.person(b.commercialSigner()),
                "finalApprover", LineView.person(b.finalApprover()));
        m.put("signOff", FieldPolicyService.visible(sign, signFa, Set.of()));
        Map<String, FieldAccess> bidFa = FieldPolicyService.resolve(policy.rules(SCREEN_SETUP, "bid"), o.roles(),
                RecordRelation.NONE);
        return FieldPolicyService.visible(m, bidFa, BID_STRUCTURAL);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getScale(Caller c, String bidRef) {
        Opened o = open(c, bidRef, List.of(SCREEN_WORKBENCH, SCREEN_SCALE));
        List<Map<String, Object>> codes = new ArrayList<>();
        for (ScaleCode sc : dao.scaleCodes(o.bid().scaleId())) {
            codes.add(LineView.map("code", sc.bankCode(), "label", sc.label(), "score", sc.score(),
                    "moneyRule", sc.moneyRule().toLowerCase(), "note", sc.note()));
        }
        Map<String, Object> fits = new LinkedHashMap<>();
        dao.scaleFits(o.bid().scaleId()).forEach((fit, code) -> fits.put(Fit.labelOf(fit), code));
        return LineView.map("codes", codes, "ourFit", fits, "dayRate",
                o.bid().dayRate() == null ? null : LineView.money(o.bid().dayRate(), o.bid().dayRateCcy()),
                "releases", dao.releases(o.bid().productLine()));
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listLines(Caller c, String bidRef) {
        Opened o = open(c, bidRef, List.of(SCREEN_WORKBENCH));
        Ctx ctx = context(o, c);
        List<Map<String, Object>> out = new ArrayList<>();
        for (LineRow l : dao.lines(o.bid().bidId())) {
            out.add(view(ctx, l));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getLine(Caller c, String bidRef, String lineRef) {
        Opened o = open(c, bidRef, List.of(SCREEN_WORKBENCH));
        return view(context(o, c), line(o, lineRef));
    }

    /** Screens that show the deal team: the bid screens, and the meeting screens (attendees, owners). */
    static final List<String> TEAM_SCREENS = List.of(SCREEN_SETUP, SCREEN_WORKBENCH, SCREEN_READINESS, "DS-MTG-01",
            "DS-MTG-02", "DS-MTG-03", "DS-MTG-04");

    /**
     * The deal team: each person, the role they play on this bid, and the role codes they hold within the bid's scope.
     * Anyone who may open the bid or its meetings may see who is on it.
     */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> team(Caller c, String bidRef) {
        BidRow b = dao.bid(bidRef).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no bid " + bidRef + "."));
        ScopedRecord rec = scoped(b);
        BooleanSupplier team = onTeam(b, c);
        if (!access.decide(c, "MEETING_READ", rec, team).allowed()) {
            access.require(c, "BID_READ", rec, team);
        }
        policy.requireAnyScreen(TEAM_SCREENS, access.rolesOn(c, rec, team));
        List<Map<String, Object>> out = new ArrayList<>();
        for (BidDao.TeamMember m : dao.teamMembers(b.bidId())) {
            List<String> roles = iam.activeGrants(m.userId()).stream().filter(g -> g.contains(rec)).map(Grant::roleCode)
                    .distinct().sorted().toList();
            out.add(LineView.map("userId", m.userId(), "login", m.login(), "name", m.name(), "jobTitle", m.jobTitle(),
                    "bidRole", m.bidRole(), "roles", roles));
        }
        return out;
    }

    // ================================================================== changes

    /**
     * Changes the fields in the body. {@code version} must match the line's current version. Every field must be
     * editable for this person on this line, or nothing is written and the refusal is audited.
     */
    @Transactional
    public Map<String, Object> updateLine(Caller c, String bidRef, String lineRef, Long ifMatch, Map<String, Object> body) {
        Opened o = openForChange(c, bidRef);
        Ctx ctx = context(o, c);
        LineRow l = line(o, lineRef);
        Map<String, Object> changes = new LinkedHashMap<>(body == null ? Map.of() : body);
        Long version = ifMatch != null ? ifMatch : asLong(changes.remove("version"), "version");
        changes.remove("version");
        if (version == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Send the version of the line you edited.", "version");
        }
        for (String k : changes.keySet()) {
            if (!WRITABLE.contains(k)) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "A line has no field called " + k + " that can be changed.", k);
            }
        }
        if (changes.isEmpty()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Nothing to change was sent.");
        }
        refuseUnlessEditable(c, o, ctx, l, changes.keySet());
        checkVersion(l, version);
        if ("LOCKED".equals(l.status())) {
            throw new ApiException(ErrorCode.LINE_STATE, ApprovalRule.LOCKED);
        }

        Change ch = new Change(l);
        if (changes.containsKey("answer")) {
            applyAnswer(ch, c, text(changes.get("answer"), "answer", 32000));
        }
        if (changes.containsKey("fit")) {
            applyFit(ch, c, o, changes.get("fit"), changes.get("downgradeReason"));
        } else if (changes.containsKey("downgradeReason")) {
            throw new ApiException(ErrorCode.VAL_RANGE,
                    "A downgrade reason goes with a change of fit away from Extend, Roadmap or Partner.", "downgradeReason");
        }
        if (changes.containsKey("costDays")) {
            BigDecimal days = number(changes.get("costDays"), "costDays");
            if (days != null && (days.signum() <= 0 || days.stripTrailingZeros().scale() > 0
                    || days.compareTo(MAX_DAYS) > 0)) {
                throw new ApiException(ErrorCode.VAL_RANGE, "Enter the days as a whole number from 1 to 100,000.", "costDays");
            }
            if (!sameNumber(days, l.costDays())) {
                ch.set("COST_DAYS", days, "costDays", l.costDays());
                ch.moneyChanged = true;
            }
        }
        if (changes.containsKey("costNote")) {
            ch.set("COST_NOTE", text(changes.get("costNote"), "costNote", 1000), "costNote", l.costNote());
        }
        if (changes.containsKey("promise")) {
            applyPromise(ch, o, changes.get("promise"));
        }
        if (changes.containsKey("partnerCost")) {
            applyPartnerCost(ch, changes.get("partnerCost"));
        }
        if (changes.containsKey("owner")) {
            applyOwner(ch, o, changes.get("owner"));
        }
        if (ch.moneyChanged) {
            reopenForMoney(ch, c, o);
        }
        if (ch.contentChanged()) {
            ch.set("CONTENT_BY_ID", c.userId(), null, null);   // D1: whoever writes the content cannot sign it off
        }
        if (ch.contentChanged() && !l.signedKinds().isEmpty()) {
            // A reviewer signed what the line said before. They sign again.
            ch.set("SIGNED_KINDS", null, null, null);
        }
        if (ch.cols.isEmpty() && ch.raise.isEmpty() && ch.clear.isEmpty()) {
            return view(ctx, l);
        }
        commit(c, o, ch, version, "line.updated");
        return view(context(o, c), line(o, lineRef));
    }

    @Transactional
    public Map<String, Object> approve(Caller c, String bidRef, String lineRef, Long ifMatch) {
        Opened o = openForChange(c, bidRef);
        Ctx ctx = context(o, c);
        LineRow l = line(o, lineRef);
        checkVersion(l, requireVersion(ifMatch));
        Verdict v = verdict(ctx, l);
        if (v.fourEyes()) {
            // D1: the named reviewer owns or wrote this line. Refuse the self sign-off and keep the refusal on record.
            throw new ApiException(ErrorCode.FOUR_EYES, v.reason()).audited(new AuditService.Entry(c.login(),
                    "line.signoff.refused", "BID_LINE", o.bid().bidRef() + "/" + l.ref(), o.bid().buCode(),
                    "PRODUCT_LINE", o.bid().productLine(), Map.of("reason", "four_eyes",
                            "routedTo", v.signer() == null ? "" : v.signer().name())));
        }
        if (!v.ok()) {
            throw new ApiException(v.roleRefusal() ? ErrorCode.ACTION_NOT_ALLOWED : ErrorCode.LINE_STATE, v.reason());
        }
        if (v.outcome() != Outcome.APPROVED && !v.isSignoff()) {
            throw new ApiException(ErrorCode.LINE_STATE,
                    "This line needs " + v.signer().name() + " to sign it off. Send it for sign-off instead.");
        }
        if (v.isSignoff() && v.outcome() == Outcome.SIGNOFF) {
            return signAndPass(c, o, ctx, l, v);
        }
        Change ch = new Change(l);
        ch.status("APPROVED");
        ch.set("APPROVED_BY", c.userId(), null, null);
        ch.set("APPROVED_AT", now(), null, null);
        ch.set("APPROVED_TEXT", l.answer(), null, null);
        ch.set("APPROVED_ON_LABEL", null, null, null);
        ch.set("WAITING_FOR_ID", null, null, null);
        ch.set("CHANGED_WHY", null, null, null);
        ch.set("SIGNED_KINDS", null, null, null);
        for (String f : List.of("CHANGED", "RETURNED", "DOWNGRADE")) {
            ch.clearFlag(f);
        }
        ch.detail.put("decision", v.label());
        if (v.flagCode() != null) {
            ch.detail.put("signedFor", v.flagCode().toLowerCase());
        }
        commit(c, o, ch, l.version(), "line.approved");
        if (v.flagCode() != null) {
            dao.recordSignoff(l.lineId(), v.flagCode(), v.signer().userId(), "SIGNED", null, c.userId());
        }
        return view(context(o, c), line(o, lineRef));
    }

    @Transactional
    public Map<String, Object> sendForSignoff(Caller c, String bidRef, String lineRef, Long ifMatch) {
        Opened o = openForChange(c, bidRef);
        Ctx ctx = context(o, c);
        LineRow l = line(o, lineRef);
        checkVersion(l, requireVersion(ifMatch));
        Verdict v = verdict(ctx, l);
        if (!v.ok()) {
            throw new ApiException(v.roleRefusal() ? ErrorCode.ACTION_NOT_ALLOWED : ErrorCode.LINE_STATE, v.reason());
        }
        if (v.isSignoff()) {
            throw new ApiException(ErrorCode.LINE_STATE, "You are the reviewer for this line. Sign it off instead.");
        }
        if (v.outcome() != Outcome.SIGNOFF) {
            throw new ApiException(ErrorCode.LINE_STATE, "This line needs no sign-off. " + v.label() + " it instead.");
        }
        Change ch = new Change(l);
        ch.status("SIGNOFF");
        ch.set("WAITING_FOR_ID", v.signer().userId(), null, null);
        ch.detail.put("signer", v.signer().name());
        ch.detail.put("for", v.flagCode().toLowerCase());
        commit(c, o, ch, l.version(), "line.sent_for_signoff");
        dao.recordSignoff(l.lineId(), v.flagCode(), v.signer().userId(), "SENT", null, c.userId());
        return view(context(o, c), line(o, lineRef));
    }

    @Transactional
    public Map<String, Object> returnLine(Caller c, String bidRef, String lineRef, Long ifMatch, String note) {
        Opened o = openForChange(c, bidRef);
        Ctx ctx = context(o, c);
        LineRow l = line(o, lineRef);
        refuseUnlessEditable(c, o, ctx, l, Set.of("returnNote"));
        checkVersion(l, requireVersion(ifMatch));
        ReturnVerdict rv = ApprovalRule.returnOf(facts(l), asker(ctx));
        if (!rv.ok()) {
            throw new ApiException(ErrorCode.LINE_STATE, rv.reason());
        }
        String text = text(note, "note", 2000);
        if (text == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Add a short note so the owner knows what to fix.", "note");
        }
        Change ch = new Change(l);
        ch.status("RETURNED");
        ch.set("RETURN_NOTE", text, null, null);
        ch.set("RETURN_NOTE_BY", c.userId(), null, null);
        ch.set("WAITING_FOR_ID", l.owner() == null ? null : l.owner().userId(), null, null);
        ch.set("SIGNED_KINDS", null, null, null);
        ch.raiseFlag("RETURNED");
        ch.detail.put("note", text);
        ch.detail.put("to", l.owner() == null ? null : l.owner().login());
        commit(c, o, ch, l.version(), "line.returned");
        if ("SIGNOFF".equals(l.status())) {
            ApprovalRule.signoffKey(l.flags(), ctx.rules(), l.signedKinds()).ifPresent(r ->
                    dao.recordSignoff(l.lineId(), r.flagCode(), c.userId(), "RETURNED", text, c.userId()));
        }
        return view(context(o, c), line(o, lineRef));
    }

    // ================================================================== change rules (from the workbench)

    /** Text edit: an approved line loses its approval; a person's answer to an unsourced line is marked as theirs. */
    private void applyAnswer(Change ch, Caller c, String v) {
        LineRow l = ch.line;
        if (v == null ? l.answer() == null : v.equals(l.answer())) {
            return;
        }
        resetApprovalOrEdit(ch, "Edited after approval");
        ch.set("ANSWER_TEXT", v, "answer", l.answer());
        ch.set("ORIGIN", "PERSON", null, null);
        if (v != null && ch.flags.contains("NOSOURCE")) {
            ch.clearFlag("NOSOURCE");
            ch.raiseFlag("PERSONAL");
            ch.events.add("line.flagged");
        }
        if (ch.flags.contains("NAME") && l.nameFound() != null && !mentions(v, l.nameFound())) {
            ch.clearFlag("NAME");
        }
        if (ch.flags.contains("CLAIM") && l.claimSays() != null && !mentions(v, l.claimSays())) {
            ch.clearFlag("CLAIM");
        }
    }

    /**
     * Fit change: raising it is free; moving away from Extend, Roadmap or Partner needs a reason and the product
     * reviewer's sign-off (unless the product reviewer makes the change). The money flag follows the new fit.
     */
    private void applyFit(Change ch, Caller c, Opened o, Object raw, Object reasonRaw) {
        LineRow l = ch.line;
        String label = text(raw, "fit", 40);
        Fit to = label == null ? null : Fit.fromLabel(label).orElseThrow(() ->
                new ApiException(ErrorCode.VAL_RANGE, "Pick one of Standard, Configure, Extend, Roadmap, Partner or Not supported.", "fit"));
        if (to == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Pick our fit.", "fit");
        }
        Fit from = l.fit() == null ? null : Fit.valueOf(l.fit());
        if (to == from) {
            if (reasonRaw != null) {
                throw new ApiException(ErrorCode.VAL_RANGE, "The fit did not change, so there is nothing to explain.", "downgradeReason");
            }
            return;
        }
        if (from != null && Fit.GUARDED.contains(from)) {
            String reason = text(reasonRaw, "downgradeReason", 2000);
            if (reason == null) {
                throw new ApiException(ErrorCode.VAL_REQ, "Give a reason for changing the fit from " + from.label()
                        + ". The reviewer sees it.", "downgradeReason");
            }
            ch.set("DOWNGRADE_FROM", from.name(), null, null);
            ch.set("DOWNGRADE_REASON", reason, "downgradeReason", l.downgradeReason());
            // The product reviewer's own downgrade needs no second product sign-off, unless segregation of duties is
            // on (D1): then they have just written the line, so the downgrade goes to someone independent.
            boolean productSigner = o.bid().productSigner() != null && c.userId() == o.bid().productSigner().userId();
            if (!productSigner || settings.segregationOfDuties(o.bid().buCode())) {
                ch.raiseFlag("DOWNGRADE");
            }
            ch.events.add("line.fit.downgraded");
        } else if (reasonRaw != null) {
            throw new ApiException(ErrorCode.VAL_RANGE,
                    "A downgrade reason goes with a change of fit away from Extend, Roadmap or Partner.", "downgradeReason");
        } else if (l.downgradeFrom() != null && (Fit.GUARDED.contains(to) || to.name().equals(l.downgradeFrom()))) {
            // The fit is back at a priced, dated or partner code: the earlier downgrade no longer stands.
            ch.set("DOWNGRADE_FROM", null, null, null);
            ch.set("DOWNGRADE_REASON", null, "downgradeReason", l.downgradeReason());
            ch.clearFlag("DOWNGRADE");
        }
        for (String f : List.of("COSTED", "DATED", "PARTNER")) {
            ch.clearFlag(f);
        }
        if (to.moneyFlag() != null) {
            ch.raiseFlag(to.moneyFlag());
        }
        if ("APPROVED".equals(ch.status)) {
            resetApprovalOrEdit(ch, "Fit changed after approval");
        } else if ("SIGNOFF".equals(ch.status)) {
            ch.status("IN_EDIT");
            ch.set("WAITING_FOR_ID", null, null, null);
        }
        ch.set("OUR_FIT", to.name(), "fit", from == null ? null : from.label());
        ch.fitChanged = true;
        ch.detail.put("fit", Map.of("from", from == null ? "" : from.label(), "to", to.label()));
        ch.events.add("line.fit.changed");
    }

    private void resetApprovalOrEdit(Change ch, String why) {
        if ("APPROVED".equals(ch.status)) {
            ch.status("CHANGED");
            ch.set("CHANGED_WHY", why, null, null);
            ch.set("CHANGED_AT", now(), null, null);
            ch.raiseFlag("CHANGED");
            ch.events.add("line.approval.reset");
        } else if (!"CHANGED".equals(ch.status) && !"IN_EDIT".equals(ch.status)) {
            ch.status("IN_EDIT");
            ch.set("WAITING_FOR_ID", null, null, null);
        }
    }

    /**
     * A changed price, partner cost or promise reopens what a reviewer agreed to. An approved line loses its approval.
     * A line waiting on a reviewer goes back to its owner, unless the reviewer it waits on made the change.
     */
    private void reopenForMoney(Change ch, Caller c, Opened o) {
        LineRow l = ch.line;
        // D1: a reviewer who changes the money has written it, so they cannot then sign it off themselves.
        boolean holderMayKeep = !settings.segregationOfDuties(o.bid().buCode());
        if ("APPROVED".equals(ch.status)) {
            resetApprovalOrEdit(ch, "Price or date changed after approval");
        } else if ("SIGNOFF".equals(ch.status)
                && (!holderMayKeep || l.waitingFor() == null || l.waitingFor().userId() != c.userId())) {
            ch.status("IN_EDIT");
            ch.set("WAITING_FOR_ID", null, null, null);
        }
    }

    /**
     * One reviewer signs, and another reviewer kind still has to: record the signature, and pass the line on.
     */
    private Map<String, Object> signAndPass(Caller c, Opened o, Ctx ctx, LineRow l, Verdict v) {
        String kind = ctx.rules().stream().filter(r -> r.flagCode().equals(v.flagCode())).findFirst()
                .map(SignoffRule::signerKind).orElseThrow();
        Set<String> signed = new TreeSet<>(l.signedKinds());
        signed.add(kind);
        String nextFlag = ApprovalRule.signoffKey(l.flags(), ctx.rules(), signed).map(SignoffRule::flagCode).orElseThrow();
        Change ch = new Change(l);
        ch.status("SIGNOFF");
        ch.set("SIGNED_KINDS", String.join(",", signed), null, null);
        ch.set("WAITING_FOR_ID", v.next().userId(), null, null);
        ch.detail.put("signedFor", v.flagCode().toLowerCase());
        ch.detail.put("signer", v.next().name());
        ch.detail.put("for", nextFlag.toLowerCase());
        commit(c, o, ch, l.version(), "line.sent_for_signoff");
        dao.recordSignoff(l.lineId(), v.flagCode(), c.userId(), "SIGNED", null, c.userId());
        dao.recordSignoff(l.lineId(), nextFlag, v.next().userId(), "SENT", null, c.userId());
        return view(context(o, c), line(o, l.ref()));
    }

    private void applyPromise(Change ch, Opened o, Object raw) {
        LineRow l = ch.line;
        if (raw == null) {
            if (l.promiseRelease() != null) {
                ch.set("PROMISE_RELEASE", null, "promise", l.promiseRelease());
                ch.set("PROMISE_DATE", null, null, null);
                ch.moneyChanged = true;
            }
            return;
        }
        if (!(raw instanceof Map<?, ?> m)) {
            throw new ApiException(ErrorCode.VAL_FMT, "Send the promise as { \"release\": \"R27.1\" }.", "promise");
        }
        String release = text(m.get("release"), "promise", 20);
        Map<String, String> releases = dao.releases(o.bid().productLine());
        if (release == null || !releases.containsKey(release)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Pick one of the planned releases: "
                    + String.join(", ", releases.keySet()) + ".", "promise");
        }
        if (!release.equals(l.promiseRelease())) {
            ch.set("PROMISE_RELEASE", release, "promise", l.promiseRelease());
            ch.set("PROMISE_DATE", releases.get(release), null, null);
            ch.moneyChanged = true;
        }
    }

    private void applyPartnerCost(Change ch, Object raw) {
        LineRow l = ch.line;
        if (raw == null) {
            if (l.partnerCost() != null) {
                ch.set("PARTNER_COST", null, "partnerCost", l.partnerCost());
                ch.set("PARTNER_COST_PER", null, null, null);
                ch.set("PARTNER_COST_NOTE", null, null, null);
                ch.moneyChanged = true;
            }
            return;
        }
        if (!(raw instanceof Map<?, ?> m)) {
            throw new ApiException(ErrorCode.VAL_FMT, "Send the partner cost as { \"amount\": \"18000.00\", \"per\": \"a year\" }.",
                    "partnerCost");
        }
        BigDecimal amount = number(m.get("amount"), "partnerCost");
        if (amount == null || amount.signum() < 0 || amount.scale() > 4 || amount.compareTo(MAX_MONEY) > 0) {
            throw new ApiException(ErrorCode.VAL_RANGE,
                    "The partner cost must be zero or more, below a trillion, with at most four decimals.", "partnerCost");
        }
        if (!sameNumber(amount, l.partnerCost())) {
            ch.moneyChanged = true;
        }
        ch.set("PARTNER_COST", amount, "partnerCost", l.partnerCost());
        ch.set("PARTNER_COST_PER", text(m.get("per"), "partnerCost", 60), null, null);
        ch.set("PARTNER_COST_NOTE", text(m.get("note"), "partnerCost", 1000), null, null);
    }

    private void applyOwner(Change ch, Opened o, Object raw) {
        LineRow l = ch.line;
        String login = raw instanceof Map<?, ?> m ? text(m.get("login"), "owner", 120) : text(raw, "owner", 120);
        if (login == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Pick who answers the line.", "owner");
        }
        Person p = dao.teamMember(o.bid().bidId(), login).orElseThrow(() ->
                new ApiException(ErrorCode.VAL_RANGE, "Only people on this bid's team can own a line.", "owner"));
        if (l.owner() != null && l.owner().userId() == p.userId()) {
            return;
        }
        ch.set("OWNER_ID", p.userId(), "owner", l.owner() == null ? null : l.owner().login());
        if ("RETURNED".equals(ch.status)) {
            ch.set("WAITING_FOR_ID", p.userId(), null, null);
        }
        ch.detail.put("owner", login);
        ch.events.add("line.assigned");
    }

    // ================================================================== plumbing

    /** What one request knows to judge lines: rules, the roles, the bid's signers and the scale. */
    record Ctx(Opened o, Caller caller, List<FieldRule> fieldRules, List<SignoffRule> rules,
               Map<String, String> fitToCode, Map<String, ScaleCode> codes, boolean fourEyes,
               Map<String, List<ApprovalRule.Person>> alternates) {
    }

    /** The role that holds each reviewer kind (D1 routes to another holder of the same role on the bid). */
    static final Map<String, String> REVIEWER_ROLE = Map.of("COMMERCIAL", "COM", "PRODUCT", "PRV");

    /** Team members, other than the named reviewer, who hold the reviewer role for each kind within the bid's scope. */
    private Map<String, List<ApprovalRule.Person>> alternates(BidRow b) {
        Map<String, Long> named = Map.of("COMMERCIAL", b.commercialSigner() == null ? -1L : b.commercialSigner().userId(),
                "PRODUCT", b.productSigner() == null ? -1L : b.productSigner().userId());
        ScopedRecord rec = scoped(b);
        Map<String, List<ApprovalRule.Person>> out = new LinkedHashMap<>();
        List<Person> team = dao.team(b.bidId());
        REVIEWER_ROLE.forEach((kind, role) -> {
            List<ApprovalRule.Person> holders = new ArrayList<>();
            for (Person p : team) {
                if (p.userId() != named.get(kind) && iam.activeGrants(p.userId()).stream()
                        .anyMatch(g -> g.roleCode().equals(role) && g.contains(rec))) {
                    holders.add(new ApprovalRule.Person(p.userId(), p.name()));
                }
            }
            out.put(kind, holders);
        });
        return out;
    }

    private Ctx context(Opened o, Caller c) {
        Map<String, ScaleCode> codes = dao.scaleCodes(o.bid().scaleId()).stream()
                .collect(Collectors.toMap(ScaleCode::bankCode, s -> s, (a, b) -> a, LinkedHashMap::new));
        boolean fourEyes = settings.segregationOfDuties(o.bid().buCode());
        return new Ctx(o, c, policy.rules(SCREEN_WORKBENCH, "line"), dao.signoffRules(),
                dao.scaleFits(o.bid().scaleId()), codes, fourEyes, fourEyes ? alternates(o.bid()) : Map.of());
    }

    /** Opens a bid for a line change: the workbench screen, and only while the bid is open. */
    private Opened openForChange(Caller c, String bidRef) {
        Opened o = open(c, bidRef, List.of(SCREEN_WORKBENCH));
        if (!"OPEN".equals(o.bid().status())) {
            // DS-BID-11: once the final approver signs off, the response is locked and every write is refused.
            throw new ApiException(ErrorCode.BID_LOCKED,
                    "This bid is " + o.bid().status().toLowerCase() + ". Its lines can no longer change.");
        }
        return o;
    }

    private static long requireVersion(Long ifMatch) {
        if (ifMatch == null) {
            throw new ApiException(ErrorCode.VAL_REQ,
                    "Send If-Match with the version of the line you read, so you act on what you saw.", "version");
        }
        return ifMatch;
    }

    private Opened open(Caller c, String bidRef, List<String> screens) {
        BidRow b = dao.bid(bidRef).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no bid " + bidRef + "."));
        ScopedRecord rec = scoped(b);
        BooleanSupplier team = onTeam(b, c);
        access.require(c, "BID_READ", rec, team);
        Set<String> roles = access.rolesOn(c, rec, team);
        policy.requireAnyScreen(screens, roles);
        boolean approver = access.decide(c, "BID_LINE_APPROVE", rec, team).allowed();
        return new Opened(b, roles, approver);
    }

    private LineRow line(Opened o, String ref) {
        return dao.line(o.bid().bidId(), ref).orElseThrow(() ->
                new ApiException(ErrorCode.NOT_FOUND, "Bid " + o.bid().bidRef() + " has no line " + ref + "."));
    }

    private BooleanSupplier onTeam(BidRow b, Caller c) {
        Boolean[] memo = new Boolean[1];
        return () -> memo[0] != null ? memo[0] : (memo[0] = iam.onBidTeam(b.bidId(), c.userId()));
    }

    private static ScopedRecord scoped(BidRow b) {
        return new ScopedRecord(b.buCode(), b.productLine(), b.regionCode(), b.oppType(), null);
    }

    private static RecordRelation relation(Caller c, LineRow l) {
        boolean owner = l.owner() != null && l.owner().userId() == c.userId();
        boolean holder = "SIGNOFF".equals(l.status()) && l.waitingFor() != null && l.waitingFor().userId() == c.userId();
        return new RecordRelation(owner, holder);
    }

    private Map<String, Object> view(Ctx ctx, LineRow l) {
        Map<String, FieldAccess> fa = FieldPolicyService.resolve(ctx.fieldRules(), ctx.o().roles(), relation(ctx.caller(), l));
        // 10-Dec-2026 write sweep: once the bid is submitted (or the line locked) a save is refused with BID-LOCKED,
        // but access still said edit, so the workbench offered an Edit that could only fail. Access now reads.
        if (!"OPEN".equals(ctx.o().bid().status()) || "LOCKED".equals(l.status())) {
            fa = new LinkedHashMap<>(fa);
            fa.replaceAll((k, a) -> a == FieldAccess.EDIT ? FieldAccess.READ : a);
        }
        Map<String, Object> full = LineView.full(l, ctx.o().bid(), ctx.fitToCode(), ctx.codes());
        Verdict v = verdict(ctx, l);
        ReturnVerdict rv = ApprovalRule.returnOf(facts(l), asker(ctx));
        boolean canReturn = rv.ok() && fa.get("returnNote") == FieldAccess.EDIT;
        full.put("actions", LineView.map(
                "approve", LineView.approveAction(v),
                "return", LineView.map("ok", canReturn, "reason", canReturn ? null
                        : rv.ok() ? "Lines are returned by the reviewer they wait on." : rv.reason()),
                "reopen", LineView.reopenAction(l, ctx.caller().userId(), "OPEN".equals(ctx.o().bid().status()),
                        LineView.reviewer(ctx.o().bid(), ctx.caller().userId(), ctx.o().approver()))));
        Map<String, String> accessOut = new LinkedHashMap<>();
        fa.forEach((k, a) -> accessOut.put(k, a.name().toLowerCase()));
        full.put("access", accessOut);
        Map<String, Object> out = FieldPolicyService.visible(full, fa, LineView.STRUCTURAL);
        LineView.addDerived(out, l);
        return out;
    }

    private Verdict verdict(Ctx ctx, LineRow l) {
        return ApprovalRule.approvalOf(facts(l), asker(ctx), ctx.rules());
    }

    private static LineFacts facts(LineRow l) {
        return new LineFacts(l.status(), l.answer(), l.fit(), l.flags(), l.costDays(), l.promiseRelease(),
                l.owner() == null ? null : l.owner().userId(), l.signedKinds(), l.contentById(),
                l.waitingFor() == null ? null : new ApprovalRule.Person(l.waitingFor().userId(), l.waitingFor().name()));
    }

    private static Asker asker(Ctx ctx) {
        BidRow b = ctx.o().bid();
        Map<String, ApprovalRule.Person> signers = new LinkedHashMap<>();
        if (b.commercialSigner() != null) {
            signers.put("COMMERCIAL", new ApprovalRule.Person(b.commercialSigner().userId(), b.commercialSigner().name()));
        }
        if (b.productSigner() != null) {
            signers.put("PRODUCT", new ApprovalRule.Person(b.productSigner().userId(), b.productSigner().name()));
        }
        ApprovalRule.Person fap = b.finalApprover() == null ? null
                : new ApprovalRule.Person(b.finalApprover().userId(), b.finalApprover().name());
        return new Asker(new ApprovalRule.Person(ctx.caller().userId(), ctx.caller().displayName()), ctx.o().approver(),
                signers, ctx.fourEyes(), ctx.alternates(), fap);
    }

    /** Refuses, and audits the refusal in its own transaction, when any field is not editable for this person. */
    private void refuseUnlessEditable(Caller c, Opened o, Ctx ctx, LineRow l, Set<String> keys) {
        Map<String, FieldAccess> fa = FieldPolicyService.resolve(ctx.fieldRules(), o.roles(), relation(c, l));
        Refusal r = FieldPolicyService.firstRefusal(new TreeSet<>(keys), fa);
        if (r != null) {
            // Audited by the problem handler after this transaction has rolled back, on its own connection.
            throw new ApiException(r.code(), FieldPolicyService.message(r), r.field())
                    .audited(new AuditService.Entry(c.login(), "field.write.refused", "bid_line",
                            o.bid().bidRef() + "/" + l.ref(), o.bid().buCode(), "PRODUCT_LINE", o.bid().productLine(),
                            Map.of("field", r.field(), "code", r.code().code(), "screen", SCREEN_WORKBENCH,
                                    "fields", new TreeSet<>(keys), "roles", o.roles())));
        }
    }

    private static void checkVersion(LineRow l, long version) {
        if (l.version() != version) {
            throw new ApiException(ErrorCode.VERSION_STALE,
                    "Someone changed this line since you opened it. Reload it to see their change.", "version");
        }
    }

    /** Writes the line, its flags, one audit entry and the outbox events, all in the caller's transaction. */
    private void commit(Caller c, Opened o, Change ch, long version, String action) {
        LineRow l = ch.line;
        if (!ch.status.equals(l.status())) {
            ch.cols.put("STATUS", ch.status);
            ch.cols.put("STATE_SINCE", now());
            ch.detail.put("status", Map.of("from", l.status().toLowerCase(), "to", ch.status.toLowerCase()));
        } else if (ch.cols.containsKey("ANSWER_TEXT")) {
            ch.cols.put("STATE_SINCE", now());
        }
        if (dao.updateLine(l.lineId(), version, ch.cols, c.login()) == 0) {
            throw new ApiException(ErrorCode.VERSION_STALE,
                    "Someone changed this line since you opened it. Reload it to see their change.", "version");
        }
        ch.clear.forEach(f -> dao.clearFlag(l.lineId(), f, c.login()));
        ch.raise.forEach(f -> dao.raiseFlag(l.lineId(), f, c.login()));
        if (!ch.raise.isEmpty()) {
            ch.detail.put("flagsRaised", ch.raise.stream().map(String::toLowerCase).toList());
        }
        if (!ch.clear.isEmpty()) {
            ch.detail.put("flagsCleared", ch.clear.stream().map(String::toLowerCase).toList());
        }
        String id = o.bid().bidRef() + "/" + l.ref();
        audit.record(new AuditService.Entry(c.login(), action, "bid_line", id, o.bid().buCode(), "PRODUCT_LINE",
                o.bid().productLine(), ch.detail));
        List<String> events = new ArrayList<>();
        events.add(action);
        ch.events.stream().filter(e -> !events.contains(e)).forEach(events::add);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("bid", o.bid().bidRef());
        payload.put("line", l.ref());
        payload.put("by", c.login());
        payload.put("version", version + 1);
        payload.putAll(ch.detail);
        for (String e : events) {
            outbox.publish(e, "bid_line", id, payload);
        }
    }

    private Timestamp now() {
        return Timestamp.from(clock.instant());
    }

    private static Map<String, Object> bidSummary(BidRow b) {
        return LineView.map("ref", b.bidRef(), "title", b.title(), "account", b.accountName(), "stage", b.stageCode(),
                "productLine", b.productLine(), "release", b.release(), "status", b.status().toLowerCase(),
                "dueAt", b.dueAt() == null ? null : b.dueAt().toString(), "scale", b.scaleName(),
                "totalLines", b.totalLines(), "version", b.version(), "oppRef", b.oppRef());
    }

    /** The pending change to one line: columns, flags, events and the audit detail. */
    private static final class Change {
        final LineRow line;
        final Map<String, Object> cols = new LinkedHashMap<>();
        final Set<String> flags;
        final Set<String> raise = new TreeSet<>();
        final Set<String> clear = new TreeSet<>();
        final List<String> events = new ArrayList<>();
        final Map<String, Object> detail = new LinkedHashMap<>();
        String status;
        boolean moneyChanged;
        boolean fitChanged;

        /** True when what a reviewer signed (answer, fit, price, promise) changed. */
        boolean contentChanged() {
            return moneyChanged || fitChanged || cols.containsKey("ANSWER_TEXT");
        }

        Change(LineRow line) {
            this.line = line;
            this.flags = new TreeSet<>(line.flags());
            this.status = line.status();
        }

        void status(String s) {
            status = s;
        }

        /** Sets a column; when {@code field} is named, the before and after go into the audit detail. */
        void set(String col, Object value, String field, Object before) {
            cols.put(col, value);
            if (field != null) {
                detail.put(field, LineView.map("from", before, "to", value));
            }
        }

        void raiseFlag(String f) {
            if (clear.remove(f)) {
                flags.add(f);
                return;
            }
            if (flags.add(f)) {
                raise.add(f);
            }
        }

        void clearFlag(String f) {
            if (raise.remove(f)) {
                flags.remove(f);
                return;
            }
            if (flags.remove(f)) {
                clear.add(f);
            }
        }
    }

    // ================================================================== input helpers

    private static String text(Object o, String field, int max) {
        if (o == null) {
            return null;
        }
        if (!(o instanceof String s)) {
            throw new ApiException(ErrorCode.VAL_FMT, field + " must be text.", field);
        }
        String t = s.strip();
        // Oracle VARCHAR2 lengths are bytes in an AL32UTF8 database, so count bytes, not characters.
        if (t.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > max) {
            throw new ApiException(ErrorCode.VAL_RANGE, field + " is too long. Shorten it and try again.", field);
        }
        return t.isEmpty() ? null : t;
    }

    /** Case and spacing do not hide a match: "ACME  bank" still mentions "Acme Bank". */
    static boolean mentions(String text, String phrase) {
        return text != null && normalise(text).contains(normalise(phrase));
    }

    private static String normalise(String s) {
        return s.toLowerCase(java.util.Locale.ROOT).replaceAll("\\s+", " ").strip();
    }

    private static boolean sameNumber(BigDecimal a, BigDecimal b) {
        return a == null ? b == null : b != null && a.compareTo(b) == 0;
    }

    private static BigDecimal number(Object o, String field) {
        if (o == null) {
            return null;
        }
        try {
            return o instanceof Number n ? new BigDecimal(n.toString()) : new BigDecimal(o.toString().strip());
        } catch (NumberFormatException e) {
            throw new ApiException(ErrorCode.VAL_FMT, field + " must be a number.", field);
        }
    }

    private static Long asLong(Object o, String field) {
        BigDecimal n = number(o, field);
        try {
            return n == null ? null : n.longValueExact();
        } catch (ArithmeticException e) {
            throw new ApiException(ErrorCode.VAL_FMT, field + " must be a whole number.", field);
        }
    }
}
