package com.intellect.dealstudio.library;

import static com.intellect.dealstudio.library.LibrarySupport.map;
import static com.intellect.dealstudio.library.LibrarySupport.person;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldAccess;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.library.LibraryDao.ProofRow;

/**
 * DS-KNW-07, the proof library (SC-B10, journey UJ-B07): case studies, references and awards.
 *
 * <p>A content editor adds proof with what the client agreed to and a use-until date, and sends it to legal. Legal
 * confirms the consent covers the use, or says it does not. Proof can be picked for a pursuit only while it is
 * confirmed and its use-until date has not passed; expired or unconfirmed proof is never offered to a seller and a
 * pick of it is refused (PROOF-NOT-USABLE). Any change to what the proof says, who it names, the consent or the date
 * after legal has seen it sends it back to draft: legal confirmed the words it read, not new ones.</p>
 */
@Service
public class ProofService {

    static final String RESOURCE = "proof";
    static final String ENTITY = "library_proof";
    private static final Set<String> STRUCTURAL = Set.of("ref", "status", "state", "usable", "version", "access",
            "actions", "useCount", "productLine", "legalBy", "legalOn", "retireReason");
    private static final Set<String> WRITABLE = Set.of("title", "kind", "summary", "client", "clientLabel", "consent",
            "useUntil", "segment", "region", "owner");
    /** What legal confirmed: a change to any of these after legal has seen the proof sends it back to draft. */
    private static final Set<String> LEGAL_FIELDS = Set.of("title", "kind", "summary", "client", "clientLabel", "consent", "useUntil");

    private final LibraryDao dao;
    private final LibraryAccess gate;
    private final LibrarySupport sup;
    private final AnswerService answers;

