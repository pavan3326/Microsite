package com.intellect.dealstudio.pursuit;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.core.io.ClassPathResource;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Clock;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

/**
 * Pursuit quick-room and opportunity lifecycle. Document persistence deliberately stays behind WorkflowStore;
 * all returned records are projected for the current caller and mutations append immutable change events.
 */
@Service
public class PursuitService {
    private static final String DOC = "pursuit";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final List<String> STAGES = List.of("P0", "P1", "P2", "P3", "P4", "P5");
    private static final Set<String> LOST = Set.of("Deferred", "Customer No-Go", "Deal Lost", "Intellect No-Go", "Qualified Out");
    private static final Set<String> EDITABLE = Set.of("productPillar", "demoType", "demoDate", "painPoints", "ddrSubmitted",
            "dealType", "estRevenue", "estCloseDate", "competitor", "fitmentPct", "dwpFactors", "sowStatus", "legalStatus");
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    private static final Pattern HEX = Pattern.compile("^#[0-9a-fA-F]{6}$");
    private static final List<Map<String, String>> PALETTE = List.of(
            Map.of("primary", "#1D4A33", "accent", "#BF9659"), Map.of("primary", "#1B365D", "accent", "#B87333"),
            Map.of("primary", "#243B4A", "accent", "#2E7D6F"), Map.of("primary", "#5A1E2D", "accent", "#C49A6C"),
            Map.of("primary", "#183A37", "accent", "#D48C2E"));
    private static final Map<String, String> ROLE_TITLES = Map.of("PBE", "Business evaluator", "PIT", "IT and security lead",
            "PSP", "Executive sponsor", "PPR", "Procurement lead");

    private final WorkflowStore store;
    private final WorkflowGate gate;
    private final ObjectMapper json;
    private final Clock clock;

    public PursuitService(WorkflowStore store, WorkflowGate gate, ObjectMapper json, Clock clock) {
        this.store = store;
        this.gate = gate;
        this.json = json;
        this.clock = clock;
    }

    static ResponseEntity<Map<String, Object>> etag(Map<String, Object> body) {
        return ResponseEntity.ok().eTag(String.valueOf(body.get("version"))).body(body);
    }

    public Map<String, Object> extract(Caller c, Map<String, Object> b) {
        gate.require(c, "DS-STU-01");
        String name = required(b, "accountName", "Enter the prospect or customer name.");
        String website = required(b, "websiteUrl", "Enter the website URL.");
        validateUrl(website);
        return brand(name, website);
    }

    public List<Map<String, Object>> rooms(Caller c) {
        Set<String> roles = requireAny(c, "DS-STU-01", "DS-STU-02", "DS-STU-03", "DS-SEL-01");
        return records(db().get("rooms")).stream().filter(r -> visible(c, r)).map(r -> roomView(c, roles, r)).toList();
    }

    @Transactional
    public Map<String, Object> createRoom(Caller c, String key, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-STU-01");
        gate.role(c, "SEL");
        return store.idempotent(c, checkedKey(key), "pursuit.create-room", b, () -> {
            String account = required(b, "accountName", "Enter the account name.");
            String website = required(b, "websiteUrl", "Enter the website URL.");
            validateUrl(website);
            String template = text(b.get("templateId"));
            Map<String, String> tpl = template(template);
            String engagement = text(b.get("engagementType"));
            if (!Set.of("new-logo", "upsell", "renewal").contains(engagement)) invalid("Choose a valid engagement type.", "engagementType");
            int days = integer(b.get("expiryDays"), "expiryDays", 7, 180);
            String primary = color(b.get("primaryColor"), "primaryColor");
            String accent = color(b.get("accentColor"), "accentColor");
            Map<String, Object> d = db();
            int seq = number(d.get("seq"), 100) + 1;
            Map<String, Object> brand = brand(account, website);
            String id = "RM-NEW-" + seq;
            String now = clock.instant().toString();
            Map<String, Object> room = map("id", id, "version", 1, "accountName", account, "websiteUrl", website,
                    "productLine", textOr(b.get("productLine"), tpl.get("productLine")), "engagementType", engagement,
                    "templateId", template, "templateName", tpl.get("name"), "status", "draft",
                    "primaryColor", primary == null ? brand.get("primaryColor") : primary,
                    "accentColor", accent == null ? brand.get("accentColor") : accent, "monogram", brand.get("monogram"),
                    "expiryDays", days, "rfpFileName", blankNull(b.get("rfpFileName")),
                    "notes", textOr(b.get("notes"), "Tailored " + tpl.get("name") + " microsite prepared from " + brand.get("domain") + "."),
                    "ownerName", c.displayName(), "updatedAt", now,
                    "guards", List.of(
                            map("id", "G-BRAND", "label", "Brand colours & AA contrast", "detail", brand.get("primaryColor") + " and " + brand.get("accentColor") + " extracted from " + brand.get("domain") + ".", "status", "pass"),
                            map("id", "G-COPY", "label", "Client-facing wording check", "detail", "Verify welcome note and template copy before publishing.", "status", "attention"),
                            map("id", "G-NDA", "label", "Confidentiality gate configured", "detail", "Security pack locked behind mutual NDA.", "status", "pass"),
                            map("id", "G-EXPIRY", "label", "Link expiry set", "detail", "Private access expires automatically after " + days + " days.", "status", "pass")),
                    "versions", List.of(map("versionNumber", 1, "status", "draft", "summary", "Generated from " + tpl.get("name") + " template.",
                            "createdBy", c.displayName(), "createdAt", now)), "guests", new ArrayList<>());
            List<Map<String, Object>> all = records(d.get("rooms"));
            all.add(0, room);
            d.put("seq", seq);
            d.put("rooms", all);
            save(c, d, "room.created", "MICROSITE", id, map("templateId", template));
            return roomView(c, roles, room);
        });
    }

