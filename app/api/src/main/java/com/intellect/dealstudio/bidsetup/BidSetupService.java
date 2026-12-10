package com.intellect.dealstudio.bidsetup;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.bid.BidDao;
import com.intellect.dealstudio.bid.BidDao.BidRow;
import com.intellect.dealstudio.bid.BidDao.Person;
import com.intellect.dealstudio.bid.BidDao.SectionRow;
import com.intellect.dealstudio.bid.Fit;
import com.intellect.dealstudio.bidsetup.BidGate.Opened;
import com.intellect.dealstudio.bidsetup.BidSetupDao.Holder;
import com.intellect.dealstudio.bidsetup.BidSetupDao.Opportunity;
import com.intellect.dealstudio.bidsetup.BidSetupDao.Scale;
import com.intellect.dealstudio.bidsetup.BidSetupDao.ScaleCodeRow;
import com.intellect.dealstudio.bidsetup.BidSetupDao.SetupFacts;
import com.intellect.dealstudio.bidsetup.BidSetupDao.Template;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldAccess;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.iam.AccessService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.Grant;
import com.intellect.dealstudio.iam.ScopedRecord;
import com.intellect.dealstudio.jobs.OutboxService;

/**
 * DS-BID-01 bid set-up and DS-BID-03 the bid's scale mapping.
 *
 * <p>A bid is created from an open opportunity and a tracker template: the due date and time in the bank's time zone,
 * the sections (from the template, which the bid manager may rename, add to or trim), an owner per section and the
 * three sign-off people. The response scale is copied from the library, so mapping it for this bid never changes the
 * library. People are named by login; each must hold the role at the opportunity's scope.
 */
@Service
public class BidSetupService {

    /** The roles a section owner may hold (decision D2: sizing and legal leads own lines like the others). */
    static final Set<String> OWNER_ROLES = new LinkedHashSet<>(List.of("FNL", "TEC", "SIZ", "LEG"));
    static final Map<String, String> TEAM_ROLE = Map.of("FNL", "Functional lead", "TEC", "Technical lead",
            "SIZ", "Sizing lead", "LEG", "Legal lead", "PRV", "Product reviewer", "COM", "Commercial",
            "FAP", "Final approver", "BID", "Bid manager");
    static final Map<String, String> MONEY_RULES = Map.of("priced", "PRICED", "dated", "DATED", "free", "FREE",
            "none", "NONE");
    static final Pattern SECTION_CODE = Pattern.compile("[A-Za-z0-9][A-Za-z0-9.\\-]{0,19}");
    static final Pattern DATE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
    static final Pattern TIME = Pattern.compile("\\d{2}:\\d{2}");
    static final int MAX_SECTIONS = 30;
    static final Set<String> BID_STRUCTURAL = Set.of("ref", "status", "version", "sections", "signOff", "lineCount",
            "importStatus", "access");

    private final BidSetupDao dao;
    private final BidDao bids;
    private final BidGate gate;
    private final AccessService access;
    private final FieldPolicyService policy;
    private final AuditService audit;
    private final OutboxService outbox;
    private final Clock clock;

    public BidSetupService(BidSetupDao dao, BidDao bids, BidGate gate, AccessService access, FieldPolicyService policy,
                           AuditService audit, OutboxService outbox, Clock clock) {
        this.dao = dao;
        this.bids = bids;
        this.gate = gate;
        this.access = access;
        this.policy = policy;
        this.audit = audit;
        this.outbox = outbox;
        this.clock = clock;
    }

    // ================================================================== what a new bid can start from

    /** Opportunities the person may create a bid for, the tracker templates and the library scales. */
    @Transactional(readOnly = true)
    public Map<String, Object> options(Caller c) {
        requireCreatePermission(c);
        List<Map<String, Object>> opps = new ArrayList<>();
        for (Opportunity o : dao.openOpportunities()) {
            if (access.decide(c, "BID_CREATE", scoped(o), () -> true).allowed()) {
                opps.add(map("ref", o.ref(), "account", o.account(), "title", o.title(), "stage", o.stage(),
                        "productLine", o.productLine(), "region", o.region(), "timeZone", o.timeZone(),
                        "bidRef", o.bidRef()));
            }
        }
        List<Map<String, Object>> templates = new ArrayList<>();
        for (Template t : dao.templates()) {
            List<Map<String, Object>> secs = t.sections().stream()
                    .map(s -> map("code", s.code(), "name", s.name(), "ownerRole", s.ownerRole())).toList();
            templates.add(map("code", t.code(), "name", t.name(), "description", t.description(),
                    "productLine", t.productLine(), "sections", secs));
        }
        List<Map<String, Object>> scales = new ArrayList<>();
        for (Scale s : dao.libraryScales()) {
            scales.add(map("code", s.code(), "name", s.name(), "codes", codes(dao.scaleCodes(s.id()))));
        }
        return map("opportunities", opps, "templates", templates, "scales", scales);
    }

