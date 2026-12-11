package com.intellect.dealstudio.commercial;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.pursuit.PursuitDao;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

/**
 * Commercial proposal, discount approval and redline workflow.
 *
 * <p>9 Dec 2026: we no longer open the "pursuit" document before a room check. The pursuit rooms and their access rows
 * (DS_WF_RESOURCE) now come from the pursuit tables and their demo migration, so there is nothing to make sure of.
 */
@Service
public class CommercialService {
    private static final Map<String, Object> GUIDANCE = Map.of("standardLimitPct", 5, "businessUnitLimitPct", 12,
            "executiveLimitPct", 18, "marginFloorPct", 28, "currency", "GBP");
    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() { };

    private final WorkflowStore store;
    private final WorkflowGate gate;
    private final ObjectMapper json;
    private final Clock clock;
    private final PursuitDao pursuit;

    @Autowired
    public CommercialService(WorkflowStore store, WorkflowGate gate, ObjectMapper json, Clock clock, PursuitDao pursuit) {
        this.store = store;
        this.gate = gate;
        this.json = json;
        this.clock = clock;
        this.pursuit = pursuit;
    }

    public CommercialService(WorkflowStore store, WorkflowGate gate, ObjectMapper json, Clock clock) {
        this(store, gate, json, clock, null);
    }

    /** Live rooms reconciled against opportunity records for the Commercial Proposal Builder (DS-DSK-02). */
    public Map<String, Object> listRooms(Caller caller) {
        requireAny(caller, "DS-DSK-02", "DS-DSK-03", "DS-DSK-04");
        if (pursuit == null) return Map.of("items", List.of());
        Map<String, Map<String, Object>> oppByRoom = new LinkedHashMap<>();
        for (Map<String, Object> opp : pursuit.opportunities()) {
            String rid = text(opp.get("roomId"));
            if (!rid.isEmpty()) oppByRoom.putIfAbsent(rid, opp);
        }
        List<Map<String, Object>> out = pursuit.rooms().stream()
                .filter(r -> visible(caller, r))
                .map(r -> {
                    String roomId = text(r.get("id"));
                    Map<String, Object> opp = oppByRoom.get(roomId);
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("roomId", roomId);
                    item.put("accountName", r.get("accountName"));
                    item.put("status", r.get("status"));
                    item.put("guestRoomRef", r.get("guestRoomRef"));
                    if (opp != null) {
                        item.put("opportunityRef", opp.get("ref"));
                        item.put("stage", opp.get("stage"));
                        item.put("estRevenue", opp.get("estRevenue"));
                        item.put("currency", opp.get("currency"));
                    }
                    return item;
                }).toList();
        return Map.of("items", out);
    }

    public void authorizeRoomScope(Caller caller, String roomId) {
        requireAny(caller, "DS-DSK-02", "DS-SEL-07", "DS-SEL-03");
        gate.resource(caller, Map.of("roomId", roomId));
    }

    public void authorizeAssisted(Caller caller, String roomId) {
        gate.require(caller, "DS-SEL-03");
        gate.role(caller, "SEL");
        gate.resource(caller, Map.of("roomId", roomId));
    }