    @Transactional
    public Map<String, Object> resolveGuard(Caller c, String id, String guardId, String match) {
        Set<String> roles = gate.require(c, "DS-STU-02"); gate.role(c, "SEL");
        Map<String, Object> d = db(), r = room(d, id); gate.resource(c, r); gate.version(match, r);
        if ("published".equals(r.get("status"))) conflict("A published room cannot have draft guard checks changed.");
        Map<String, Object> guard = records(r.get("guards")).stream().filter(g -> guardId.equals(g.get("id"))).findFirst().orElseThrow(() -> notFound("Guard check not found."));
        guard.put("status", "pass"); guard.put("detail", guard.get("detail") + " Verified by " + c.displayName() + ".");
        bump(r); save(c, d, "room.guard.resolved", "MICROSITE", id, map("guardId", guardId));
        return roomView(c, roles, r);
    }

    @Transactional
    public Map<String, Object> submitRoom(Caller c, String id, String match) {
        Set<String> roles = gate.require(c, "DS-STU-02"); gate.role(c, "SEL");
        Map<String, Object> d = db(), r = room(d, id); gate.resource(c, r); gate.version(match, r);
        if (!Set.of("draft", "returned").contains(r.get("status"))) conflict("Only a draft or returned microsite can be submitted for approval.");
        if (records(r.get("guards")).stream().anyMatch(g -> !"pass".equals(g.get("status")))) throw new ApiException(ErrorCode.GUARD_OPEN, "Resolve every guard item before submitting for approval.");
        r.put("status", "in_review"); r.remove("reviewNote"); bump(r);
        save(c, d, "room.submitted", "MICROSITE", id, Map.of());
        return roomView(c, roles, r);
    }

    @Transactional
    public Map<String, Object> approveRoom(Caller c, String id, String match) {
        Set<String> roles = gate.require(c, "DS-STU-02");
        if (!roles.contains("FAP")) throw new ApiException(ErrorCode.ROOM_READ_ONLY, "Only a Final Approver can publish a microsite.");
        Map<String, Object> d = db(), r = room(d, id); gate.resource(c, r); gate.version(match, r);
        if (!"in_review".equals(r.get("status"))) conflict("Submit this microsite for approval before publishing.");
        if (records(r.get("guards")).stream().anyMatch(g -> !"pass".equals(g.get("status")))) throw new ApiException(ErrorCode.GUARD_OPEN, "All guard checks must pass before publishing.");
        String slug = text(r.get("accountName")).toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
        r.put("status", "published"); r.put("approvedBy", c.displayName()); r.put("approvedAt", clock.instant().toString());
        r.put("expiresAt", clock.instant().plus(number(r.get("expiryDays"), 30), ChronoUnit.DAYS).toString());
        r.putIfAbsent("shareUrl", "https://demo.deal-studio.example/rooms/" + slug); r.remove("reviewNote");
        records(r.get("versions")).forEach(v -> { if (number(v.get("versionNumber"), 0) == 1) { v.put("status", "live"); v.put("approvedBy", c.displayName()); v.put("approvedAt", clock.instant().toString()); } else v.put("status", "superseded"); });
        bump(r); save(c, d, "room.published", "MICROSITE", id, Map.of());
        return roomView(c, roles, r);
    }