    /** The people each set-up role can go to on this opportunity: holders of the role at its scope. */
    @Transactional(readOnly = true)
    public Map<String, Object> people(Caller c, String oppRef) {
        Opportunity o = openableOpportunity(c, oppRef);
        ScopedRecord rec = scoped(o);
        return map("sectionOwners", candidates(rec, OWNER_ROLES), "productReviewers", candidates(rec, Set.of("PRV")),
                "commercialReviewers", candidates(rec, Set.of("COM")), "finalApprovers", candidates(rec, Set.of("FAP")));
    }

    private List<Map<String, Object>> candidates(ScopedRecord rec, Set<String> roles) {
        Map<String, Map<String, Object>> byLogin = new LinkedHashMap<>();
        Map<String, Set<String>> rolesOf = new LinkedHashMap<>();
        for (Holder h : dao.holders(roles)) {
            Grant g = new Grant(h.roleCode(), null, h.buCode(), h.productLine(), h.regionCode(), h.oppType(), null, false, Set.of());
            if (g.contains(rec)) {
                byLogin.putIfAbsent(h.login(), map("login", h.login(), "name", h.name()));
                rolesOf.computeIfAbsent(h.login(), k -> new TreeSet<>()).add(h.roleCode());
            }
        }
        List<Map<String, Object>> out = new ArrayList<>();
        byLogin.forEach((login, m) -> {
            m.put("roles", List.copyOf(rolesOf.get(login)));
            out.add(m);
        });
        out.sort((a, b) -> ((String) a.get("name")).compareTo((String) b.get("name")));
        return out;
    }

    private Holder holder(ScopedRecord rec, Set<String> roles, String login) {
        if (login == null) {
            return null;
        }
        for (Holder h : dao.holders(roles)) {
            Grant g = new Grant(h.roleCode(), null, h.buCode(), h.productLine(), h.regionCode(), h.oppType(), null, false, Set.of());
            if (h.login().equals(login) && g.contains(rec)) {
                return h;
            }
        }
        return null;
    }