    public Map<String, Object> list(Caller caller) {
        Set<String> roles = requireAny(caller, "DS-DSK-02", "DS-DSK-03", "DS-DSK-04");
        if (roles.stream().noneMatch(Set.of("COM", "SEL", "BUH", "LEG")::contains)) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Your role cannot view these proposals.");
        }
        return Map.of("items", items().stream().filter(p -> visible(caller, p)).map(p -> withAccess(p, caller)).toList(),
                "discountGuidance", GUIDANCE);
    }

    @Transactional
    public Map<String, Object> create(Caller caller, String idempotencyKey, Map<String, Object> body) {
        gate.require(caller, "DS-DSK-02");
        gate.role(caller, "COM");
        requiredKey(idempotencyKey);
        String selectedRoom = text(body.get("roomId"));
        if (!blank(selectedRoom)) gate.resource(caller, Map.of("roomId", selectedRoom));
        return store.idempotent(caller, idempotencyKey, "commercial.proposal.create", body, () -> {
            String roomId = text(body.get("roomId"));
            String roomName = text(body.get("roomName"));
            String currency = text(body.get("currency"));
            List<Map<String, Object>> features = mapList(body.get("features"));
            Map<String, Object> infrastructure = map(body.get("infrastructure"));
            if (blank(roomId) || blank(roomName) || blank(currency) || features.isEmpty() || infrastructure.isEmpty()) {
                fail(ErrorCode.VAL_REQ, "Choose a room with selected features and an infrastructure estimate.");
            }
            for (Map<String, Object> feature : features) {
                if (!finiteNonnegative(feature.get("price")) || !finiteNonnegative(feature.get("weeks"))) {
                    fail(ErrorCode.VAL_RANGE, "Feature pricing and delivery weeks must be valid.", "features");
                }
            }
            double featureTotal = features.stream().mapToDouble(f -> number(f.get("price"))).sum();
            double expectedOptionalRate = priceBooks().isEmpty() ? 18000 : number(priceBooks().getFirst().get("optionalFeatureAnnual"));
            boolean priceMismatch = features.stream().anyMatch(f ->
                    ("optional".equals(f.get("kind")) && number(f.get("price")) != expectedOptionalRate)
                    || ("platform".equals(f.get("kind")) && number(f.get("price")) != 0));
            if (priceMismatch || featureTotal > number(infrastructure.get("annualPlatform"))) {
                fail(ErrorCode.VAL_RANGE, "Feature prices must match the current room price book and fit within its infrastructure platform estimate.", "features");
            }
            Map<String, Object> sums = totals(features, infrastructure, 0);
            Instant now = clock.instant();
            String id = "PROP-" + (items().size() + 1) + "-" + lastSix(now);
            Map<String, Object> version = version(1, now, caller.displayName(), "Initial proposal from room scope",
                    sums, 0, features, List.of("Initial room snapshot"), List.of());
            Map<String, Object> proposal = new LinkedHashMap<>();
            proposal.put("id", id); proposal.put("version", 1); proposal.put("roomId", roomId);
            proposal.put("roomName", roomName); proposal.put("currency", currency); proposal.put("status", "draft");
            proposal.put("validUntil", LocalDate.ofInstant(now, clock.getZone()).plusDays(30).toString());
            proposal.put("features", features); proposal.put("infrastructure", infrastructure);
            proposal.putAll(sums); proposal.put("discountPct", 0); proposal.put("monthlyHosting", infrastructure.get("monthlyHosting"));
            proposal.put("annualPlatform", infrastructure.get("annualPlatform"));
            proposal.put("implementationOnce", infrastructure.get("implementationOnce")); proposal.put("marginPct", 46.8);
            proposal.put("assumptions", List.of("Current room feature selection and infrastructure estimate are the proposal basis.",
                    "Year-one total includes 12 months of hosting."));
            proposal.put("discounts", List.of()); proposal.put("redlines", List.of()); proposal.put("versions", List.of(version));
            proposal.put("access", access(caller));
            ArrayList<Map<String, Object>> next = new ArrayList<>(items());
            next.add(0, proposal);
            save(next);
            store.changed(caller, "commercial.proposal.created", "COMMERCIAL_PROPOSAL", id, Map.of("roomId", roomId));
            return proposal;
        });
    }

    @Transactional
    public Map<String, Object> update(Caller caller, String id, String ifMatch, Map<String, Object> body) {
        gate.require(caller, "DS-DSK-02"); gate.role(caller, "COM");
        Map<String, Object> row = find(id); gate.resource(caller, row); gate.version(ifMatch, row);
        if ("shared".equals(row.get("status"))) fail(ErrorCode.LINE_STATE, "A shared proposal is immutable. Create a new proposal version instead.");
        String validUntil = text(body.get("validUntil"));
        List<String> assumptions = stringList(body.get("assumptions"));
        double discount = number(body.get("discountPct"));
        if (blank(validUntil) || !(body.get("assumptions") instanceof List<?>) || !finite(body.get("discountPct"))) {
            fail(ErrorCode.VAL_REQ, "Complete validity, discount and assumptions.");
        }
        if (discount < 0 || discount > 18) fail(ErrorCode.DISCOUNT_UNSAFE, "Discounts above 18% are not permitted. Escalate through the approval matrix.", "discountPct");
        List<Map<String, Object>> discounts = mapList(row.get("discounts"));
        if (discount > 5 && discounts.stream().noneMatch(d -> "approved".equals(d.get("status")) && number(d.get("discountPct")) == discount)) {
            fail(ErrorCode.VAL_REQ, "Discounts above 5% must be approved through the discount matrix before they can be applied.", "discountPct");
        }
        if (discounts.stream().anyMatch(d -> "pending".equals(d.get("status"))) && discount != number(row.get("discountPct"))) {
            fail(ErrorCode.LINE_STATE, "Resolve the open discount request before changing the proposal price.");
        }
        List<Map<String, Object>> features = mapList(row.get("features"));
        Map<String, Object> infra = map(row.get("infrastructure"));
        if (!preservesMargin(discount, number(row.get("marginPct")))) {
            fail(ErrorCode.VAL_RANGE, "This discount would take the estimated margin below the 28% guardrail.", "discountPct");
        }
        Map<String, Object> sums = totals(features, infra, discount);
        int nextVersion = integer(row.get("version")) + 1;
        List<Map<String, Object>> versions = new ArrayList<>(mapList(row.get("versions")));
        versions.add(version(nextVersion, clock.instant(), caller.displayName(), "Commercial terms revised", sums, discount,
                features, assumptions, mapList(row.get("redlines"))));
        Map<String, Object> updated = copy(row);
        updated.put("version", nextVersion); updated.put("validUntil", validUntil); updated.put("discountPct", discount);
        updated.put("assumptions", assumptions); updated.putAll(sums); updated.put("versions", versions);
        replace(updated);
        store.changed(caller, "commercial.proposal.updated", "COMMERCIAL_PROPOSAL", id, Map.of("version", nextVersion));
        return withAccess(updated, caller);
    }

    @Transactional
    public Map<String, Object> requestDiscount(Caller caller, String id, String ifMatch, String key, Map<String, Object> body) {
        gate.require(caller, "DS-DSK-03"); gate.role(caller, "COM"); requiredKey(key);
        return store.idempotent(caller, key, "commercial.discount.request", Map.of("id", id, "body", body), () -> {
            Map<String, Object> row = find(id); gate.resource(caller, row); gate.version(ifMatch, row);
            double discount = number(body.get("discountPct"));
            String reason = text(body.get("reason"));
            if (!finite(body.get("discountPct")) || discount <= 5 || discount > 18) {
                fail(ErrorCode.DISCOUNT_UNSAFE, "Request a value above 5% and no greater than the 18% executive ceiling.", "discountPct");
            }
            if (reason.trim().length() < 8) fail(ErrorCode.VAL_REQ, "Explain the commercial reason in at least eight characters.", "reason");
            if (!preservesMargin(discount, number(row.get("marginPct")))) fail(ErrorCode.DISCOUNT_UNSAFE, "This discount would breach the 28% margin floor and cannot be requested.", "discountPct");
            List<Map<String, Object>> discounts = new ArrayList<>(mapList(row.get("discounts")));
            if (discounts.stream().anyMatch(d -> "pending".equals(d.get("status")))) fail(ErrorCode.LINE_STATE, "There is already an open discount request.");
            Map<String, Object> request = new LinkedHashMap<>();
            request.put("id", "DISC-" + (discounts.size() + 1)); request.put("discountPct", discount);
            request.put("reason", reason.trim()); request.put("status", "pending"); request.put("submittedBy", caller.displayName());
            request.put("submittedAt", clock.instant().toString()); request.put("approvalLevel", approvalLevel(discount));
            discounts.add(request);
            Map<String, Object> updated = copy(row); updated.put("version", integer(row.get("version")) + 1);
            updated.put("status", "awaiting-approval"); updated.put("discounts", discounts);
            replace(updated);
            store.changed(caller, "commercial.discount.requested", "COMMERCIAL_PROPOSAL", id,
                    Map.of("discountPct", discount, "requestId", request.get("id")));
            return withAccess(updated, caller);
        });
    }

    @Transactional
    public Map<String, Object> decideDiscount(Caller caller, String id, String requestId, String decision,
                                               String ifMatch, Map<String, Object> body) {
        gate.require(caller, "DS-DSK-03"); gate.role(caller, "BUH");
        Map<String, Object> row = find(id); gate.resource(caller, row); gate.version(ifMatch, row);
        String note = text(body.get("note")).trim();
        if (!"approve".equals(decision) && !"reject".equals(decision)) fail(ErrorCode.VAL_RANGE, "Choose approve or reject.");
        if (note.length() < 4) fail(ErrorCode.VAL_REQ, "Add a decision note.", "note");
        List<Map<String, Object>> discounts = new ArrayList<>(mapList(row.get("discounts")));
        Map<String, Object> target = discounts.stream().filter(d -> requestId.equals(d.get("id"))).findFirst().orElse(null);
        if (target == null || !"pending".equals(target.get("status"))) fail(ErrorCode.LINE_STATE, "Only a pending discount request can be decided.");
        if ("approve".equals(decision) && "executive".equals(target.get("approvalLevel"))) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "This request exceeds business-unit authority. It remains pending until an executive approval chain is configured.");
        }
        Map<String, Object> decided = copy(target); decided.put("status", "approve".equals(decision) ? "approved" : "rejected");
        decided.put("decisionBy", caller.displayName()); decided.put("decisionAt", clock.instant().toString()); decided.put("decisionNote", note);
        discounts.replaceAll(d -> requestId.equals(d.get("id")) ? decided : d);
        double approvedPct = "approve".equals(decision) ? number(target.get("discountPct")) : number(row.get("discountPct"));
        List<Map<String, Object>> features = mapList(row.get("features"));
        Map<String, Object> sums = totals(features, map(row.get("infrastructure")), approvedPct);
        int nextVersion = integer(row.get("version")) + 1;
        List<Map<String, Object>> versions = new ArrayList<>(mapList(row.get("versions")));
        String pctText = BigDecimal.valueOf(number(target.get("discountPct"))).stripTrailingZeros().toPlainString();
        versions.add(version(nextVersion, clock.instant(), caller.displayName(),
                "Discount " + decision + " · " + pctText + "%", sums, approvedPct,
                features, stringList(row.get("assumptions")), mapList(row.get("redlines"))));
        Map<String, Object> updated = copy(row); updated.put("version", nextVersion); updated.put("discounts", discounts);
        updated.put("discountPct", approvedPct); updated.put("status", "draft"); updated.putAll(sums); updated.put("versions", versions);
        replace(updated);
        store.changed(caller, "commercial.discount." + decision, "COMMERCIAL_PROPOSAL", id, Map.of("requestId", requestId));
        return withAccess(updated, caller);
    }

    @Transactional
    public Map<String, Object> addRedline(Caller caller, String id, String ifMatch, Map<String, Object> body) {
        gate.require(caller, "DS-DSK-04"); gate.role(caller, "LEG");
        Map<String, Object> row = find(id); gate.resource(caller, row); gate.version(ifMatch, row);
        for (String field : List.of("clause", "original", "proposed", "rationale")) {
            if (text(body.get(field)).trim().length() < 3) fail(ErrorCode.VAL_REQ, "Complete the clause, existing wording, proposed wording and rationale.");
        }
        List<Map<String, Object>> redlines = new ArrayList<>(mapList(row.get("redlines")));
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("id", "RL-" + (redlines.size() + 1));
        for (String key : List.of("clause", "original", "proposed", "rationale")) line.put(key, text(body.get(key)).trim());
        line.put("status", "open"); line.put("author", caller.displayName()); line.put("createdAt", clock.instant().toString());
        redlines.add(line);
        int nextVersion = integer(row.get("version")) + 1;
        Map<String, Object> updated = copy(row); updated.put("version", nextVersion); updated.put("redlines", redlines);
        List<Map<String, Object>> versions = new ArrayList<>(mapList(row.get("versions")));
        versions.add(version(nextVersion, clock.instant(), caller.displayName(), "Contract redline: " + line.get("clause"),
                totals(mapList(row.get("features")), map(row.get("infrastructure")), number(row.get("discountPct"))),
                number(row.get("discountPct")), mapList(row.get("features")), stringList(row.get("assumptions")), redlines));
        updated.put("versions", versions); replace(updated);
        store.changed(caller, "commercial.proposal.redline_added", "COMMERCIAL_PROPOSAL", id, Map.of("redlineId", line.get("id")));
        return withAccess(updated, caller);
    }

    /** DS-KNW-11 readiness: the line has a price book whose discount limits are approved. */
    public boolean hasApprovedPriceBook(String productLine) {
        return priceBooks().stream().anyMatch(b -> String.valueOf(b.get("productLine")).equals(productLine)
                && "approved".equals(b.get("limitsStatus")));
    }

    /** Live commercial proposals for cross-console reconciliation (leadership pipeline & workspace). */
    public List<Map<String, Object>> liveProposals() {
        return items();
    }

    // --------------------------------------------------------------------- DS-DSK-01 Price Book
    public Map<String, Object> listPriceBooks(Caller caller) {
        Set<String> roles = requireAny(caller, "DS-DSK-01", "DS-DSK-02");
        List<Map<String, Object>> books = priceBooks().stream().map(b -> {
            Map<String, Object> out = copy(b);
            out.put("access", Map.of("edit", roles.contains("CMO"), "approveLimits", roles.contains("BUH")));
            return out;
        }).toList();
        return Map.of("items", books);
    }

    @Transactional
    public Map<String, Object> updatePriceBook(Caller caller, String bookId, String ifMatch, Map<String, Object> body) {
        gate.require(caller, "DS-DSK-01");
        gate.role(caller, "CMO");
        List<Map<String, Object>> books = new ArrayList<>(priceBooks());
        Map<String, Object> book = books.stream().filter(b -> bookId.equals(b.get("id"))).findFirst()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Price book not found."));
        gate.version(ifMatch, book);
        double featureAnnual = number(body.get("optionalFeatureAnnual"));
        double basePlatform = number(body.get("basePlatformAnnual"));
        double stdLimit = number(body.get("standardLimitPct"));
        double buLimit = number(body.get("businessUnitLimitPct"));
        double execLimit = number(body.get("executiveLimitPct"));
        double marginFloor = number(body.get("marginFloorPct"));
        if (featureAnnual <= 0 || basePlatform <= 0) fail(ErrorCode.VAL_RANGE, "Annual platform and feature rates must be positive.");
        if (stdLimit < 0 || buLimit < stdLimit || execLimit < buLimit || execLimit > 35) {
            fail(ErrorCode.VAL_RANGE, "Discount limits must be ordered: standard <= BU <= executive <= 35%.");
        }
        if (marginFloor < 15 || marginFloor > 70) fail(ErrorCode.VAL_RANGE, "Margin floor must be between 15% and 70%.");
        Map<String, Object> next = copy(book);
        next.put("optionalFeatureAnnual", round(featureAnnual));
        next.put("basePlatformAnnual", round(basePlatform));
        next.put("standardLimitPct", round(stdLimit));
        next.put("businessUnitLimitPct", round(buLimit));
        next.put("executiveLimitPct", round(execLimit));
        next.put("marginFloorPct", round(marginFloor));
        if (body.containsKey("pricingModel")) next.put("pricingModel", text(body.get("pricingModel")).trim());
        next.put("limitsStatus", "pending_buh_approval");
        next.put("version", integer(book.get("version")) + 1);
        next.put("updatedBy", caller.displayName());
        next.put("updatedAt", clock.instant().toString());
        books.replaceAll(b -> bookId.equals(b.get("id")) ? next : b);
        store.save("commercial-price-books", Map.of("items", books));
        store.changed(caller, "commercial.price_book.updated", "PRICE_BOOK", bookId, Map.of("optionalFeatureAnnual", featureAnnual));
        next.put("access", Map.of("edit", true, "approveLimits", false));
        return next;
    }

    @Transactional
    public Map<String, Object> approvePriceBookLimits(Caller caller, String bookId, String ifMatch, Map<String, Object> body) {
        gate.require(caller, "DS-DSK-01");
        gate.role(caller, "BUH");
        List<Map<String, Object>> books = new ArrayList<>(priceBooks());
        Map<String, Object> book = books.stream().filter(b -> bookId.equals(b.get("id"))).findFirst()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Price book not found."));
        gate.version(ifMatch, book);
        Map<String, Object> next = copy(book);
        next.put("limitsStatus", "approved");
        next.put("approvedBy", caller.displayName());
        next.put("approvedAt", clock.instant().toString());
        next.put("approvalNote", text(body.get("note")).trim());
        next.put("version", integer(book.get("version")) + 1);
        books.replaceAll(b -> bookId.equals(b.get("id")) ? next : b);
        store.save("commercial-price-books", Map.of("items", books));
        store.changed(caller, "commercial.price_book.limits_approved", "PRICE_BOOK", bookId, Map.of());
        next.put("access", Map.of("edit", false, "approveLimits", true));
        return next;
    }

    private List<Map<String, Object>> priceBooks() {
        return mapList(store.read("commercial-price-books", () -> Map.of("items", List.of(
                seedPriceBook("PB-WEALTH-UK", "iGCB / Wealth", "GBP", "AUM & Adviser Tiered", 180000, 18000, 5, 12, 18, 28, "approved"),
                seedPriceBook("PB-CORP-UK", "iGTB / Corporate Liquidity", "GBP", "Entity & Transaction Tiered", 240000, 24000, 5, 10, 15, 30, "approved")
        ))).get("items"));
    }

    private static Map<String, Object> seedPriceBook(String id, String line, String currency, String model,
            double base, double featureAnnual, double std, double bu, double exec, double floor, String status) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id); m.put("version", 1); m.put("productLine", line); m.put("currency", currency);
        m.put("pricingModel", model); m.put("basePlatformAnnual", base); m.put("optionalFeatureAnnual", featureAnnual);
        m.put("standardLimitPct", std); m.put("businessUnitLimitPct", bu); m.put("executiveLimitPct", exec);
        m.put("marginFloorPct", floor); m.put("limitsStatus", status);
        m.put("updatedBy", "Commercial Ops"); m.put("updatedAt", "2027-01-05T09:00:00Z");
        m.put("tiers", List.of(
                Map.of("tier", "Up to 150 advisers / £15B AUM", "multiplier", 1.0),
                Map.of("tier", "151–400 advisers / £40B AUM", "multiplier", 1.25),
                Map.of("tier", "400+ advisers / Enterprise", "multiplier", 1.55)));
        return m;
    }

    private List<Map<String, Object>> items() {
        return mapList(store.read("commercial", () -> loadSeed("workflow-commercial.json")).get("items"));
    }
    private boolean visible(Caller caller, Map<String, Object> proposal) {
        try { gate.resource(caller, proposal); return true; }
        catch (ApiException e) {
            if (Set.of(ErrorCode.NO_PERMISSION, ErrorCode.OUT_OF_SCOPE, ErrorCode.NOT_ON_DEAL_TEAM, ErrorCode.NOT_FOUND)
                    .contains(e.code())) return false;
            throw e;
        }
    }
    private void save(List<Map<String, Object>> values) { store.save("commercial", Map.of("items", values)); }
    private Map<String, Object> find(String id) {
        return items().stream().filter(p -> id.equals(p.get("id"))).findFirst()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Proposal not found."));
    }
    private void replace(Map<String, Object> row) {
        List<Map<String, Object>> next = new ArrayList<>(items());
        next.replaceAll(p -> row.get("id").equals(p.get("id")) ? row : p);
        save(next);
    }
    private Map<String, Object> withAccess(Map<String, Object> row, Caller c) {
        Map<String, Object> out = copy(row);
        Map<String, Object> access = access(c);
        out.put("access", access);
        if (!Boolean.TRUE.equals(access.get("viewMargin"))) out.remove("marginPct");
        return out;
    }
    private static Map<String, Object> access(Caller c) {
        Set<String> r = c.roles();
        return Map.of("edit", r.contains("COM"), "approveDiscount", r.contains("BUH"), "redline", r.contains("LEG"),
                "viewMargin", r.contains("COM") || r.contains("BUH"));
    }
    private Map<String, Object> loadSeed(String resource) {
        try { return json.readValue(new ClassPathResource(resource).getInputStream(), MAP_TYPE); }
        catch (Exception e) { throw new IllegalStateException("Could not load workflow seed " + resource, e); }
    }
    private Set<String> requireAny(Caller caller, String... screens) {
        ApiException refusal = null;
        for (String screen : screens) {
            try { return gate.require(caller, screen); }
            catch (ApiException e) {
                if (e.code() != ErrorCode.SCREEN_NOT_ALLOWED) throw e;
                refusal = e;
            }
        }
        throw refusal == null ? new ApiException(ErrorCode.SCREEN_NOT_ALLOWED, "Your role cannot access this commercial workspace.") : refusal;
    }
    private static Map<String, Object> totals(List<Map<String, Object>> features, Map<String, Object> infra, double discount) {
        double featureTotal = features.stream().mapToDouble(f -> number(f.get("price"))).sum();
        double subtotal = round(featureTotal + number(infra.get("annualPlatform")) - featureTotal
                + number(infra.get("implementationOnce")) + number(infra.get("monthlyHosting")) * 12);
        return Map.of("subtotal", subtotal, "yearOneTotal", round(subtotal * (1 - discount / 100)));
    }
    private static Map<String, Object> version(int n, Instant time, String actor, String reason, Map<String, Object> sums,
                                                double discount, List<Map<String, Object>> features,
                                                List<String> assumptions, List<Map<String, Object>> redlines) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("number", n); result.put("createdAt", time.toString()); result.put("createdBy", actor);
        result.put("reason", reason); result.putAll(sums); result.put("discountPct", discount);
        result.put("features", features); result.put("assumptions", assumptions); result.put("redlines", redlines);
        return result;
    }
    static String approvalLevel(double pct) { return pct <= 5 ? "within-guidance" : pct <= 12 ? "business-unit" : "executive"; }
    static boolean preservesMargin(double discount, double margin) { return discount >= 0 && (1 - discount / 100) * margin >= 28; }
    private static double round(double n) { return BigDecimal.valueOf(n).setScale(2, RoundingMode.HALF_UP).doubleValue(); }
    private static String lastSix(Instant i) { String value = Long.toString(i.toEpochMilli()); return value.substring(Math.max(0, value.length() - 6)); }
    private static void requiredKey(String key) { if (blank(key)) fail(ErrorCode.VAL_REQ, "An Idempotency-Key is required.", "Idempotency-Key"); }
    private static void fail(ErrorCode code, String detail) { throw new ApiException(code, detail); }
    private static void fail(ErrorCode code, String detail, String field) { throw new ApiException(code, detail, field); }
    private static String text(Object o) { return o instanceof String s ? s : ""; }
    private static boolean blank(String s) { return s == null || s.isBlank(); }
    private static boolean finite(Object o) { return o instanceof Number n && Double.isFinite(n.doubleValue()); }
    private static boolean finiteNonnegative(Object o) { return finite(o) && number(o) >= 0; }
    private static double number(Object o) { return o instanceof Number n ? n.doubleValue() : 0; }
    private static int integer(Object o) { return o instanceof Number n ? n.intValue() : 0; }
    private static Map<String, Object> map(Object o) { return o instanceof Map<?, ?> ? castMap(o) : Map.of(); }
    @SuppressWarnings("unchecked") private static Map<String, Object> castMap(Object o) { return (Map<String, Object>) o; }
    private static List<Map<String, Object>> mapList(Object o) {
        if (!(o instanceof List<?> list)) return List.of();
        return list.stream().filter(Map.class::isInstance).map(CommercialService::castMap).toList();
    }
    private static List<String> stringList(Object o) {
        if (!(o instanceof List<?> list)) return List.of();
        return list.stream().filter(String.class::isInstance).map(String.class::cast).toList();
    }
    private static Map<String, Object> copy(Map<String, Object> source) { return new LinkedHashMap<>(source); }
}