    @Transactional
    public Map<String, Object> returnRoom(Caller c, String id, String match, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-STU-02"); gate.role(c, "FAP");
        Map<String, Object> d = db(), r = room(d, id); gate.resource(c, r); gate.version(match, r);
        String note = text(b.get("note")).trim();
        if (!"in_review".equals(r.get("status"))) conflict("Only a microsite awaiting approval can be returned.");
        if (note.length() < 4) invalid("Add a short note explaining what needs to change.", "note");
        r.put("status", "returned"); r.put("reviewNote", note); bump(r);
        save(c, d, "room.returned", "MICROSITE", id, map("note", note));
        return roomView(c, roles, r);
    }

    @Transactional
    public Map<String, Object> createVersion(Caller c, String id, String match, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-STU-03"); gate.role(c, "SEL");
        Map<String, Object> d = db(), r = room(d, id); gate.resource(c, r); gate.version(match, r);
        String summary = text(b.get("summary")).trim();
        if (!"published".equals(r.get("status"))) conflict("Publish the initial microsite before creating an update.");
        if (records(r.get("versions")).stream().anyMatch(v -> "draft".equals(v.get("status")))) conflict("Finish the current update before creating another.");
        if (summary.length() < 4) invalid("Describe what changed in this version.", "summary");
        int next = records(r.get("versions")).stream().mapToInt(v -> number(v.get("versionNumber"), 0)).max().orElse(0) + 1;
        List<Map<String, Object>> versions = records(r.get("versions"));
        versions.add(0, map("versionNumber", next, "status", "draft", "summary", summary, "createdBy", c.displayName(), "createdAt", clock.instant().toString()));
        r.put("versions", versions); bump(r); save(c, d, "room.version.created", "MICROSITE", id, map("versionNumber", next));
        return roomView(c, roles, r);
    }

    @Transactional
    public Map<String, Object> approveVersion(Caller c, String id, int target, String match) {
        Set<String> roles = gate.require(c, "DS-STU-03"); gate.role(c, "FAP");
        Map<String, Object> d = db(), r = room(d, id); gate.resource(c, r); gate.version(match, r);
        List<Map<String, Object>> versions = records(r.get("versions"));
        Map<String, Object> selected = versions.stream().filter(v -> number(v.get("versionNumber"), 0) == target).findFirst().orElseThrow(() -> notFound("Version not found."));
        if (!"published".equals(r.get("status")) || !"draft".equals(selected.get("status"))) conflict("Only a pending update to a published microsite can be promoted.");
        if (records(r.get("guards")).stream().anyMatch(g -> !"pass".equals(g.get("status")))) conflict("Resolve the guard checks before promoting this update.");
        for (Map<String, Object> v : versions) {
            if (number(v.get("versionNumber"), 0) == target) { v.put("status", "live"); v.put("approvedBy", c.displayName()); v.put("approvedAt", clock.instant().toString()); }
            else if ("live".equals(v.get("status"))) v.put("status", "superseded");
        }
        r.put("versions", versions); bump(r); save(c, d, "room.version.approved", "MICROSITE", id, map("versionNumber", target));
        return roomView(c, roles, r);
    }

    @Transactional
    public Map<String, Object> inviteGuest(Caller c, String id, String key, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-SEL-01"); gate.role(c, "SEL");
        return store.idempotent(c, checkedKey(key), "pursuit.invite-guest:" + id, b, () -> {
            Map<String, Object> d = db(), r = room(d, id); gate.resource(c, r);
            String name = required(b, "name", "Enter the guest name.");
            String email = required(b, "email", "Enter a valid email address.");
            if (!EMAIL.matcher(email).matches()) invalid("Enter a valid email address.", "email");
            String role = text(b.get("role"));
            if (!ROLE_TITLES.containsKey(role)) invalid("Choose a client buying-team role.", "role");
            int days = Math.max(7, Math.min(90, number(b.get("expiryDays"), 30)));
            int seq = number(d.get("seq"), 100) + 1;
            String gid = "G-" + seq;
            String base = textOr(r.get("shareUrl"), "https://demo.deal-studio.example/rooms/" + id.toLowerCase());
            List<Map<String, Object>> guests = records(r.get("guests"));
            guests.add(0, map("id", gid, "name", name, "email", email, "role", role, "roleTitle", ROLE_TITLES.get(role), "status", "active",
                    "inviteUrl", base + "?invite=" + inviteSecret(), "expiresAt", clock.instant().plus(days, ChronoUnit.DAYS).toString()));
            r.put("guests", guests); bump(r); d.put("seq", seq);
            save(c, d, "room.guest.invited", "MICROSITE", id, map("guestId", gid, "role", role));
            return roomView(c, roles, r);
        });
    }

