package com.intellect.dealstudio.library;

import static com.intellect.dealstudio.library.LibrarySupport.map;
import static com.intellect.dealstudio.library.LibrarySupport.person;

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
import com.intellect.dealstudio.library.LibraryDao.BidLine;
import com.intellect.dealstudio.library.LibraryDao.Person;
import com.intellect.dealstudio.library.LibraryDao.PromotionRow;

/**
 * DS-KNW-13, promote good bid answers into the library (SC-D25, journey UJ-D14).
 *
 * <p>Any bid line that was approved or locked with an answer is a candidate. A content editor takes it, writes the
 * question it answers, and the wording is checked for client names: every name we know is found and a scrubbed
 * wording is suggested ("the bank"). Nothing is promoted while a name is left. The promoted answer goes to the product
 * line approver as any new answer does (it is never canonical by the editor's say alone), and the line remembers it
 * was promoted, so the functional lead who wrote it can see which of their answers made the library.</p>
 */
@Service
public class PromotionService {

    static final String RESOURCE = "promotion";
    private static final Set<String> STRUCTURAL = Set.of("bidRef", "bidTitle", "lineRef", "section", "requirement",
            "lineStatus", "origin", "approvedAt", "answerRef", "answerStatus", "promotedOn", "lineOwner", "suggested");
    private static final Set<String> WRITABLE = Set.of("question", "wording", "topic", "kind", "owner", "source", "reviewDate");

    private final LibraryDao dao;
    private final LibraryAccess gate;
    private final LibrarySupport sup;
    private final NameCheck names;
    private final AnswerService answers;

    public PromotionService(LibraryDao dao, LibraryAccess gate, LibrarySupport sup, NameCheck names, AnswerService answers) {
        this.dao = dao;
        this.gate = gate;
        this.sup = sup;
        this.names = names;
        this.answers = answers;
    }

    /** Approved or locked bid answers not yet in the library, with the names they carry and a scrubbed wording. */
    @Transactional(readOnly = true)
    public Map<String, Object> candidates(Caller c, String bidRef) {
        LibraryAccess.requireHeld(c, "LIBRARY_PROMOTE");
        gate.requireScreen(LibraryAccess.SCREEN_PROMOTE, c.roles());
        List<String> known = dao.knownClientNames();
        List<Map<String, Object>> items = new ArrayList<>();
        Map<String, Map<String, Object>> bids = new LinkedHashMap<>();
        for (BidLine l : dao.promotable()) {
            if (!LibraryAccess.may(c, "LIBRARY_PROMOTE", l.bu(), l.productLine(), l.region())) {
                continue;
            }
            Map<String, Object> b = bids.computeIfAbsent(l.bidRef(), k -> map("ref", l.bidRef(), "title", l.bidTitle(), "count", 0));
            b.put("count", (int) b.get("count") + 1);
            if (bidRef != null && !bidRef.isBlank() && !bidRef.strip().equals(l.bidRef())) {
                continue;
            }
            items.add(candidate(c, l, known));
        }
        Map<String, Object> owners = new LinkedHashMap<>();
        Map<String, Object> reviewDates = new LinkedHashMap<>();
        var g = c.grants().stream().filter(x -> x.permissions().contains("LIBRARY_PROMOTE") && x.productLine() != null).findFirst();
        if (g.isPresent()) {
            for (String kind : List.of("STANDARD", "SECURITY")) {
                List<Map<String, Object>> list = new ArrayList<>();
                answers.ownerChoices(kind, g.get().buCode(), g.get().productLine()).forEach((login, name) -> list.add(map("login", login, "name", name)));
                owners.put(kind, list);
                reviewDates.put(kind, sup.today().plusMonths(sup.reviewMonths(g.get().buCode(), kind)).toString());
            }
        }
        return map("items", items, "total", items.size(), "bids", new ArrayList<>(bids.values()), "owners", owners,
                "reviewDates", reviewDates);
    }

    /** What has been promoted: everything in scope for the editors, and their own answers for anyone else. */
    @Transactional(readOnly = true)
    public Map<String, Object> promoted(Caller c) {
        LibraryAccess.requireHeld(c, "LIBRARY_READ");
        gate.requireScreen(LibraryAccess.SCREEN_PROMOTE, c.roles());
        List<Map<String, Object>> items = new ArrayList<>();
        boolean editorAnywhere = LibraryAccess.holds(c, "LIBRARY_PROMOTE");
        for (PromotionRow p : dao.promotions()) {
            if (!LibraryAccess.may(c, "LIBRARY_READ", p.bu(), p.productLine(), null)) {
                continue;
            }
            boolean editor = LibraryAccess.may(c, "LIBRARY_PROMOTE", p.bu(), p.productLine(), null);
            boolean mine = p.lineOwner() != null && p.lineOwner().id() == c.userId();
            if (!editor && !mine) {
                continue;
            }
            items.add(promotedView(c, p));
        }
        return map("items", items, "total", items.size(), "scope", editorAnywhere ? "all" : "mine");
    }