    public ProofService(LibraryDao dao, LibraryAccess gate, LibrarySupport sup, AnswerService answers) {
        this.dao = dao;
        this.gate = gate;
        this.sup = sup;
        this.answers = answers;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(Caller c, String q, String state, String kind) {
        LibraryAccess.requireHeld(c, "LIBRARY_READ");
        gate.requireScreen(LibraryAccess.SCREEN_PROOF, c.roles());
        String view = state == null || state.isBlank() ? "all" : state.strip().toLowerCase(Locale.ROOT);
        Set<String> views = Set.of("all", "usable", "with_legal", "draft", "not_covered", "expired", "retired");
        if (!views.contains(view)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Filter by all, usable, with_legal, draft, not_covered, expired or retired.", "state");
        }
        String k = kind == null || kind.isBlank() ? null
                : LibrarySupport.oneOf(kind, "kind", "Filter by case study, reference or award.", "CASE_STUDY", "REFERENCE", "AWARD");
        List<String> words = new AnswerSearch().words(q, AnswerSearch.Mode.ALL);
        LocalDate today = sup.today();
        List<ProofRow> seen = new ArrayList<>();
        for (ProofRow p : dao.proofs()) {
            if (visible(c, p, today) && (k == null || k.equals(p.kind())) && matches(p, words)) {
                seen.add(p);
            }
        }
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (String v : List.of("all", "usable", "with_legal", "draft", "not_covered", "expired", "retired")) {
            counts.put(v, (int) seen.stream().filter(p -> inView(p, v, today)).count());
        }
        List<Map<String, Object>> items = new ArrayList<>();
        seen.stream().filter(p -> inView(p, view, today)).forEach(p -> items.add(view(c, p)));
        // What the person does here, so the screen need not guess it from the counts (code review 9 Dec 2026): legal
        // reviews consent, a seller picks proof for a pursuit.
        return map("items", items, "total", items.size(), "counts", counts, "create", createInfo(c),
                "canReview", LibraryAccess.holds(c, "PROOF_LEGAL_REVIEW"), "canPick", LibraryAccess.holds(c, "PROOF_USE"));
    }

    @Transactional(readOnly = true)
    public Map<String, Object> get(Caller c, String ref) {
        return view(c, open(c, ref));
    }

    @Transactional
    public Map<String, Object> create(Caller c, String idemKey, Map<String, Object> raw) {
        Map<String, Object> body = LibrarySupport.body(raw);
        LibraryAccess.requireHeld(c, "PROOF_EDIT");
        var replayed = sup.replay(c, idemKey, "createProof", body);
        if (replayed.isPresent()) {
            return map("replayed", true, "proof", view(c, open(c, replayed.get())));
        }
        var g = c.grants().stream().filter(x -> x.permissions().contains("PROOF_EDIT") && x.productLine() != null).findFirst()
                .orElseThrow(() -> new ApiException(ErrorCode.NO_PERMISSION, "Your editing role is not held at a product line."));
        String pl = g.productLine();
        String bu = g.buCode();
        String region = region(body.get("region"));
        LibraryAccess.require(c, "PROOF_EDIT", bu, pl, region);
        Set<String> roles = LibraryAccess.rolesOn(c, bu, pl, region);
        gate.requireScreen(LibraryAccess.SCREEN_PROOF, roles);
        Set<String> keys = new TreeSet<>(body.keySet());
        unknown(keys);
        Map<String, FieldAccess> fa = gate.fields(LibraryAccess.SCREEN_PROOF, RESOURCE, roles, true);
        LibraryAccess.requireEdit(c, LibraryAccess.SCREEN_PROOF, fa, keys, ENTITY, "new", bu, pl);
        String kind = LibrarySupport.oneOf(body.get("kind"), "kind", "Pick case study, reference or award.", "CASE_STUDY", "REFERENCE", "AWARD");
        if (kind == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Pick what kind of proof this is.", "kind");
        }
        String title = LibrarySupport.required(body.get("title"), "title", 300, "Give the proof a title.");
        String summary = LibrarySupport.required(body.get("summary"), "summary", 4000, "Say what the proof shows, with its figures.");
        String client = LibrarySupport.text(body.get("client"), "client", 300);
        String label = LibrarySupport.text(body.get("clientLabel"), "clientLabel", 300);
        String consent = LibrarySupport.text(body.get("consent"), "consent", 2000);
        String segment = LibrarySupport.text(body.get("segment"), "segment", 120);
        LocalDate until = sup.futureDate(body.get("useUntil"), "useUntil");
        if (until == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Set the date after which the proof can no longer be used.", "useUntil");
        }
        long ownerId = c.userId();
        if (body.get("owner") != null) {
            ownerId = answers.ownerFor(LibrarySupport.text(body.get("owner"), "owner", 120), "STANDARD", bu, pl, region).id();
        }
        String ref = dao.insertProof(new LibraryDao.NewProof(kind, title, summary, client, label, consent, until, segment,
                ownerId, bu, pl, region), c.login());
        sup.record(c, "proof.created", ENTITY, ref, bu, pl, map("kind", kind, "named", client != null));
        sup.publish("proof.created", ENTITY, ref, map("ref", ref, "kind", kind, "productLine", pl));
        sup.remember(c, idemKey, "createProof", body, ref);
        return map("replayed", false, "proof", view(c, open(c, ref)));
    }

    @Transactional
    public Map<String, Object> update(Caller c, String ref, Long ifMatch, Map<String, Object> raw) {
        Map<String, Object> body = new LinkedHashMap<>(LibrarySupport.body(raw));
        body.remove("version");
        ProofRow p = open(c, ref);
        LibraryAccess.require(c, "PROOF_EDIT", p.bu(), p.productLine(), p.region());
        LibrarySupport.requireVersion(ifMatch, p.version(), "proof");
        Set<String> keys = new TreeSet<>(body.keySet());
        unknown(keys);
        Map<String, FieldAccess> fa = access(c, p);
        LibraryAccess.requireEdit(c, LibraryAccess.SCREEN_PROOF, fa, keys, ENTITY, ref, p.bu(), p.productLine());
        if ("RETIRED".equals(p.status())) {
            throw new ApiException(ErrorCode.LIBRARY_STATE, "This proof is retired. It can no longer change.");
        }
        Map<String, Object> cols = new LinkedHashMap<>();
        Map<String, Object> changed = new LinkedHashMap<>();
        if (keys.contains("title")) {
            put(cols, changed, "TITLE", "title", p.title(), LibrarySupport.required(body.get("title"), "title", 300, "Give the proof a title."));
        }
        if (keys.contains("kind")) {
            String kind = LibrarySupport.oneOf(body.get("kind"), "kind", "Pick case study, reference or award.", "CASE_STUDY", "REFERENCE", "AWARD");
            if (kind == null) {
                throw new ApiException(ErrorCode.VAL_REQ, "Pick what kind of proof this is.", "kind");
            }
            put(cols, changed, "KIND", "kind", p.kind(), kind);
        }
        if (keys.contains("summary")) {
            put(cols, changed, "SUMMARY", "summary", p.summary(),
                    LibrarySupport.required(body.get("summary"), "summary", 4000, "Say what the proof shows, with its figures."));
        }
        if (keys.contains("client")) {
            put(cols, changed, "CLIENT_NAME", "client", p.clientName(), LibrarySupport.text(body.get("client"), "client", 300));
        }
        if (keys.contains("clientLabel")) {
            put(cols, changed, "CLIENT_LABEL", "clientLabel", p.clientLabel(), LibrarySupport.text(body.get("clientLabel"), "clientLabel", 300));
        }
        if (keys.contains("consent")) {
            put(cols, changed, "CONSENT_TEXT", "consent", p.consent(), LibrarySupport.text(body.get("consent"), "consent", 2000));
        }
        if (keys.contains("segment")) {
            put(cols, changed, "SEGMENT", "segment", p.segment(), LibrarySupport.text(body.get("segment"), "segment", 120));
        }
        if (keys.contains("useUntil")) {
            LocalDate d = sup.futureDate(body.get("useUntil"), "useUntil");
            if (d == null) {
                throw new ApiException(ErrorCode.VAL_REQ, "Set the date after which the proof can no longer be used.", "useUntil");
            }
            put(cols, changed, "USE_UNTIL", "useUntil", p.useUntil(), d);
        }
        if (keys.contains("region")) {
            String r = region(body.get("region"));
            if (r != null && !LibraryAccess.may(c, "PROOF_EDIT", p.bu(), p.productLine(), r)) {
                throw new ApiException(ErrorCode.OUT_OF_SCOPE, "That region is outside the scope your roles cover.", "region");
            }
            put(cols, changed, "REGION_CODE", "region", p.region(), r);
        }
        if (keys.contains("owner")) {
            long id = answers.ownerFor(LibrarySupport.required(body.get("owner"), "owner", 120, "Pick the proof's owner."),
                    "STANDARD", p.bu(), p.productLine(), p.region()).id();
            if (id != p.owner().id()) {
                cols.put("OWNER_ID", id);
                changed.put("owner", map("from", p.owner().login(), "to", body.get("owner")));
            }
        }
        if (cols.isEmpty()) {
            return view(c, p);
        }
        boolean legalLost = changed.keySet().stream().anyMatch(LEGAL_FIELDS::contains)
                && Set.of("WITH_LEGAL", "CONFIRMED", "NOT_COVERED").contains(p.status());
        if (legalLost) {
            cols.put("STATUS", "DRAFT");
            cols.put("LEGAL_BY", null);
            cols.put("LEGAL_AT", null);
        }
        LibrarySupport.stale(dao.updateProof(p.id(), p.version(), cols, c.login()), "proof");
        sup.record(c, "proof.updated", ENTITY, ref, p.bu(), p.productLine(), map("changed", changed, "legalLost", legalLost));
        sup.publish("proof.changed", ENTITY, ref, map("ref", ref, "fields", new TreeSet<>(changed.keySet()), "legalLost", legalLost));
        return view(c, open(c, ref));
    }

    /** send-to-legal, confirm, decline, retire. */
    @Transactional
    public Map<String, Object> act(Caller c, String ref, String action, Long ifMatch, Map<String, Object> raw) {
        Map<String, Object> body = LibrarySupport.body(raw);
        if (!Set.of("send-to-legal", "confirm", "decline", "retire").contains(action)) {
            throw new ApiException(ErrorCode.NOT_FOUND, "There is nothing at this address.");
        }
        ProofRow p = open(c, ref);
        AnswerService.Check refused = check(c, p, action);
        if (refused != null) {
            throw new ApiException(refused.code(), refused.reason(), refused.field());
        }
        LibrarySupport.requireVersion(ifMatch, p.version(), "proof");
        Map<String, Object> cols = new LinkedHashMap<>();
        Map<String, Object> detail = new LinkedHashMap<>();
        String event;
        switch (action) {
            case "send-to-legal" -> {
                cols.put("STATUS", "WITH_LEGAL");
                cols.put("LEGAL_NOTE", null);
                event = "proof.sent_to_legal";
            }
            case "confirm", "decline" -> {
                Map<String, FieldAccess> fa = access(c, p);
                String note = "decline".equals(action)
                        ? LibrarySupport.required(body.get("note"), "legalNote", 2000, "Say what the consent does not cover. The editor sees your note.")
                        : LibrarySupport.text(body.get("note"), "legalNote", 2000);
                if (note != null) {
                    LibraryAccess.requireEdit(c, LibraryAccess.SCREEN_PROOF, fa, Set.of("legalNote"), ENTITY, ref, p.bu(), p.productLine());
                }
                cols.put("STATUS", "confirm".equals(action) ? "CONFIRMED" : "NOT_COVERED");
                cols.put("LEGAL_NOTE", note);
                cols.put("LEGAL_BY", c.userId());
                cols.put("LEGAL_AT", sup.stamp());
                detail.put("note", note);
                event = "confirm".equals(action) ? "proof.consent.confirmed" : "proof.consent.not_covered";
            }
            default -> {
                String reason = LibrarySupport.required(body.get("reason"), "retireReason", 2000, "Say why the proof is retired.");
                cols.put("STATUS", "RETIRED");
                cols.put("RETIRE_REASON", reason);
                detail.put("reason", reason);
                event = "proof.retired";
            }
        }
        LibrarySupport.stale(dao.updateProof(p.id(), p.version(), cols, c.login()), "proof");
        sup.record(c, event, ENTITY, ref, p.bu(), p.productLine(), detail);
        Map<String, Object> payload = map("ref", ref, "productLine", p.productLine());
        payload.putAll(detail);
        sup.publish(event, ENTITY, ref, payload);
        return view(c, open(c, ref));
    }

    /** A seller picks proof for a pursuit. Refused unless the proof is confirmed and in date. */
    @Transactional
    public Map<String, Object> pick(Caller c, String ref, Map<String, Object> raw) {
        Map<String, Object> body = LibrarySupport.body(raw);
        ProofRow p = open(c, ref);
        LibraryAccess.require(c, "PROOF_USE", p.bu(), p.productLine(), p.region());
        AnswerService.Check refused = usable(p, sup.today());
        if (refused != null) {
            throw new ApiException(refused.code(), refused.reason());
        }
        String usedFor = LibrarySupport.required(body.get("usedFor"), "usedFor", 200, "Say which pursuit or bid the proof is for.");
        dao.recordProofUse(p.id(), c.userId(), usedFor, Instant.now());
        sup.record(c, "proof.picked", ENTITY, ref, p.bu(), p.productLine(), map("usedFor", usedFor));
        sup.publish("proof.picked", ENTITY, ref, map("ref", ref, "usedFor", usedFor));
        return view(c, open(c, ref));
    }

    // ------------------------------------------------------------------ rules

    AnswerService.Check check(Caller c, ProofRow p, String action) {
        boolean editor = LibraryAccess.may(c, "PROOF_EDIT", p.bu(), p.productLine(), p.region());
        boolean legal = LibraryAccess.may(c, "PROOF_LEGAL_REVIEW", p.bu(), p.productLine(), p.region());
        String st = p.status();
        LocalDate today = sup.today();
        switch (action) {
            case "send-to-legal" -> {
                if (!editor) {
                    return new AnswerService.Check(ErrorCode.NO_PERMISSION, "Only a content editor sends proof to legal.", null);
                }
                if (!"DRAFT".equals(st) && !"NOT_COVERED".equals(st)) {
                    return new AnswerService.Check(ErrorCode.LIBRARY_STATE, "Only a draft, or proof legal sent back, goes to legal.", null);
                }
                if (p.clientName() != null && p.consent() == null) {
                    return new AnswerService.Check(ErrorCode.VAL_REQ, "Record what the client agreed to before legal reviews it.", "consent");
                }
                if (p.useUntil().isBefore(today)) {
                    return new AnswerService.Check(ErrorCode.LIBRARY_STATE, "The use-until date has passed. Set a new one first.", "useUntil");
                }
                return null;
            }
            case "confirm", "decline" -> {
                if (!legal) {
                    return new AnswerService.Check(ErrorCode.NO_PERMISSION, "Only legal confirms that the consent covers the use.", null);
                }
                if (!"WITH_LEGAL".equals(st)) {
                    return new AnswerService.Check(ErrorCode.LIBRARY_STATE, "Only proof waiting for legal can be confirmed or sent back.", null);
                }
                if ("confirm".equals(action) && p.useUntil().isBefore(today)) {
                    return new AnswerService.Check(ErrorCode.LIBRARY_STATE, "The use-until date has passed, so this proof cannot be confirmed.", null);
                }
                return null;
            }
            case "retire" -> {
                if (!editor) {
                    return new AnswerService.Check(ErrorCode.NO_PERMISSION, "Only a content editor retires proof.", null);
                }
                if ("RETIRED".equals(st)) {
                    return new AnswerService.Check(ErrorCode.LIBRARY_STATE, "This proof is already retired.", null);
                }
                return null;
            }
            default -> {
                return null;
            }
        }
    }

    static AnswerService.Check usable(ProofRow p, LocalDate today) {
        if ("RETIRED".equals(p.status())) {
            return new AnswerService.Check(ErrorCode.PROOF_NOT_USABLE, "This proof is retired.", null);
        }
        if (!"CONFIRMED".equals(p.status())) {
            return new AnswerService.Check(ErrorCode.PROOF_NOT_USABLE, "Legal has not confirmed the client's consent for this proof.", null);
        }
        if (p.useUntil().isBefore(today)) {
            return new AnswerService.Check(ErrorCode.PROOF_NOT_USABLE, "This proof could be used until " + p.useUntil() + ". It has expired.", null);
        }
        return null;
    }

    /** usable, expired, with_legal, draft, not_covered or retired. */
    static String state(ProofRow p, LocalDate today) {
        return switch (p.status()) {
            case "CONFIRMED" -> p.useUntil().isBefore(today) ? "expired" : "usable";
            case "WITH_LEGAL" -> "with_legal";
            case "NOT_COVERED" -> "not_covered";
            case "RETIRED" -> "retired";
            default -> "draft";
        };
    }

    // ------------------------------------------------------------------ views

    Map<String, Object> view(Caller c, ProofRow p) {
        LocalDate today = sup.today();
        Map<String, Object> full = new LinkedHashMap<>();
        full.put("ref", p.ref());
        full.put("kind", p.kind());
        full.put("title", p.title());
        full.put("summary", p.summary());
        if (p.clientName() != null) {
            full.put("client", p.clientName());
        }
        if (p.clientLabel() != null) {
            full.put("clientLabel", p.clientLabel());
        }
        if (p.consent() != null) {
            full.put("consent", p.consent());
        }
        full.put("useUntil", p.useUntil().toString());
        if (p.segment() != null) {
            full.put("segment", p.segment());
        }
        if (p.region() != null) {
            full.put("region", p.region());
        }
        full.put("productLine", p.productLine());
        full.put("status", p.status());
        full.put("state", state(p, today));
        full.put("usable", usable(p, today) == null);
        full.put("owner", person(p.owner()));
        if (p.legalNote() != null) {
            full.put("legalNote", p.legalNote());
        }
        if (p.legalBy() != null) {
            full.put("legalBy", person(p.legalBy()));
            full.put("legalOn", LibrarySupport.day(p.legalAt()));
        }
        if (p.retireReason() != null) {
            full.put("retireReason", p.retireReason());
        }
        full.put("useCount", p.useCount());
        full.put("version", p.version());
        Map<String, FieldAccess> fa = access(c, p);
        Map<String, Object> out = FieldPolicyService.visible(full, fa, STRUCTURAL);
        out.put("access", AnswerService.accessMap(fa));
        Map<String, Object> actions = new LinkedHashMap<>();
        boolean editable = !"RETIRED".equals(p.status()) && LibraryAccess.may(c, "PROOF_EDIT", p.bu(), p.productLine(), p.region());
        actions.put("edit", LibrarySupport.verdict(editable, "RETIRED".equals(p.status()) ? "This proof is retired." : "You can read this proof but not change it."));
        for (String a : List.of("send-to-legal", "confirm", "decline", "retire")) {
            AnswerService.Check ch = check(c, p, a);
            actions.put(a.equals("send-to-legal") ? "sendToLegal" : a, LibrarySupport.verdict(ch == null, ch == null ? null : ch.reason()));
        }
        AnswerService.Check pick = LibraryAccess.may(c, "PROOF_USE", p.bu(), p.productLine(), p.region())
                ? usable(p, today) : new AnswerService.Check(ErrorCode.NO_PERMISSION, "Sales leads pick proof for their pursuits.", null);
        actions.put("pick", LibrarySupport.verdict(pick == null, pick == null ? null : pick.reason()));
        out.put("actions", actions);
        return out;
    }

    private Map<String, Object> createInfo(Caller c) {
        var g = c.grants().stream().filter(x -> x.permissions().contains("PROOF_EDIT") && x.productLine() != null).findFirst();
        if (g.isEmpty()) {
            return map("ok", false, "reason", "You can find proof here but not add it.");
        }
        Set<String> roles = LibraryAccess.rolesOn(c, g.get().buCode(), g.get().productLine(), null);
        return map("ok", true, "productLine", g.get().productLine(),
                "access", AnswerService.accessMap(gate.fields(LibraryAccess.SCREEN_PROOF, RESOURCE, roles, true)),
                "regions", answers.regions());
    }

    // ------------------------------------------------------------------ helpers

    private ProofRow open(Caller c, String ref) {
        ProofRow p = LibrarySupport.orNotFound(dao.proof(ref), () -> "There is no proof " + ref + ".");
        LibraryAccess.require(c, "LIBRARY_READ", p.bu(), p.productLine(), p.region());
        gate.requireScreen(LibraryAccess.SCREEN_PROOF, LibraryAccess.rolesOn(c, p.bu(), p.productLine(), p.region()));
        if (!visible(c, p, sup.today())) {
            throw new ApiException(ErrorCode.NOT_FOUND, "There is no proof " + ref + ".");
        }
        return p;
    }

    /** Editors and legal see every proof of their line; a seller sees only proof they can use today. */
    private static boolean visible(Caller c, ProofRow p, LocalDate today) {
        if (!LibraryAccess.may(c, "LIBRARY_READ", p.bu(), p.productLine(), p.region())) {
            return false;
        }
        return usable(p, today) == null
                || LibraryAccess.may(c, "PROOF_EDIT", p.bu(), p.productLine(), p.region())
                || LibraryAccess.may(c, "PROOF_LEGAL_REVIEW", p.bu(), p.productLine(), p.region());
    }

    private static boolean inView(ProofRow p, String view, LocalDate today) {
        String s = state(p, today);
        return "all".equals(view) ? !"retired".equals(s) : view.equals(s);
    }

    private static boolean matches(ProofRow p, List<String> words) {
        String hay = String.join(" ", p.title(), p.summary(), p.clientName() == null ? "" : p.clientName(),
                p.clientLabel() == null ? "" : p.clientLabel(), p.segment() == null ? "" : p.segment()).toLowerCase(Locale.ROOT);
        return words.stream().allMatch(hay::contains);
    }

    private Map<String, FieldAccess> access(Caller c, ProofRow p) {
        return gate.fields(LibraryAccess.SCREEN_PROOF, RESOURCE, LibraryAccess.rolesOn(c, p.bu(), p.productLine(), p.region()),
                p.owner().id() == c.userId());
    }

    private String region(Object raw) {
        String r = LibrarySupport.text(raw, "region", 40);
        if (r == null) {
            return null;
        }
        if (!dao.scopes("REGION").containsKey(r)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Pick a region from the list, or leave it empty for every region.", "region");
        }
        return r;
    }

    private static void put(Map<String, Object> cols, Map<String, Object> changed, String col, String key, Object from, Object to) {
        if (from == null ? to != null : !from.equals(to)) {
            cols.put(col, to);
            changed.put(key, map("from", from == null ? null : from.toString(), "to", to == null ? null : to.toString()));
        }
    }

    private static void unknown(Set<String> keys) {
        for (String k : keys) {
            if (!WRITABLE.contains(k)) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "Proof has no field " + k + " that can be written.", k);
            }
        }
    }
}