    private static String inviteSecret() {
        byte[] bytes = new byte[24];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    @Transactional
    public Map<String, Object> guestAction(Caller c, String id, String guestId, String action, String match) {
        Set<String> roles = gate.require(c, "DS-SEL-01"); gate.role(c, "SEL");
        Map<String, Object> d = db(), r = room(d, id); gate.resource(c, r); gate.version(match, r);
        Map<String, Object> g = records(r.get("guests")).stream().filter(x -> guestId.equals(x.get("id"))).findFirst().orElseThrow(() -> notFound("Guest not found."));
        if (!Set.of("expire", "extend", "reissue").contains(action)) invalid("Choose extend, reissue or revoke.", "action");
        if ("expire".equals(action)) { g.put("status", "expired"); g.put("expiresAt", clock.instant().toString()); }
        else {
            g.put("status", "active"); g.put("expiresAt", clock.instant().plus(30, ChronoUnit.DAYS).toString());
            if ("reissue".equals(action)) {
                int seq = number(d.get("seq"), 100) + 1; d.put("seq", seq);
                String url = text(g.get("inviteUrl")).split("\\?", 2)[0] + "?invite=" + inviteSecret();
                g.put("inviteUrl", url);
            }
        }
        bump(r); save(c, d, "room.guest." + ("expire".equals(action) ? "revoked" : action), "MICROSITE", id, map("guestId", guestId));
        return roomView(c, roles, r);
    }

    public List<Map<String, Object>> opportunities(Caller c) {
        Set<String> roles = requireAny(c, "DS-SEL-04", "DS-SEL-05", "DS-SEL-06");
        return records(db().get("opportunities")).stream().filter(o -> visible(c, o)).map(o -> oppView(c, roles, o)).toList();
    }

    private boolean visible(Caller caller, Map<String, Object> record) {
        try {
            gate.resource(caller, record);
            return true;
        } catch (ApiException e) {
            if (Set.of(ErrorCode.NO_PERMISSION, ErrorCode.OUT_OF_SCOPE, ErrorCode.NOT_ON_DEAL_TEAM, ErrorCode.NOT_FOUND)
                    .contains(e.code())) return false;
            throw e;
        }
    }

    @Transactional
    public Map<String, Object> createOpportunity(Caller c, String key, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-SEL-04"); gate.role(c, "SEL");
        return store.idempotent(c, checkedKey(key), "pursuit.create-opportunity", b, () -> {
            String account = required(b, "accountName", "Enter the account name.");
            String contact = required(b, "contactName", "Enter the primary contact name.");
            String topic = required(b, "topic", "Enter the opportunity topic.");
            String stage = textOr(b.get("initialStage"), "P0");
            if (!Set.of("P0", "P3").contains(stage)) invalid("Start at P0 or P3.", "initialStage");
            Map<String, Object> d = db(); int seq = number(d.get("seq"), 100) + 1;
            String ref = "OPP-2027-0" + seq;
            Map<String, Object> opp = map("ref", ref, "version", 1, "accountName", account, "contactName", contact, "topic", topic,
                    "leadSource", textOr(b.get("leadSource"), "Direct Outreach"), "businessUnit", textOr(b.get("businessUnit"), "iGCB / Wealth"),
                    "leadCategory", textOr(b.get("leadCategory"), "Prospect"), "lob", textOr(b.get("lob"), "Private Banking"),
                    "stage", stage, "outcome", "open", "ownerName", c.displayName(), "updatedAt", clock.instant().toString(),
                    "currency", "GBP", "bidDecision", map("verdict", "pending", "winThemes", "", "competitiveEdge", "", "commercialNotes", "", "agreed", false));
            for (String f : List.of("dealType", "estRevenue", "estCloseDate")) if (b.containsKey(f)) opp.put(f, b.get(f));
            List<Map<String, Object>> list = records(d.get("opportunities")); list.add(0, opp);
            d.put("seq", seq); d.put("opportunities", list);
            save(c, d, "opportunity.created", "OPPORTUNITY", ref, Map.of());
            return oppView(c, roles, opp);
        });
    }

    @Transactional
    public Map<String, Object> updateOpportunity(Caller c, String ref, String match, Map<String, Object> patch) {
        Set<String> roles = gate.require(c, "DS-SEL-04"); gate.role(c, "SEL");
        Map<String, Object> d = db(), o = opportunity(d, ref); gate.resource(c, resourceRecord(o)); gate.version(match, o);
        if (!"open".equals(o.get("outcome"))) throw new ApiException(ErrorCode.OPP_CLOSED, "Closed opportunities cannot be edited.");
        for (String field : patch.keySet()) {
            if (!EDITABLE.contains(field)) throw new ApiException(ErrorCode.FIELD_READ_ONLY, "Use the dedicated action to change this field.", field);
        }
        if (patch.containsKey("fitmentPct")) range(patch.get("fitmentPct"), "fitmentPct", 0, 100);
        if (patch.containsKey("estRevenue")) range(patch.get("estRevenue"), "estRevenue", 0, Double.MAX_VALUE);
        if (patch.containsKey("dwpFactors")) {
            Map<String, Object> factors = object(patch.get("dwpFactors"));
            if (!Set.of("sponsorAccess", "solutionFit", "commercialAlignment", "competitiveEdge").equals(factors.keySet())
                    || factors.values().stream().anyMatch(v -> !Set.of(10, 20, 30, 40).contains(number(v, -1)))) invalid("Choose 10, 20, 30 or 40 for every probability factor.", "dwpFactors");
            o.put("dwpFactors", factors);
            int total = factors.values().stream().mapToInt(v -> number(v, 0)).sum();
            o.put("dwpScore", Math.round((total / 160.0) * 100));
        }
        patch.forEach(o::put); bump(o);
        save(c, d, "opportunity.updated", "OPPORTUNITY", ref, map("fields", List.copyOf(patch.keySet())));
        return oppView(c, roles, o);
    }

    @Transactional
    public Map<String, Object> advance(Caller c, String ref, String match) {
        Set<String> roles = gate.require(c, "DS-SEL-04"); gate.role(c, "SEL");
        Map<String, Object> d = db(), o = opportunity(d, ref); gate.resource(c, resourceRecord(o)); gate.version(match, o); requireOpen(o);
        int idx = STAGES.indexOf(o.get("stage"));
        if (idx >= STAGES.size() - 1) conflict("Opportunity is already at P5 closure.");
        List<String> missing = missing(o);
        if (!missing.isEmpty()) throw new ApiException(ErrorCode.VAL_REQ, "Complete mandatory " + o.get("stage") + " fields before advancing: " + String.join(", ", missing) + ".", missing.get(0));
        o.put("stage", STAGES.get(idx + 1)); bump(o);
        save(c, d, "opportunity.stage.advanced", "OPPORTUNITY", ref, map("stage", o.get("stage")));
        return oppView(c, roles, o);
    }

    @Transactional
    public Map<String, Object> bidDecision(Caller c, String ref, String match, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-SEL-05");
        Map<String, Object> d = db(), o = opportunity(d, ref); gate.resource(c, resourceRecord(o)); gate.version(match, o); requireOpen(o);
        String mode = text(b.get("mode"));
        if (!Set.of("recommend", "agree").contains(mode)) invalid("Choose whether to recommend or confirm the decision.", "mode");
        Map<String, Object> bid = object(o.get("bidDecision"));
        if ("agree".equals(mode)) {
            gate.role(c, "BUH");
            if ("pending".equals(bid.get("verdict")) || !bid.containsKey("recommendedBy")) conflict("Record the strategy call recommendation before confirming it.");
            if (b.containsKey("verdict") && !bid.get("verdict").equals(b.get("verdict"))) conflict("Review and confirm the recorded recommendation.");
            bid.put("agreed", true); bid.put("agreedBy", c.displayName()); bid.put("agreedAt", clock.instant().toString());
        } else {
            gate.role(c, "SEL");
            String verdict = text(b.get("verdict"));
            if (!Set.of("bid", "no_bid").contains(verdict)) invalid("Choose Bid or No-Bid.", "verdict");
            String themes = required(b, "winThemes", "Capture the strategy call win themes.");
            bid.put("verdict", verdict); bid.put("callDate", textOr(b.get("callDate"), LocalDate.ofInstant(clock.instant(), clock.getZone()).toString()));
            if (b.containsKey("rfpDueDate")) bid.put("rfpDueDate", b.get("rfpDueDate"));
            bid.put("winThemes", themes); bid.put("competitiveEdge", text(b.get("competitiveEdge")).trim());
            bid.put("commercialNotes", text(b.get("commercialNotes")).trim());
            bid.put("recommendedBy", c.displayName()); bid.put("recommendedAt", clock.instant().toString());
            bid.remove("agreedBy"); bid.remove("agreedAt"); bid.put("agreed", false);
        }
        o.put("bidDecision", bid); bump(o);
        save(c, d, "opportunity.bid-decision." + mode, "OPPORTUNITY", ref, map("verdict", bid.get("verdict")));
        return oppView(c, roles, o);
    }

    @Transactional
    public Map<String, Object> close(Caller c, String ref, String match, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-SEL-06"); gate.role(c, "SEL");
        Map<String, Object> d = db(), o = opportunity(d, ref); gate.resource(c, resourceRecord(o)); gate.version(match, o); requireOpen(o);
        String outcome = text(b.get("outcome"));
        if (!Set.of("won", "lost").contains(outcome)) invalid("Choose Won or Lost.", "outcome");
        String date = required(b, "actualCloseDate", "Enter the actual close date.");
        double revenue = decimal(b.get("actualRevenue"), "actualRevenue");
        if (revenue < 0 || ("won".equals(outcome) && revenue <= 0)) invalid("Enter actual revenue; won opportunities require a positive amount.", "actualRevenue");
        if ("lost".equals(outcome) && !LOST.contains(text(b.get("lostReason")))) invalid("Select a closure reason when closing as Lost.", "lostReason");
        String summary = required(b, "summary", "Enter a short win/loss analysis summary.");
        if (summary.length() < 6) invalid("Enter a short win/loss analysis summary.", "summary");
        o.put("stage", "P5"); o.put("outcome", outcome); o.put("closure", map("outcome", outcome, "actualCloseDate", date,
                "actualRevenue", revenue, "lostReason", "lost".equals(outcome) ? b.get("lostReason") : null,
                "competitor", textOr(b.get("competitor"), text(o.get("competitor"))), "summary", summary,
                "closedBy", c.displayName(), "closedAt", clock.instant().toString())); bump(o);
        save(c, d, "opportunity.closed", "OPPORTUNITY", ref, map("outcome", outcome, "actualRevenue", revenue));
        return oppView(c, roles, o);
    }

    // --------------------------------------------------------------------- views, scoping and document mechanics
    private Map<String, Object> roomView(Caller c, Set<String> roles, Map<String, Object> room) {
        gate.resource(c, room);
        Map<String, Object> out = new LinkedHashMap<>(room);
        boolean edit = roles.contains("SEL");
        boolean canEditFields = edit && Set.of("draft", "returned").contains(room.get("status"));
        boolean fapReview = roles.contains("FAP") && "in_review".equals(room.get("status"));
        Map<String, String> fields = new LinkedHashMap<>();
        for (String f : List.of("accountName", "websiteUrl", "productLine", "engagementType", "templateId", "expiryDays", "rfpFileName", "notes",
                "primaryColor", "accentColor", "monogram", "status", "expiresAt", "shareUrl", "ownerName", "updatedAt", "reviewNote", "approvedBy",
                "approvedAt", "guards", "versions", "guests")) {
            boolean editable = (canEditFields && Set.of("accountName", "websiteUrl", "productLine", "engagementType",
                    "templateId", "expiryDays", "rfpFileName", "notes", "primaryColor", "accentColor").contains(f))
                    || (fapReview && "reviewNote".equals(f));
            fields.put(f, editable ? "edit" : "read");
        }
        out.put("access", map("edit", edit, "approve", roles.contains("FAP"), "manageGuests", edit, "fields", fields));
        return out;
    }

    private static final List<String> OPP_FIELDS = List.of(
            "accountName", "contactName", "topic", "leadSource", "businessUnit", "leadCategory", "lob", "stage", "outcome",
            "ownerName", "updatedAt", "productPillar", "demoType", "demoDate", "painPoints", "ddrSubmitted", "dealType",
            "estCloseDate", "estRevenue", "currency", "competitor", "fitmentPct", "dwpFactors", "dwpScore", "sowStatus",
            "legalStatus", "bidDecision", "closure", "roomId");

    private Map<String, Object> oppView(Caller c, Set<String> roles, Map<String, Object> opp) {
        gate.resource(c, resourceRecord(opp));
        boolean bidOnly = roles.contains("BID") && !roles.contains("SEL") && !roles.contains("BUH");
        Map<String, Object> out = new LinkedHashMap<>();
        List<String> allowedFields = bidOnly ? List.of("accountName", "topic", "stage", "outcome", "ownerName", "updatedAt", "bidDecision") : OPP_FIELDS;
        Set<String> allowed = new java.util.LinkedHashSet<>(allowedFields);
        allowed.addAll(List.of("ref", "version", "access"));
        opp.forEach((k, v) -> { if (allowed.contains(k)) out.put(k, v); });
        Map<String, Object> bid = object(opp.get("bidDecision"));
        if (bidOnly) out.put("bidDecision", map("verdict", bid.get("verdict"), "rfpDueDate", bid.get("rfpDueDate"), "agreed", bid.get("agreed")));
        boolean open = "open".equals(opp.get("outcome"));
        Map<String, String> fields = new LinkedHashMap<>();
        for (String f : allowedFields) fields.put(f, open && roles.contains("SEL") && EDITABLE.contains(f) ? "edit" : "read");
        out.put("access", map("edit", open && roles.contains("SEL"), "reviewBid", open && (roles.contains("SEL") || roles.contains("BUH")),
                "close", open && roles.contains("SEL"), "fields", fields));
        return out;
    }

    private Map<String, Object> db() {
        return store.read(DOC, this::initial);
    }

    private Map<String, Object> initial() {
        try (InputStream in = new ClassPathResource("workflow-pursuit.json").getInputStream()) {
            return json.readValue(in, new TypeReference<Map<String, Object>>() {});
        } catch (IOException e) {
            throw new IllegalStateException("Cannot load pursuit seed document.", e);
        }
    }

    private void save(Caller c, Map<String, Object> d, String action, String type, String id, Map<String, ?> detail) {
        store.save(DOC, d);
        store.changed(c, action, type, id, detail);
    }

    private static Map<String, Object> room(Map<String, Object> d, String id) {
        return records(d.get("rooms")).stream().filter(r -> id.equals(r.get("id"))).findFirst().orElseThrow(() -> notFound("Microsite not found."));
    }

    private static Map<String, Object> opportunity(Map<String, Object> d, String ref) {
        return records(d.get("opportunities")).stream().filter(r -> ref.equals(r.get("ref"))).findFirst().orElseThrow(() -> notFound("Opportunity not found."));
    }

    private Set<String> requireAny(Caller c, String... screens) {
        ApiException refusal = null;
        for (String screen : screens) {
            try { return gate.require(c, screen); }
            catch (ApiException e) {
                if (e.code() != ErrorCode.SCREEN_NOT_ALLOWED) throw e;
                refusal = e;
            }
        }
        throw refusal == null ? new ApiException(ErrorCode.SCREEN_NOT_ALLOWED, "Your role cannot access this pursuit workspace.") : refusal;
    }

    private static Map<String, Object> resourceRecord(Map<String, Object> record) {
        Map<String, Object> scoped = new LinkedHashMap<>(record);
        if (scoped.containsKey("ref")) scoped.remove("roomId");
        return scoped;
    }


    private static Map<String, Object> brand(String account, String website) {
        String clean = account.trim().isEmpty() ? "Private Bank" : account.trim();
        String domain;
        try { domain = URI.create(website.trim()).getHost(); } catch (Exception e) { domain = null; }
        if (domain == null || domain.isBlank()) domain = clean.toLowerCase().replaceAll("[^a-z0-9]+", "") + ".example";
        domain = domain.toLowerCase();
        int hash = 0; for (char ch : domain.toCharArray()) hash = 31 * hash + ch;
        Map<String, String> swatch = PALETTE.get((int) (Integer.toUnsignedLong(hash) % PALETTE.size()));
        String[] words = clean.split("\\s+");
        String monogram = words.length >= 2 ? ("" + words[0].charAt(0) + words[1].charAt(0)).toUpperCase() : clean.substring(0, Math.min(2, clean.length())).toUpperCase();
        String region = domain.endsWith(".ch") ? "Switzerland Zurich" : domain.endsWith(".eu") || domain.endsWith(".de") ? "EU Frankfurt" : "UK London";
        return map("accountName", clean, "domain", domain, "primaryColor", swatch.get("primary"), "accentColor", swatch.get("accent"),
                "monogram", monogram, "tagline", clean + " client evaluation portal", "regionHint", region);
    }

    private static void validateUrl(String value) {
        try { URI uri = URI.create(value); if (!Set.of("http", "https").contains(uri.getScheme()) || uri.getHost() == null) throw new IllegalArgumentException(); }
        catch (Exception e) { invalid("Enter a valid http or https website address.", "websiteUrl"); }
    }

    private static Map<String, String> template(String id) {
        return switch (id) {
            case "tpl-uk-private-wealth" -> Map.of("name", "UK Private Banking & Wealth", "productLine", "Intellect Wealth");
            case "tpl-digital-core-bank" -> Map.of("name", "Digital Core & Retail Banking", "productLine", "Intellect Digital Core");
            case "tpl-corporate-treasury" -> Map.of("name", "Corporate Treasury & Liquidity", "productLine", "Intellect GTB");
            case "tpl-customer-expansion" -> Map.of("name", "Existing Customer Expansion Room", "productLine", "Intellect Wealth");
            default -> throw new ApiException(ErrorCode.VAL_RANGE, "Choose a room template from the available list.", "templateId");
        };
    }

    private static List<String> missing(Map<String, Object> o) {
        return switch (text(o.get("stage"))) {
            case "P0" -> missingText(o, "accountName", "contactName", "topic", "leadSource");
            case "P1" -> missingText(o, "productPillar", "demoDate", "painPoints", "ddrSubmitted");
            case "P2" -> { List<String> x = missingText(o, "dealType", "estCloseDate", "competitor"); if (!(decimalOrZero(o.get("estRevenue")) > 0)) x.add("estRevenue"); yield x; }
            case "P3" -> { List<String> x = new ArrayList<>(); if (!(decimalOrZero(o.get("fitmentPct")) > 0)) x.add("fitmentPct"); if (!(decimalOrZero(o.get("dwpScore")) > 0)) x.add("dwpScore"); if (!"bid".equals(object(o.get("bidDecision")).get("verdict"))) x.add("bidDecision"); yield x; }
            case "P4" -> missingText(o, "sowStatus", "legalStatus");
            default -> new ArrayList<>();
        };
    }

    private static List<String> missingText(Map<String, Object> m, String... fields) {
        List<String> out = new ArrayList<>();
        for (String f : fields) {
            Object v = m.get(f);
            if (v == null || (v instanceof String s && s.isBlank()) || (Boolean.FALSE.equals(v) && "ddrSubmitted".equals(f))) out.add(f);
        }
        return out;
    }

    private static void requireOpen(Map<String, Object> o) { if (!"open".equals(o.get("outcome"))) throw new ApiException(ErrorCode.OPP_CLOSED, "Closed opportunities cannot be changed."); }
    private static String checkedKey(String key) {
        if (key == null || key.isBlank()) throw new ApiException(ErrorCode.VAL_REQ, "Retry-safe creation requires an Idempotency-Key.", "Idempotency-Key");
        if (key.length() < 8 || key.length() > 64) throw new ApiException(ErrorCode.VAL_RANGE, "Use an idempotency key between 8 and 64 characters.", "Idempotency-Key");
        return key;
    }
    private static String required(Map<String, Object> m, String field, String detail) {
        String value = text(m.get(field)).trim(); if (value.isEmpty()) throw new ApiException(ErrorCode.VAL_REQ, detail, field); return value;
    }
    private static String color(Object raw, String field) {
        if (raw == null) return null; String value = text(raw);
        if (!HEX.matcher(value).matches()) throw new ApiException(ErrorCode.VAL_FMT, "Use a six-digit hexadecimal colour.", field); return value;
    }
    private static int integer(Object v, String field, int min, int max) {
        int n = number(v, Integer.MIN_VALUE); if (n < min || n > max || !(v instanceof Number)) throw new ApiException(ErrorCode.VAL_RANGE, "Choose a value between " + min + " and " + max + ".", field); return n;
    }
    private static void range(Object raw, String field, double min, double max) {
        double n = decimal(raw, field); if (n < min || n > max) throw new ApiException(ErrorCode.VAL_RANGE, "Enter a value between " + min + " and " + max + ".", field);
    }
    private static double decimal(Object raw, String field) {
        if (!(raw instanceof Number n) || !Double.isFinite(n.doubleValue())) throw new ApiException(ErrorCode.VAL_RANGE, "Enter a valid number.", field); return n.doubleValue();
    }
    private static double decimalOrZero(Object n) { return n instanceof Number v ? v.doubleValue() : 0; }
    private static int number(Object n, int fallback) { return n instanceof Number v ? v.intValue() : fallback; }
    private static String text(Object v) { return v == null ? "" : String.valueOf(v); }
    private static String textOr(Object v, String fallback) { return v == null || text(v).isBlank() ? fallback : text(v).trim(); }
    private static Object blankNull(Object v) { return v == null || text(v).isBlank() ? null : text(v).trim(); }
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> records(Object raw) {
        return raw instanceof List<?> xs ? new ArrayList<>((List<Map<String, Object>>) xs) : new ArrayList<>();
    }
    @SuppressWarnings("unchecked")
    private static Map<String, Object> object(Object raw) { return raw instanceof Map<?, ?> m ? (Map<String, Object>) m : new LinkedHashMap<>(); }
    private static Map<String, Object> map(Object... pairs) {
        Map<String, Object> out = new LinkedHashMap<>(); for (int i = 0; i < pairs.length; i += 2) out.put((String) pairs[i], pairs[i + 1]); return out;
    }
    private void bump(Map<String, Object> m) { m.put("version", number(m.get("version"), 0) + 1); m.put("updatedAt", clock.instant().toString()); }
    private static void invalid(String detail, String field) { throw new ApiException(ErrorCode.VAL_RANGE, detail, field); }
    private static void conflict(String detail) { throw new ApiException(ErrorCode.LINE_STATE, detail); }
    private static ApiException notFound(String detail) { return new ApiException(ErrorCode.NOT_FOUND, detail); }
}