    @Transactional
    public Map<String, Object> promote(Caller c, String idemKey, Map<String, Object> raw) {
        Map<String, Object> body = LibrarySupport.body(raw);
        LibraryAccess.requireHeld(c, "LIBRARY_PROMOTE");
        var replayed = sup.replay(c, idemKey, "promoteAnswer", body);
        if (replayed.isPresent()) {
            return result(c, replayed.get(), true);
        }
        String bidRef = LibrarySupport.required(body.get("bidRef"), "bidRef", 40, "Name the bid.");
        String lineRef = LibrarySupport.required(body.get("lineRef"), "lineRef", 40, "Name the line.");
        BidLine l = LibrarySupport.orNotFound(dao.bidLine(bidRef, lineRef), () -> "There is no line " + lineRef + " on bid " + bidRef + ".");
        LibraryAccess.require(c, "LIBRARY_PROMOTE", l.bu(), l.productLine(), l.region());
        Set<String> roles = LibraryAccess.rolesOn(c, l.bu(), l.productLine(), l.region());
        gate.requireScreen(LibraryAccess.SCREEN_PROMOTE, roles);
        Set<String> keys = new TreeSet<>(body.keySet());
        keys.removeAll(Set.of("bidRef", "lineRef"));
        for (String k : keys) {
            if (!WRITABLE.contains(k)) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "A promotion has no field " + k + " that can be written.", k);
            }
        }
        Map<String, FieldAccess> fa = gate.fields(LibraryAccess.SCREEN_PROMOTE, RESOURCE, roles, false);
        LibraryAccess.requireEdit(c, LibraryAccess.SCREEN_PROMOTE, fa, keys, "bid_line", bidRef + "/" + lineRef, l.bu(), l.productLine());
        if (!"APPROVED".equals(l.status()) && !"LOCKED".equals(l.status())) {
            throw new ApiException(ErrorCode.LIBRARY_STATE, "Only an approved or locked bid answer can be promoted.");
        }
        if (l.answer() == null || l.answer().isBlank()) {
            throw new ApiException(ErrorCode.LIBRARY_STATE, "This line has no answer to promote.");
        }
        if (dao.promoted(l.lineId())) {
            throw new ApiException(ErrorCode.LIBRARY_PROMOTED, "This answer is already in the library.");
        }
        String question = LibrarySupport.required(body.get("question"), "question", 1000, "Write the question this answer answers.");
        String wording = LibrarySupport.required(body.get("wording"), "wording", 8000, "Write the library wording.");
        String topic = LibrarySupport.text(body.get("topic"), "topic", 120);
        if (topic == null) {
            topic = l.sectionName().length() > 120 ? l.sectionName().substring(0, 120) : l.sectionName();
        }
        String kind = LibrarySupport.oneOf(body.get("kind"), "kind", "Pick standard or security.", "STANDARD", "SECURITY");
        if (kind == null) {
            kind = "STANDARD";
        }
        String ownerLogin = LibrarySupport.required(body.get("owner"), "owner", 120, "Pick who owns the answer in the library.");
        Person owner = answers.ownerFor(ownerLogin, kind, l.bu(), l.productLine(), null);
        String[] src = AnswerService.source(body.get("source"));
        if (src[0] == null) {
            src = defaultSource(l);
        }
        LocalDate due = sup.futureDate(body.get("reviewDate"), "reviewDate");
        if (due == null) {
            due = sup.today().plusMonths(sup.reviewMonths(l.bu(), kind));
        }
        List<String> left = names.find(question + "\n" + wording);
        if (!left.isEmpty()) {
            throw new ApiException(ErrorCode.LIBRARY_NAME_FOUND, "The wording still names " + String.join(", ", left)
                    + ". Take the client's name out first.", "wording");
        }
        List<String> removed = names.find(l.answer());
        String ref = dao.insertAnswer(new LibraryDao.NewAnswer(kind, topic, question, wording, "IN_REVIEW", owner.id(),
                src[0], src[1], due, c.userId(), l.bu(), l.productLine(), null), c.login());
        long answerId = dao.answer(ref).orElseThrow().id();
        dao.insertPromotion(l.bidId(), l.lineId(), answerId, l.owner() == null ? null : l.owner().id(), c.userId(),
                sup.stamp(), removed.isEmpty() ? null : String.join("; ", removed), l.bu(), l.productLine(), c.login());
        sup.record(c, "answer.promoted", AnswerService.ENTITY, ref, l.bu(), l.productLine(),
                map("bidRef", bidRef, "lineRef", lineRef, "namesRemoved", removed, "owner", owner.login(), "kind", kind));
        sup.publish("answer.promoted", AnswerService.ENTITY, ref, map("ref", ref, "bidRef", bidRef, "lineRef", lineRef,
                "lineOwner", l.owner() == null ? null : l.owner().login()));
        sup.remember(c, idemKey, "promoteAnswer", body, ref);
        return result(c, ref, false);
    }

    // ------------------------------------------------------------------ views

    private Map<String, Object> result(Caller c, String answerRef, boolean replayed) {
        PromotionRow p = dao.promotions().stream().filter(x -> x.answerRef().equals(answerRef)).findFirst()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no promotion for " + answerRef + "."));
        return map("replayed", replayed, "promotion", promotedView(c, p), "answer", answers.get(c, answerRef));
    }

    private Map<String, Object> candidate(Caller c, BidLine l, List<String> known) {
        Set<String> roles = LibraryAccess.rolesOn(c, l.bu(), l.productLine(), l.region());
        Map<String, FieldAccess> fa = gate.fields(LibraryAccess.SCREEN_PROMOTE, RESOURCE, roles, false);
        List<String> found = NameCheck.find(l.answer(), known);
        String[] src = defaultSource(l);
        Map<String, Object> full = new LinkedHashMap<>();
        full.put("bidRef", l.bidRef());
        full.put("bidTitle", l.bidTitle());
        full.put("lineRef", l.lineRef());
        full.put("section", map("code", l.sectionCode(), "name", l.sectionName()));
        full.put("requirement", l.requirement());
        full.put("lineStatus", l.status());
        full.put("origin", l.origin());
        if (l.approvedAt() != null) {
            full.put("approvedAt", l.approvedAt().toString());
        }
        full.put("lineOwner", person(l.owner()));
        full.put("bidAnswer", l.answer());
        full.put("namesFound", found);
        full.put("suggested", map("wording", NameCheck.scrub(l.answer(), known), "topic", l.sectionName(),
                "kind", l.sectionName().toLowerCase(Locale.ROOT).contains("security") ? "SECURITY" : "STANDARD",
                "source", map("text", src[0], "release", src[1])));
        Map<String, Object> out = FieldPolicyService.visible(full, fa, STRUCTURAL);
        out.put("access", AnswerService.accessMap(fa));
        return out;
    }

    private Map<String, Object> promotedView(Caller c, PromotionRow p) {
        Set<String> roles = LibraryAccess.rolesOn(c, p.bu(), p.productLine(), null);
        Map<String, FieldAccess> fa = gate.fields(LibraryAccess.SCREEN_PROMOTE, RESOURCE, roles, false);
        Map<String, Object> full = new LinkedHashMap<>();
        full.put("bidRef", p.bidRef());
        full.put("bidTitle", p.bidTitle());
        full.put("lineRef", p.lineRef());
        full.put("requirement", p.requirement());
        full.put("lineOwner", person(p.lineOwner()));
        full.put("bidAnswer", p.lineAnswer());
        full.put("namesFound", p.namesRemoved() == null ? List.of() : List.of(p.namesRemoved().split("; ")));
        full.put("answerRef", p.answerRef());
        full.put("answerStatus", p.answerStatus());
        full.put("question", p.question());
        full.put("promotedBy", person(p.promotedBy()));
        full.put("promotedOn", LibrarySupport.day(p.promotedAt()));
        Map<String, Object> out = FieldPolicyService.visible(full, fa, STRUCTURAL);
        out.put("access", AnswerService.accessMap(fa));
        return out;
    }

    private static String[] defaultSource(BidLine l) {
        String where = "Bid " + l.bidRef() + ", line " + l.lineRef() + (l.sourceWhere() == null ? "" : ", from " + l.sourceWhere());
        return new String[] {where.length() > 400 ? where.substring(0, 400) : where, l.sourceRelease()};
    }
}