    private void requireCreatePermission(Caller c) {
        if (c.grants().stream().noneMatch(g -> g.permissions().contains("BID_CREATE"))) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Your role does not set up bids.");
        }
    }

    private Opportunity openableOpportunity(Caller c, String oppRef) {
        requireCreatePermission(c);
        Opportunity o = dao.opportunity(oppRef).orElseThrow(() ->
                new ApiException(ErrorCode.NOT_FOUND, "There is no open opportunity " + oppRef + "."));
        access.require(c, "BID_CREATE", scoped(o), () -> true);
        policy.requireScreen(BidGate.SCREEN_SETUP, access.rolesOn(c, scoped(o), () -> true));
        return o;
    }

    // ================================================================== create

    @Transactional
    public Map<String, Object> create(Caller c, Map<String, Object> body) {
        requireCreatePermission(c);
        String oppRef = text(body.get("opportunity"));
        if (oppRef == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Pick the opportunity this bid answers.", "opportunity");
        }
        dao.lockOpportunity(oppRef);
        Opportunity opp = dao.opportunity(oppRef).orElseThrow(() ->
                new ApiException(ErrorCode.VAL_UNKNOWN, "There is no open opportunity " + oppRef + ".", "opportunity"));
        ScopedRecord rec = scoped(opp);
        access.require(c, "BID_CREATE", rec, () -> true);
        Set<String> roles = access.rolesOn(c, rec, () -> true);
        policy.requireScreen(BidGate.SCREEN_SETUP, roles);
        Map<String, FieldAccess> fa = allSetupFields(roles);
        gate.requireEdit(c, BidGate.SCREEN_SETUP, fa, policyKeys(body.keySet()), "bid", oppRef, opp.buCode(),
                opp.productLine(), roles);
        if (opp.bidRef() != null) {
            throw new ApiException(ErrorCode.BID_EXISTS, opp.account() + " already has bid " + opp.bidRef()
                    + " for this opportunity. Open it instead.", "opportunity");
        }

        Instant due = due(body, null);
        String tz = text(body.get("timeZone"));
        String tplCode = required(body, "template", "Pick the tracker template.");
        String scaleCode = required(body, "scale", "Pick the bank's response scale.");
        List<SectionIn> sections = sectionsIn(body.get("sections"), rec, true);
        Holder prv = person(body, "productReviewer", rec, Set.of("PRV"), "the product reviewer role");
        Holder com = person(body, "commercialReviewer", rec, Set.of("COM"), "the commercial role");
        Holder fap = person(body, "finalApprover", rec, Set.of("FAP"), "the final approver role");
        Template tpl = dao.template(tplCode).orElseThrow(() ->
                new ApiException(ErrorCode.VAL_UNKNOWN, "There is no tracker template " + tplCode + ".", "template"));
        Scale lib = dao.libraryScales().stream().filter(s -> s.code().equals(scaleCode)).findFirst().orElseThrow(() ->
                new ApiException(ErrorCode.VAL_UNKNOWN, "There is no response scale " + scaleCode + " in the library.", "scale"));

        // The opportunity is locked, so no second bid for it can appear now. Another opportunity's bid may take the
        // same next number at the same moment; then the insert fails on the unique reference and the next number is
        // tried. The scale copy goes first and is keyed on the reference too, so a clash leaves nothing behind.
        String ref = null;
        long scaleId = 0, bidId = 0;
        for (int attempt = 0; ref == null; attempt++) {
            String candidate = nextRef(due, tz, attempt);
            try {
                scaleId = dao.copyScale(lib, candidate, opp.buCode(), opp.region(), c.login());
                bidId = dao.insertBid(new BidSetupDao.NewBid(candidate, opp, due, tz, scaleId, tpl.id(), c.userId(), com.userId(),
                        prv.userId(), fap.userId(), c.login()));
                ref = candidate;
            } catch (DuplicateKeyException e) {
                if (attempt >= 4) {
                    throw new ApiException(ErrorCode.BID_EXISTS, "Another bid was set up at the same moment. Try again.", "opportunity");
                }
            }
        }
        dao.addToTeam(bidId, c.userId(), "Bid manager", c.login());
        int sort = 0;
        for (SectionIn s : sections) {
            dao.insertSection(bidId, s.code(), s.name(), s.owner().userId(), sort++, opp.buCode(), opp.productLine(), c.login());
            dao.addToTeam(bidId, s.owner().userId(), TEAM_ROLE.get(s.owner().roleCode()), c.login());
        }
        dao.addToTeam(bidId, prv.userId(), "Product reviewer", c.login());
        dao.addToTeam(bidId, com.userId(), "Commercial", c.login());
        dao.addToTeam(bidId, fap.userId(), "Final approver", c.login());
        dao.addSellersOf(bidId, oppRef, c.login());

        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("opportunity", oppRef);
        detail.put("template", tplCode);
        detail.put("scale", scaleCode);
        detail.put("dueAt", DateTimeFormatter.ISO_INSTANT.format(due));
        detail.put("timeZone", tz);
        detail.put("sections", sections.stream().map(s -> s.code() + ":" + s.owner().login()).toList());
        audit.record(new AuditService.Entry(c.login(), "bid.created", "bid", ref, opp.buCode(), "PRODUCT_LINE",
                opp.productLine(), detail));
        outbox.publish("bid.created", "bid", ref, Map.of("bidRef", ref, "opportunity", oppRef,
                "dueAt", DateTimeFormatter.ISO_INSTANT.format(due), "sections", sections.size(), "by", c.login()));
        return setupView(c, ref);
    }

    /** Next reference for the due date's year in the bank's zone: BID-2027-002 after BID-2027-001. */
    private String nextRef(Instant due, String tz, int skip) {
        String prefix = "BID-" + due.atZone(ZoneId.of(tz)).getYear() + "-";
        int max = 0;
        for (String r : dao.bidRefsLike(prefix)) {
            try {
                max = Math.max(max, Integer.parseInt(r.substring(prefix.length())));
            } catch (NumberFormatException e) {
                // a reference typed by hand in another form does not take part in numbering
            }
        }
        return prefix + String.format(Locale.ROOT, "%03d", max + 1 + skip);
    }

    record SectionIn(String code, String name, Holder owner) {
    }

    @SuppressWarnings("unchecked")
    private List<SectionIn> sectionsIn(Object raw, ScopedRecord rec, boolean create) {
        if (!(raw instanceof List<?> list) || list.isEmpty()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Add at least one section.", "sections");
        }
        if (list.size() > MAX_SECTIONS) {
            throw new ApiException(ErrorCode.VAL_RANGE, "A bid can have up to 30 sections.", "sections");
        }
        List<SectionIn> out = new ArrayList<>();
        Set<String> codes = new HashSet<>();
        for (int i = 0; i < list.size(); i++) {
            String at = "sections[" + i + "]";
            if (!(list.get(i) instanceof Map<?, ?> m)) {
                throw new ApiException(ErrorCode.VAL_FMT, "Each section needs a code, a name and an owner.", at);
            }
            Map<String, Object> s = (Map<String, Object>) m;
            String code = text(s.get("code"));
            if (code == null) {
                throw new ApiException(ErrorCode.VAL_REQ, "Section " + (i + 1) + " needs a code.", at + ".code");
            }
            if (!SECTION_CODE.matcher(code).matches()) {
                throw new ApiException(ErrorCode.VAL_FMT, "Section codes are up to 20 letters, digits, dots or dashes.", at + ".code");
            }
            if (!codes.add(code.toUpperCase(Locale.ROOT))) {
                throw new ApiException(ErrorCode.VAL_RANGE, "Two sections share the code " + code + ".", at + ".code");
            }
            String name = text(s.get("name"));
            if (!create && name != null) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "Section names are set when the bid is created. Send the code and the owner.", at + ".name");
            }
            if (create && name == null) {
                throw new ApiException(ErrorCode.VAL_REQ, "Section " + code + " needs a name.", at + ".name");
            }
            if (name != null && ImportRows.storedLength(name) > 300) {
                throw new ApiException(ErrorCode.VAL_RANGE, "Section names can be up to 300 characters.", at + ".name");
            }
            String login = text(s.get("owner"));
            if (login == null) {
                throw new ApiException(ErrorCode.VAL_REQ, "Pick who answers section " + code + ".", at + ".owner");
            }
            Holder h = holder(rec, OWNER_ROLES, login);
            if (h == null) {
                throw new ApiException(ErrorCode.VAL_RANGE, login + " does not hold a lead role on this product line.", at + ".owner");
            }
            out.add(new SectionIn(code, name, h));
        }
        return out;
    }

    private Holder person(Map<String, Object> body, String field, ScopedRecord rec, Set<String> roles, String roleText) {
        String login = text(body.get(field));
        if (login == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Pick the " + switch (field) {
                case "productReviewer" -> "product reviewer";
                case "commercialReviewer" -> "commercial reviewer";
                default -> "final approver";
            } + ".", field);
        }
        Holder h = holder(rec, roles, login);
        if (h == null) {
            throw new ApiException(ErrorCode.VAL_RANGE, login + " does not hold " + roleText + " for this bid.", field);
        }
        return h;
    }

    /** The due moment from dueDate, dueTime and timeZone, read in the bank's zone. It must be in the future. */
    private Instant due(Map<String, Object> body, Instant stored) {
        String d = text(body.get("dueDate")), t = text(body.get("dueTime")), tz = text(body.get("timeZone"));
        if (d == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Enter the date the response is due.", "dueDate");
        }
        if (t == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Enter the time the response is due.", "dueTime");
        }
        if (tz == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Pick the bank's time zone.", "timeZone");
        }
        LocalDate date;
        LocalTime time;
        try {
            if (!DATE.matcher(d).matches()) {
                throw new DateTimeParseException("date", d, 0);
            }
            date = LocalDate.parse(d);
        } catch (DateTimeParseException e) {
            throw new ApiException(ErrorCode.VAL_FMT, "Enter the due date as a date, for example 26 Feb 2027.", "dueDate");
        }
        try {
            if (!TIME.matcher(t).matches()) {
                throw new DateTimeParseException("time", t, 0);
            }
            time = LocalTime.parse(t);
        } catch (DateTimeParseException e) {
            throw new ApiException(ErrorCode.VAL_FMT, "Enter the due time as hours and minutes, for example 17:00.", "dueTime");
        }
        if (!tz.contains("/") || !ZoneId.getAvailableZoneIds().contains(tz)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Pick the bank's time zone from the list.", "timeZone");
        }
        Instant due = LocalDateTime.of(date, time).atZone(ZoneId.of(tz)).toInstant();
        // Re-sending the deadline the bid already has is never refused, even once it has passed.
        if (!due.equals(stored) && !due.isAfter(clock.instant())) {
            throw new ApiException(ErrorCode.VAL_RANGE, "The due date and time have passed. Enter a time still to come.", "dueDate");
        }
        return due;
    }

    // ================================================================== read and change the set-up

    @Transactional(readOnly = true)
    public Map<String, Object> setup(Caller c, String bidRef) {
        gate.open(c, bidRef, BidGate.SCREEN_SETUP);
        return setupView(c, bidRef);
    }

    Map<String, Object> setupView(Caller c, String bidRef) {
        Opened o = gate.open(c, bidRef, BidGate.SCREEN_SETUP);
        BidRow b = o.bid();
        SetupFacts f = dao.setupFacts(b.bidId()).orElseThrow();
        Map<String, FieldAccess> bidFa = gate.fields(BidGate.SCREEN_SETUP, "bid", o.roles());
        Map<String, FieldAccess> secFa = gate.fields(BidGate.SCREEN_SETUP, "sections", o.roles());
        Map<String, FieldAccess> signFa = gate.fields(BidGate.SCREEN_SETUP, "signOff", o.roles());

        String tz = f.timeZone() == null ? "UTC" : f.timeZone();
        LocalDateTime local = LocalDateTime.ofInstant(b.dueAt(), ZoneId.of(tz));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ref", b.bidRef());
        m.put("title", b.title());
        m.put("account", b.accountName());
        m.put("opportunity", f.oppRef());
        m.put("stage", b.stageCode());
        m.put("status", b.status().toLowerCase(Locale.ROOT));
        m.put("dueAt", DateTimeFormatter.ISO_INSTANT.format(b.dueAt()));
        m.put("dueDate", local.toLocalDate().toString());
        m.put("dueTime", String.format(Locale.ROOT, "%02d:%02d", local.getHour(), local.getMinute()));
        m.put("timeZone", tz);
        if (f.templateCode() != null) {
            m.put("trackerTemplate", map("code", f.templateCode(), "name", f.templateName()));
        }
        m.put("scale", map("name", b.scaleName(), "own", "BID".equals(f.scaleScopeType())));
        List<Map<String, Object>> sections = new ArrayList<>();
        for (SectionRow s : bids.sections(b.bidId())) {
            Map<String, Object> sm = map("code", s.code(), "name", s.name(), "totalLines", s.totalLines(),
                    "importedLines", s.loaded(), "sectionOwner", person(s.owner()));
            sections.add(FieldPolicyService.visible(sm, secFa, Set.of("code", "name", "totalLines", "importedLines")));
        }
        m.put("sections", sections);
        m.put("signOff", FieldPolicyService.visible(map("productReviewer", person(b.productSigner()),
                "commercialReviewer", person(b.commercialSigner()), "finalApprover", person(b.finalApprover())),
                signFa, Set.of()));
        m.put("lineCount", dao.lineCount(b.bidId()));
        m.put("importStatus", dao.currentImport(b.bidId()).map(i -> i.status().toLowerCase(Locale.ROOT)).orElse("none"));
        m.put("version", b.version());
        Map<String, String> acc = new LinkedHashMap<>();
        for (Map<String, FieldAccess> part : List.of(bidFa, secFa, signFa)) {
            part.forEach((k, v) -> acc.put(k, v.name().toLowerCase(Locale.ROOT)));
        }
        m.put("access", acc);
        // The opportunity follows the account; the due fields follow dueAt.
        Map<String, FieldAccess> view = new LinkedHashMap<>(bidFa);
        if (bidFa.containsKey("account")) {
            view.put("opportunity", bidFa.get("account"));
        }
        if (bidFa.containsKey("dueAt")) {
            view.put("dueDate", bidFa.get("dueAt"));
            view.put("dueTime", bidFa.get("dueAt"));
            view.put("timeZone", bidFa.get("dueAt"));
        }
        return FieldPolicyService.visible(m, view, BID_STRUCTURAL);
    }

    /**
     * Changes the due date and time, section owners or sign-off people. Lines still with a section's previous owner,
     * and not yet signed or approved, move to the new owner (line.assigned). Everyone named joins the deal team.
     */
    @Transactional
    public Map<String, Object> updateSetup(Caller c, String bidRef, Long version, Map<String, Object> body) {
        Opened o = gate.open(c, bidRef, BidGate.SCREEN_SETUP);
        gate.requireChange(c, o, "BID_ASSIGN");
        BidRow b = o.bid();
        Set<String> unknown = new TreeSet<>(body.keySet());
        unknown.removeAll(Set.of("dueDate", "dueTime", "timeZone", "sections", "productReviewer", "commercialReviewer",
                "finalApprover", "version"));
        if (!unknown.isEmpty()) {
            String k = unknown.iterator().next();
            throw new ApiException(ErrorCode.VAL_UNKNOWN, k + " cannot be changed here.", k);
        }
        Map<String, FieldAccess> fa = allSetupFields(o.roles());
        gate.requireEdit(c, BidGate.SCREEN_SETUP, fa, policyKeys(body.keySet()), "bid", bidRef, b.buCode(),
                b.productLine(), o.roles());
        long v = version != null ? version : body.get("version") instanceof Number n ? n.longValue() : -1;
        if (v < 0) {
            throw new ApiException(ErrorCode.VAL_REQ, "Send the bid's version as If-Match.", "version");
        }
        if (v != b.version()) {
            throw new ApiException(ErrorCode.VERSION_STALE, "Someone changed this bid since you opened it. Reload to see their change.", "version");
        }
        ScopedRecord rec = BidGate.scoped(b);
        SetupFacts f = dao.setupFacts(b.bidId()).orElseThrow();
        boolean dueChange = body.containsKey("dueDate") || body.containsKey("dueTime") || body.containsKey("timeZone");
        Instant due = dueChange ? due(body, b.dueAt()) : b.dueAt();
        String tz = dueChange ? text(body.get("timeZone")) : f.timeZone();
        Holder prv = body.containsKey("productReviewer") ? person(body, "productReviewer", rec, Set.of("PRV"), "the product reviewer role") : null;
        Holder com = body.containsKey("commercialReviewer") ? person(body, "commercialReviewer", rec, Set.of("COM"), "the commercial role") : null;
        Holder fap = body.containsKey("finalApprover") ? person(body, "finalApprover", rec, Set.of("FAP"), "the final approver role") : null;
        List<SectionIn> sections = body.containsKey("sections") ? sectionsIn(body.get("sections"), rec, false) : List.of();
        Map<String, SectionRow> existing = new LinkedHashMap<>();
        bids.sections(b.bidId()).forEach(s -> existing.put(s.code(), s));
        for (int i = 0; i < sections.size(); i++) {
            if (!existing.containsKey(sections.get(i).code())) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "This bid has no section " + sections.get(i).code() + ".",
                        "sections[" + i + "].code");
            }
        }

        int n = dao.updateBidSetup(b.bidId(), v, due, tz,
                prv != null ? prv.userId() : b.productSigner().userId(),
                com != null ? com.userId() : b.commercialSigner().userId(),
                fap != null ? Long.valueOf(fap.userId()) : b.finalApprover() == null ? null : b.finalApprover().userId(),
                c.login());
        if (n == 0) {
            throw new ApiException(ErrorCode.VERSION_STALE, "Someone changed this bid since you opened it. Reload to see their change.", "version");
        }
        List<String> moved = new ArrayList<>();
        for (SectionIn s : sections) {
            SectionRow was = existing.get(s.code());
            if (was.owner() != null && was.owner().userId() == s.owner().userId()) {
                continue;
            }
            dao.setSectionOwner(b.bidId(), s.code(), s.owner().userId(), c.login());
            dao.addToTeam(b.bidId(), s.owner().userId(), TEAM_ROLE.get(s.owner().roleCode()), c.login());
            if (was.owner() != null) {
                for (BidSetupDao.OpenLine l : dao.movableLines(b.bidId(), s.code(), was.owner().userId())) {
                    dao.moveLine(l.lineId(), s.owner().userId(), c.login());
                    moved.add(l.ref());
                    outbox.publish("line.assigned", "bid_line", bidRef + "/" + l.ref(),
                            Map.of("bidRef", bidRef, "lineRef", l.ref(), "owner", s.owner().login(), "by", c.login()));
                }
            }
        }
        if (prv != null) {
            dao.addToTeam(b.bidId(), prv.userId(), "Product reviewer", c.login());
        }
        if (com != null) {
            dao.addToTeam(b.bidId(), com.userId(), "Commercial", c.login());
        }
        if (fap != null) {
            dao.addToTeam(b.bidId(), fap.userId(), "Final approver", c.login());
        }
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("fields", new TreeSet<>(body.keySet()));
        if (dueChange) {
            detail.put("dueAt", DateTimeFormatter.ISO_INSTANT.format(due));
            detail.put("timeZone", tz);
        }
        detail.put("linesMoved", moved);
        audit.record(new AuditService.Entry(c.login(), "bid.setup.updated", "bid", bidRef, b.buCode(), "PRODUCT_LINE",
                b.productLine(), detail));
        return setupView(c, bidRef);
    }

    private Map<String, FieldAccess> allSetupFields(Set<String> roles) {
        Map<String, FieldAccess> fa = new LinkedHashMap<>(gate.fields(BidGate.SCREEN_SETUP, "bid", roles));
        fa.putAll(gate.fields(BidGate.SCREEN_SETUP, "sections", roles));
        fa.putAll(gate.fields(BidGate.SCREEN_SETUP, "signOff", roles));
        return fa;
    }

    /** The field-policy keys a set-up body writes. */
    static Set<String> policyKeys(Set<String> bodyKeys) {
        Set<String> out = new TreeSet<>();
        for (String k : bodyKeys) {
            switch (k) {
                case "opportunity" -> out.add("account");
                case "dueDate", "dueTime", "timeZone" -> out.add("dueAt");
                case "template" -> out.add("trackerTemplate");
                case "scale" -> out.add("scale");
                case "sections" -> out.add("sectionOwner");
                case "productReviewer", "commercialReviewer", "finalApprover" -> out.add(k);
                default -> {
                    // version and unknown keys are checked elsewhere
                }
            }
        }
        return out;
    }

    // ================================================================== DS-BID-03 the bid's scale

    @Transactional(readOnly = true)
    public Map<String, Object> scaleMapping(Caller c, String bidRef) {
        Opened o = gate.open(c, bidRef, BidGate.SCREEN_SCALE);
        return scaleView(o, dao.scale(o.bid().scaleId()).orElseThrow());
    }

    private Map<String, Object> scaleView(Opened o, Scale s) {
        Map<String, FieldAccess> fa = gate.fields(BidGate.SCREEN_SCALE, "scale", o.roles());
        List<Map<String, Object>> codes = new ArrayList<>();
        for (ScaleCodeRow r : dao.scaleCodes(s.id())) {
            Map<String, Object> cm = map("code", r.code(), "label", r.label(), "note", r.note(),
                    "score", fa.containsKey("scorePerCode") ? r.score() : null,
                    "moneyRule", fa.containsKey("moneyRulePerCode") ? r.moneyRule().toLowerCase(Locale.ROOT) : null);
            codes.add(cm);
        }
        Map<String, String> fits = dao.scaleFits(s.id());
        List<Map<String, Object>> fitRows = new ArrayList<>();
        if (fa.containsKey("bankCodeForEachOfOurFits")) {
            for (Fit f : Fit.values()) {
                fitRows.add(map("fit", f.label(), "code", fits.get(f.name())));
            }
        }
        Map<String, String> acc = new LinkedHashMap<>();
        fa.forEach((k, v) -> acc.put(k, v.name().toLowerCase(Locale.ROOT)));
        Map<String, Object> m = map("bidRef", o.bid().bidRef(), "name", s.name(), "own", "BID".equals(s.scopeType()),
                "codes", codes, "access", acc, "version", s.version());
        if (fa.containsKey("bankCodeForEachOfOurFits")) {
            m.put("fits", fitRows);
        }
        if (fa.containsKey("dayRate")) {
            // 10-Dec-2026: the bid's blended day rate, which prices costed lines on the workbench and the submission.
            BidRow b = o.bid();
            m.put("dayRate", b.dayRate() == null ? null : map("amount", b.dayRate(), "currency", b.dayRateCcy()));
        }
        return m;
    }

    /**
     * Maps our fits to the bank's codes ({@code fits}: all six, label to code) and sets money rules per code
     * ({@code moneyRules}: code to priced, dated, free or none). A library scale is copied for this bid first.
     */
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> updateScaleMapping(Caller c, String bidRef, Long version, Map<String, Object> body) {
        Opened o = gate.open(c, bidRef, BidGate.SCREEN_SCALE);
        gate.requireChange(c, o, "BID_READ");
        BidRow b = o.bid();
        Set<String> unknown = new TreeSet<>(body.keySet());
        unknown.removeAll(Set.of("fits", "moneyRules", "dayRate", "version"));
        if (!unknown.isEmpty()) {
            String k = unknown.iterator().next();
            throw new ApiException(ErrorCode.VAL_UNKNOWN, k + " cannot be changed here.", k);
        }
        Set<String> keys = new TreeSet<>();
        if (body.containsKey("fits")) {
            keys.add("bankCodeForEachOfOurFits");
        }
        if (body.containsKey("moneyRules")) {
            keys.add("moneyRulePerCode");
        }
        if (body.containsKey("dayRate")) {
            keys.add("dayRate");
        }
        if (keys.isEmpty()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Send the fit mapping, the money rules or the day rate to change.", "fits");
        }
        gate.requireEdit(c, BidGate.SCREEN_SCALE, gate.fields(BidGate.SCREEN_SCALE, "scale", o.roles()), keys,
                "bid_scale", bidRef, b.buCode(), b.productLine(), o.roles());
        Scale s = dao.scale(dao.lockBid(b.bidId())).orElseThrow();
        long v = version != null ? version : body.get("version") instanceof Number n ? n.longValue() : -1;
        if (v < 0) {
            throw new ApiException(ErrorCode.VAL_REQ, "Send the scale's version as If-Match.", "version");
        }
        if (v != s.version()) {
            throw new ApiException(ErrorCode.VERSION_STALE, "Someone changed this scale since you opened it. Reload to see their change.", "version");
        }
        Set<String> codes = new LinkedHashSet<>();
        dao.scaleCodes(s.id()).forEach(r -> codes.add(r.code()));
        Map<String, String> fitsIn = new LinkedHashMap<>();
        if (body.containsKey("fits")) {
            if (!(body.get("fits") instanceof Map<?, ?> fm)) {
                throw new ApiException(ErrorCode.VAL_FMT, "Send the fits as our fit to the bank's code.", "fits");
            }
            for (Fit f : Fit.values()) {
                Object raw = ((Map<String, Object>) fm).get(f.label());
                String code = text(raw);
                if (code == null) {
                    throw new ApiException(ErrorCode.VAL_REQ, "Pick the bank's code for " + f.label() + ".", "fits." + f.label());
                }
                if (!codes.contains(code)) {
                    throw new ApiException(ErrorCode.VAL_RANGE, code + " is not one of this scale's codes.", "fits." + f.label());
                }
                fitsIn.put(f.name(), code);
            }
            for (Object k : fm.keySet()) {
                if (Fit.fromLabel(String.valueOf(k)).filter(f -> f.label().equals(k)).isEmpty()) {
                    throw new ApiException(ErrorCode.VAL_UNKNOWN, k + " is not one of our fits.", "fits");
                }
            }
        }
        Map<String, String> rulesIn = new LinkedHashMap<>();
        if (body.containsKey("moneyRules")) {
            if (!(body.get("moneyRules") instanceof Map<?, ?> rm) || rm.isEmpty()) {
                throw new ApiException(ErrorCode.VAL_FMT, "Send the money rules as the bank's code to a rule.", "moneyRules");
            }
            for (Map.Entry<?, ?> e : rm.entrySet()) {
                String code = String.valueOf(e.getKey());
                if (!codes.contains(code)) {
                    throw new ApiException(ErrorCode.VAL_UNKNOWN, code + " is not one of this scale's codes.", "moneyRules." + code);
                }
                String rule = MONEY_RULES.get(String.valueOf(e.getValue()).toLowerCase(Locale.ROOT));
                if (rule == null) {
                    throw new ApiException(ErrorCode.VAL_RANGE, "A money rule is priced, dated, free or none.", "moneyRules." + code);
                }
                rulesIn.put(code, rule);
            }
        }

        BigDecimal rateIn = null;
        String ccyIn = null;
        if (body.containsKey("dayRate")) {
            if (!(body.get("dayRate") instanceof Map<?, ?> dm)) {
                throw new ApiException(ErrorCode.VAL_FMT, "Send the day rate as an amount and a currency.", "dayRate");
            }
            Object amt = dm.get("amount");
            try {
                rateIn = amt instanceof Number n ? new BigDecimal(n.toString()) : amt == null ? null : new BigDecimal(String.valueOf(amt).trim());
            } catch (NumberFormatException e) {
                throw new ApiException(ErrorCode.VAL_FMT, "Enter the day rate as a number.", "dayRate.amount");
            }
            if (rateIn == null) {
                throw new ApiException(ErrorCode.VAL_REQ, "Enter the day rate.", "dayRate.amount");
            }
            if (rateIn.signum() <= 0 || rateIn.compareTo(new BigDecimal("1000000")) >= 0 || rateIn.scale() > 2) {
                throw new ApiException(ErrorCode.VAL_RANGE, "A day rate is more than 0 and under 1,000,000, with at most two decimals.", "dayRate.amount");
            }
            ccyIn = text(dm.get("currency"));
            ccyIn = ccyIn == null ? null : ccyIn.toUpperCase(Locale.ROOT);
            if (ccyIn == null || !ccyIn.matches("[A-Z]{3}")) {
                throw new ApiException(ErrorCode.VAL_FMT, "Give the currency as its three-letter code, such as USD.", "dayRate.currency");
            }
        }
        boolean scaleChanges = !fitsIn.isEmpty() || !rulesIn.isEmpty();
        if (scaleChanges && !"BID".equals(s.scopeType())) {
            long copy = dao.copyScale(s, bidRef, b.buCode(), b.regionCode(), c.login());
            dao.pointBidAtScale(b.bidId(), copy);
            s = dao.scale(copy).orElseThrow();
        }
        // A day rate alone never copies a library scale (nor bumps the library's version); the If-Match check above still applies.
        if ((scaleChanges || "BID".equals(s.scopeType())) && dao.bumpScale(s.id(), s.version(), c.login()) == 0) {
            throw new ApiException(ErrorCode.VERSION_STALE, "Someone changed this scale since you opened it. Reload to see their change.", "version");
        }
        long scaleId = s.id();
        fitsIn.forEach((fit, code) -> dao.setFit(scaleId, fit, code));
        rulesIn.forEach((code, rule) -> dao.setMoneyRule(scaleId, code, rule));
        if (rateIn != null) {
            dao.setDayRate(b.bidId(), rateIn, ccyIn, c.login());
        }
        Map<String, Object> detail = new LinkedHashMap<>();
        if (!fitsIn.isEmpty()) {
            detail.put("fits", fitsIn);
        }
        if (!rulesIn.isEmpty()) {
            detail.put("moneyRules", rulesIn);
        }
        if (rateIn != null) {
            detail.put("dayRate", Map.of("amount", rateIn, "currency", ccyIn));
        }
        audit.record(new AuditService.Entry(c.login(), "scale.mapping.updated", "bid_scale", bidRef, b.buCode(),
                "PRODUCT_LINE", b.productLine(), detail));
        outbox.publish("scale.published", "bid_scale", bidRef, Map.of("bidRef", bidRef, "scale", s.name(),
                "changed", new TreeSet<>(keys), "by", c.login()));
        return scaleView(gate.open(c, bidRef, BidGate.SCREEN_SCALE), dao.scale(scaleId).orElseThrow());
    }

    // ================================================================== helpers

    private static List<Map<String, Object>> codes(List<ScaleCodeRow> rows) {
        return rows.stream().map(r -> map("code", r.code(), "label", r.label(), "score", r.score(),
                "moneyRule", r.moneyRule().toLowerCase(Locale.ROOT), "note", r.note())).toList();
    }

    private static ScopedRecord scoped(Opportunity o) {
        return new ScopedRecord(o.buCode(), o.productLine(), o.region(), o.oppType(), null);
    }

    private static String required(Map<String, Object> body, String field, String message) {
        String v = text(body.get(field));
        if (v == null) {
            throw new ApiException(ErrorCode.VAL_REQ, message, field);
        }
        return v;
    }

    static String text(Object o) {
        if (o == null) {
            return null;
        }
        String s = String.valueOf(o).strip();
        return s.isEmpty() ? null : s;
    }

    static Map<String, Object> person(Person p) {
        return p == null ? null : map("login", p.login(), "name", p.name());
    }

    static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            if (kv[i + 1] != null) {
                m.put((String) kv[i], kv[i + 1]);
            }
        }
        return m;
    }
}
