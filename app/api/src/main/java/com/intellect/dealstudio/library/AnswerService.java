package com.intellect.dealstudio.library;

import static com.intellect.dealstudio.library.LibrarySupport.map;
import static com.intellect.dealstudio.library.LibrarySupport.person;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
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
import com.intellect.dealstudio.library.LibraryDao.AnswerRow;
import com.intellect.dealstudio.library.LibraryDao.Person;

/**
 * DS-KNW-06, the answer and security library (SC-B08, journeys UJ-B06 and UJ-B14).
 *
 * <p>An answer is written as a draft by a content editor (standard answers) or the technical lead (security answers),
 * sent for approval, and approved as canonical by the product line approver (EV-KNW-06 answer.approved). Each answer
 * has an owner, a source and a review date. Once the business date passes the review date the answer is stale: it
 * shows as stale everywhere and cannot be used in a bid until its owner marks it reviewed (EV-KNW-07). Changing the
 * wording or the source of an approved answer takes its approval away, as a changed bid line loses its sign-off (D4).</p>
 *
 * <p>Security answers belong to their owner: only the owner, who holds the technical lead role, changes their
 * wording, source or review date. A content editor still sees them, reassigns the owner and retires nothing of theirs.</p>
 */
@Service
public class AnswerService {

    static final String RESOURCE = "answer";
    static final String ENTITY = "library_answer";
    /** The policy fields of an answer, in the order the screen shows them. */
    static final List<String> FIELDS = List.of("topic", "question", "answerText", "kind", "region", "owner", "source",
            "reviewDate", "approvalNote");
    /** Wording and source: the owner's alone on a security answer; a change takes the approval away. */
    static final Set<String> CONTENT = Set.of("topic", "question", "answerText", "source");
    private static final Set<String> STRUCTURAL = Set.of("ref", "status", "stale", "version", "access", "actions",
            "useCount", "productLine", "reviewedOn", "reviewedBy", "submittedBy", "approvedBy", "approvedOn",
            "retireReason", "promotedFrom", "score", "usable");
    /** Kind is listed so a write to it is refused as read-only: the kind follows who writes the answer. */
    private static final Set<String> WRITABLE = Set.of("topic", "question", "answerText", "kind", "region", "owner",
            "source", "reviewDate");

    private final LibraryDao dao;
    private final LibraryAccess gate;
    private final LibrarySupport sup;
    private final AnswerSearch search;
    private final NameCheck names;

    public AnswerService(LibraryDao dao, LibraryAccess gate, LibrarySupport sup, AnswerSearch search, NameCheck names) {
        this.dao = dao;
        this.gate = gate;
        this.sup = sup;
        this.search = search;
        this.names = names;
    }

    // ================================================================== reading

    /** The library list: search, status and kind filters, the counts for the filter chips, and what may be created. */
    @Transactional(readOnly = true)
    public Map<String, Object> list(Caller c, String q, String status, String kind) {
        LibraryAccess.requireHeld(c, "LIBRARY_READ");
        gate.requireScreen(LibraryAccess.SCREEN_ANSWERS, c.roles());
        String view = status == null || status.isBlank() ? "all" : status.strip().toLowerCase(java.util.Locale.ROOT);
        if (!Set.of("all", "current", "stale", "in_review", "draft", "retired", "mine").contains(view)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Filter by all, current, stale, in_review, draft, retired or mine.", "status");
        }
        String k = kind == null || kind.isBlank() ? null
                : LibrarySupport.oneOf(kind, "kind", "Filter by standard or security answers.", "STANDARD", "SECURITY");
        List<String> words = search.words(q, AnswerSearch.Mode.ALL);
        LocalDate today = sup.today();
        List<AnswerRow> seen = new ArrayList<>();
        for (AnswerRow a : dao.answers(search.condition(q, AnswerSearch.Mode.ALL))) {
            if (visible(c, a) && (k == null || k.equals(a.kind()))) {
                seen.add(a);
            }
        }
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (String v : List.of("all", "current", "stale", "in_review", "draft", "retired", "mine")) {
            counts.put(v, (int) seen.stream().filter(a -> inView(c, a, v, today)).count());
        }
        List<AnswerRow> rows = new ArrayList<>(seen.stream().filter(a -> inView(c, a, view, today)).toList());
        if (!words.isEmpty()) {
            rows.sort(Comparator.comparingInt((AnswerRow a) -> -search.score(words, a.topic(), a.question(), a.answerText()))
                    .thenComparing(AnswerRow::topic).thenComparing(AnswerRow::question));
        }
        List<Map<String, Object>> items = new ArrayList<>();
        rows.forEach(a -> items.add(view(c, a)));
        return map("items", items, "total", items.size(), "counts", counts, "create", createInfo(c));
    }

    @Transactional(readOnly = true)
    public Map<String, Object> get(Caller c, String ref) {
        AnswerRow a = open(c, ref);
        return view(c, a);
    }

    /**
     * The workbench's lookup (for its source panel): approved answers that match a query or one requirement line,
     * best first. Stale answers are listed, marked, and not usable.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> find(Caller c, String q, String bidRef, String lineRef, String kind, Integer limit) {
        LibraryAccess.requireHeld(c, "LIBRARY_READ");
        gate.requireAnyScreen(List.of(LibraryAccess.SCREEN_ANSWERS, LibraryAccess.SCREEN_WORKBENCH), c.roles());
        String query = q;
        String productLine = null;
        if (bidRef != null && !bidRef.isBlank()) {
            if (lineRef == null || lineRef.isBlank()) {
                throw new ApiException(ErrorCode.VAL_REQ, "Name the line as well as the bid.", "lineRef");
            }
            LibraryDao.BidLine line = LibrarySupport.orNotFound(dao.bidLine(bidRef.strip(), lineRef.strip()),
                    () -> "There is no line " + lineRef + " on bid " + bidRef + ".");
            LibraryAccess.require(c, "LIBRARY_READ", line.bu(), line.productLine(), line.region());
            productLine = line.productLine();
            if (query == null || query.isBlank()) {
                query = line.requirement();
            }
        }
        if (query == null || query.isBlank()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Type what to look for, or name a bid line.", "q");
        }
        String k = kind == null || kind.isBlank() ? null
                : LibrarySupport.oneOf(kind, "kind", "Look for standard or security answers.", "STANDARD", "SECURITY");
        int max = limit == null ? 5 : limit;
        if (max < 1 || max > 20) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Ask for between 1 and 20 answers.", "limit");
        }
        List<String> words = search.words(query, AnswerSearch.Mode.ANY);
        LocalDate today = sup.today();
        List<Object[]> scored = new ArrayList<>();
        for (AnswerRow a : dao.answers(search.condition(query, AnswerSearch.Mode.ANY))) {
            if (!"APPROVED".equals(a.status()) || (k != null && !k.equals(a.kind()))
                    || (productLine != null && !productLine.equals(a.productLine()))
                    || !LibraryAccess.may(c, "LIBRARY_READ", a.bu(), a.productLine(), a.region())) {
                continue;
            }
            int s = search.score(words, a.topic(), a.question(), a.answerText());
            if (s > 0) {
                scored.add(new Object[] {a, s});
            }
        }
        scored.sort(Comparator.comparingInt((Object[] o) -> -(int) o[1])
                .thenComparing(o -> isStale((AnswerRow) o[0], today) ? 1 : 0)
                .thenComparingInt(o -> -((AnswerRow) o[0]).useCount())
                .thenComparing(o -> ((AnswerRow) o[0]).ref()));
        List<Map<String, Object>> items = new ArrayList<>();
        for (Object[] o : scored.subList(0, Math.min(max, scored.size()))) {
            AnswerRow a = (AnswerRow) o[0];
            Check use = checkUse(c, a);
            items.add(map("ref", a.ref(), "kind", a.kind(), "topic", a.topic(), "question", a.question(),
                    "answerText", a.answerText(), "owner", person(a.owner()), "source", source(a),
                    "reviewDate", a.reviewDue().toString(), "stale", isStale(a, today), "score", o[1],
                    "usable", use == null ? LibrarySupport.verdict(true, null) : LibrarySupport.verdict(false, use.reason()),
                    "version", a.version()));
        }
        // The words show what was searched for. When the search came from a bid line they are the line's own requirement,
        // which a library reader on another bid's team must not read, so we leave them out (code review 9 Dec 2026).
        return map("items", items, "words", q == null || q.isBlank() ? null : words);
    }

    // ================================================================== writing

    @Transactional
    public Map<String, Object> create(Caller c, String idemKey, Map<String, Object> raw) {
        Map<String, Object> body = LibrarySupport.body(raw);
        LibraryAccess.requireHeld(c, "LIBRARY_ANSWER_EDIT");
        var replayed = sup.replay(c, idemKey, "createAnswer", body);
        if (replayed.isPresent()) {
            return map("replayed", true, "answer", view(c, open(c, replayed.get())));
        }
        String pl = LibrarySupport.text(body.get("productLine"), "productLine", 60);
        if (pl == null) {
            pl = c.grants().stream().filter(g -> g.permissions().contains("LIBRARY_ANSWER_EDIT") && g.productLine() != null)
                    .map(com.intellect.dealstudio.iam.Grant::productLine).findFirst()
                    .orElseThrow(() -> new ApiException(ErrorCode.VAL_REQ, "Pick the product line the answer belongs to.", "productLine"));
        }
        String bu = dao.productLineBus().get(pl);
        if (bu == null) {
            throw new ApiException(ErrorCode.VAL_RANGE, "There is no product line " + pl + ".", "productLine");
        }
        String region = region(body.get("region"));
        LibraryAccess.require(c, "LIBRARY_ANSWER_EDIT", bu, pl, region);
        Set<String> roles = LibraryAccess.rolesOn(c, bu, pl, region);
        gate.requireScreen(LibraryAccess.SCREEN_ANSWERS, roles);
        // The kind follows who writes it: the technical lead writes security answers, a content editor standard ones.
        String kind = roles.contains("CED") ? "STANDARD" : "SECURITY";
        String ownerLogin = LibrarySupport.text(body.get("owner"), "owner", 120);
        Person owner = ownerLogin == null ? me(c) : ownerFor(ownerLogin, kind, bu, pl, region);
        Map<String, FieldAccess> fa = access(roles, kind, owner.id() == c.userId());
        Set<String> keys = new TreeSet<>(body.keySet());
        keys.remove("productLine");
        unknown(keys);
        if (ownerLogin == null) {
            keys.remove("owner");
        }
        LibraryAccess.requireEdit(c, LibraryAccess.SCREEN_ANSWERS, fa, keys, ENTITY, "new", bu, pl);
        if ("SECURITY".equals(kind) && owner.id() != c.userId()) {
            throw new ApiException(ErrorCode.LIBRARY_OWNER, "A security answer is written by its owner. Make yourself the owner.", "owner");
        }
        String topic = LibrarySupport.required(body.get("topic"), "topic", 120, "Give the answer a topic, for example Client onboarding.");
        String question = LibrarySupport.required(body.get("question"), "question", 1000, "Write the question this answer answers.");
        String answerText = LibrarySupport.required(body.get("answerText"), "answerText", 8000, "Write the answer.");
        String[] src = source(body.get("source"));
        LocalDate due = sup.futureDate(body.get("reviewDate"), "reviewDate");
        if (due == null) {
            due = sup.today().plusMonths(sup.reviewMonths(bu, kind));
        }
        String ref = dao.insertAnswer(new LibraryDao.NewAnswer(kind, topic, question, answerText, "DRAFT", owner.id(),
                src[0], src[1], due, null, bu, pl, region), c.login());
        sup.record(c, "answer.created", ENTITY, ref, bu, pl, map("kind", kind, "owner", owner.login()));
        sup.publish("answer.created", ENTITY, ref, map("ref", ref, "kind", kind, "productLine", pl));
        sup.remember(c, idemKey, "createAnswer", body, ref);
        return map("replayed", false, "answer", view(c, open(c, ref)));
    }

    @Transactional
    public Map<String, Object> update(Caller c, String ref, Long ifMatch, Map<String, Object> raw) {
        Map<String, Object> body = new LinkedHashMap<>(LibrarySupport.body(raw));
        Object bodyVersion = body.remove("version");
        AnswerRow a = open(c, ref);
        LibraryAccess.require(c, "LIBRARY_ANSWER_EDIT", a.bu(), a.productLine(), a.region());
        LibrarySupport.requireVersion(ifMatch != null ? ifMatch : asLong(bodyVersion), a.version(), "answer");
        Set<String> keys = new TreeSet<>(body.keySet());
        unknown(keys);
        Map<String, FieldAccess> fa = access(c, a);
        LibraryAccess.requireEdit(c, LibraryAccess.SCREEN_ANSWERS, fa, keys, ENTITY, ref, a.bu(), a.productLine());
        if ("RETIRED".equals(a.status())) {
            throw new ApiException(ErrorCode.LIBRARY_STATE, "This answer is retired. It can no longer change.");
        }
        if (keys.contains("reviewDate") && "APPROVED".equals(a.status())) {
            throw new ApiException(ErrorCode.LIBRARY_STATE,
                    "Mark the answer as reviewed to move the review date of an approved answer.", "reviewDate");
        }
        Map<String, Object> cols = new LinkedHashMap<>();
        Map<String, Object> changed = new LinkedHashMap<>();
        if (keys.contains("topic")) {
            put(cols, changed, "TOPIC", "topic", a.topic(),
                    LibrarySupport.required(body.get("topic"), "topic", 120, "Give the answer a topic."));
        }
        if (keys.contains("question")) {
            put(cols, changed, "QUESTION", "question", a.question(),
                    LibrarySupport.required(body.get("question"), "question", 1000, "Write the question this answer answers."));
        }
        if (keys.contains("answerText")) {
            put(cols, changed, "ANSWER_TEXT", "answerText", a.answerText(),
                    LibrarySupport.required(body.get("answerText"), "answerText", 8000, "Write the answer."));
        }
        if (keys.contains("source")) {
            String[] s = source(body.get("source"));
            put(cols, changed, "SOURCE_TEXT", "source", a.sourceText(), s[0]);
            put(cols, changed, "SOURCE_RELEASE", "sourceRelease", a.sourceRelease(), s[1]);
        }
        if (keys.contains("region")) {
            String r = region(body.get("region"));
            if (r != null && !LibraryAccess.may(c, "LIBRARY_ANSWER_EDIT", a.bu(), a.productLine(), r)) {
                throw new ApiException(ErrorCode.OUT_OF_SCOPE, "That region is outside the scope your roles cover.", "region");
            }
            put(cols, changed, "REGION_CODE", "region", a.region(), r);
        }
        if (keys.contains("owner")) {
            String login = LibrarySupport.required(body.get("owner"), "owner", 120, "Pick the answer's owner.");
            Person p = ownerFor(login, a.kind(), a.bu(), a.productLine(), a.region());
            if (p.id() != a.owner().id()) {
                cols.put("OWNER_ID", p.id());
                changed.put("owner", map("from", a.owner().login(), "to", p.login()));
            }
        }
        if (keys.contains("reviewDate")) {
            LocalDate d = sup.futureDate(body.get("reviewDate"), "reviewDate");
            if (d == null) {
                throw new ApiException(ErrorCode.VAL_REQ, "Pick a review date.", "reviewDate");
            }
            if (!d.equals(a.reviewDue())) {
                cols.put("REVIEW_DUE", d);
                changed.put("reviewDate", map("from", a.reviewDue().toString(), "to", d.toString()));
            }
        }
        if (cols.isEmpty()) {
            return view(c, a);
        }
        boolean contentChanged = changed.keySet().stream().anyMatch(k -> CONTENT.contains(k) || "sourceRelease".equals(k));
        boolean approvalLost = contentChanged && ("APPROVED".equals(a.status()) || "IN_REVIEW".equals(a.status()));
        if (approvalLost) {
            cols.put("STATUS", "DRAFT");
            cols.put("APPROVED_BY", null);
            cols.put("APPROVED_AT", null);
            cols.put("SUBMITTED_BY", null);
        }
        LibrarySupport.stale(dao.updateAnswer(a.id(), a.version(), cols, c.login()), "answer");
        sup.record(c, "answer.updated", ENTITY, ref, a.bu(), a.productLine(), map("changed", changed,
                "approvalLost", approvalLost));
        sup.publish("answer.changed", ENTITY, ref, map("ref", ref, "fields", new TreeSet<>(changed.keySet()),
                "approvalLost", approvalLost));
        return view(c, open(c, ref));
    }

    /** submit, approve, return, review, retire: each refuses with the reason the screen shows beside the button. */
    @Transactional
    public Map<String, Object> act(Caller c, String ref, String action, Long ifMatch, Map<String, Object> raw) {
        Map<String, Object> body = LibrarySupport.body(raw);
        AnswerRow a = open(c, ref);
        if (!Set.of("submit", "approve", "return", "review", "retire").contains(action)) {
            throw new ApiException(ErrorCode.NOT_FOUND, "There is nothing at this address.");
        }
        Check refused = check(c, a, action);
        if (refused != null) {
            throw new ApiException(refused.code(), refused.reason(), refused.field());
        }
        LibrarySupport.requireVersion(ifMatch != null ? ifMatch : asLong(body.get("version")), a.version(), "answer");
        Map<String, Object> cols = new LinkedHashMap<>();
        // Decisions are dated on the business date, as review dates are, so a demo reads the same every time.
        Instant now = sup.stamp();
        String event;
        Map<String, Object> detail = new LinkedHashMap<>();
        switch (action) {
            case "submit" -> {
                requireNoNames(a.question() + "\n" + a.answerText());
                cols.put("STATUS", "IN_REVIEW");
                cols.put("SUBMITTED_BY", c.userId());
                cols.put("APPROVAL_NOTE", null);
                event = "answer.submitted";
            }
            case "approve" -> {
                Map<String, FieldAccess> fa = access(c, a);
                String note = LibrarySupport.text(body.get("note"), "approvalNote", 2000);
                if (note != null) {
                    LibraryAccess.requireEdit(c, LibraryAccess.SCREEN_ANSWERS, fa, Set.of("approvalNote"), ENTITY, ref, a.bu(), a.productLine());
                }
                requireNoNames(a.question() + "\n" + a.answerText());
                cols.put("STATUS", "APPROVED");
                cols.put("APPROVED_BY", c.userId());
                cols.put("APPROVED_AT", now);
                cols.put("APPROVAL_NOTE", note);
                LocalDate today = sup.today();
                if (!a.reviewDue().isAfter(today)) {
                    LocalDate due = today.plusMonths(sup.reviewMonths(a.bu(), a.kind()));
                    cols.put("REVIEW_DUE", due);
                    detail.put("reviewDate", due.toString());
                }
                event = "answer.approved";
            }
            case "return" -> {
                Map<String, FieldAccess> fa = access(c, a);
                LibraryAccess.requireEdit(c, LibraryAccess.SCREEN_ANSWERS, fa, Set.of("approvalNote"), ENTITY, ref, a.bu(), a.productLine());
                String note = LibrarySupport.required(body.get("note"), "approvalNote", 2000,
                        "Say what needs to change. The owner sees your note.");
                cols.put("STATUS", "DRAFT");
                cols.put("APPROVAL_NOTE", note);
                cols.put("SUBMITTED_BY", null);
                detail.put("note", note);
                event = "answer.returned";
            }
            case "review" -> {
                LocalDate due = sup.futureDate(body.get("reviewDate"), "reviewDate");
                if (due == null) {
                    due = sup.today().plusMonths(sup.reviewMonths(a.bu(), a.kind()));
                }
                cols.put("REVIEW_DUE", due);
                cols.put("LAST_REVIEWED_BY", c.userId());
                cols.put("LAST_REVIEWED_AT", now);
                detail.put("reviewDate", due.toString());
                detail.put("wasStale", isStale(a, sup.today()));
                event = "answer.reviewed";
            }
            default -> {
                String reason = LibrarySupport.required(body.get("reason"), "retireReason", 2000,
                        "Say why the answer is retired, for example what replaces it.");
                cols.put("STATUS", "RETIRED");
                cols.put("RETIRE_REASON", reason);
                detail.put("reason", reason);
                event = "answer.retired";
            }
        }
        LibrarySupport.stale(dao.updateAnswer(a.id(), a.version(), cols, c.login()), "answer");
        sup.record(c, event, ENTITY, ref, a.bu(), a.productLine(), detail);
        Map<String, Object> payload = map("ref", ref, "kind", a.kind(), "productLine", a.productLine());
        payload.putAll(detail);
        sup.publish(event, ENTITY, ref, payload);
        return view(c, open(c, ref));
    }

    /**
     * The workbench takes a library answer into a bid line. Refused for an answer that is not approved, or is stale
     * (unless the business unit turned that rule off). The wording comes back; the workbench writes it to its line.
     */
    @Transactional
    public Map<String, Object> use(Caller c, String ref, Map<String, Object> raw) {
        Map<String, Object> body = LibrarySupport.body(raw);
        AnswerRow a = LibrarySupport.orNotFound(dao.answer(ref), () -> "There is no answer " + ref + ".");
        LibraryAccess.require(c, "LIBRARY_READ", a.bu(), a.productLine(), a.region());
        gate.requireAnyScreen(List.of(LibraryAccess.SCREEN_ANSWERS, LibraryAccess.SCREEN_WORKBENCH),
                LibraryAccess.rolesOn(c, a.bu(), a.productLine(), a.region()));
        if (!visible(c, a)) {
            throw new ApiException(ErrorCode.NOT_FOUND, "There is no answer " + ref + ".");
        }
        Check refused = checkUse(c, a);
        if (refused != null) {
            throw new ApiException(refused.code(), refused.reason());
        }
        String bidRef = LibrarySupport.text(body.get("bidRef"), "bidRef", 40);
        String lineRef = LibrarySupport.text(body.get("lineRef"), "lineRef", 40);
        // A named bid line must exist, so the audit and the event never record a line that is not there; the use is
        // stamped on the business date like every other library decision (code review 9 Dec 2026).
        if (bidRef != null || lineRef != null) {
            if (bidRef == null || lineRef == null) {
                throw new ApiException(ErrorCode.VAL_REQ, "Name the bid and the line together.", bidRef == null ? "bidRef" : "lineRef");
            }
            LibrarySupport.orNotFound(dao.bidLine(bidRef, lineRef), () -> "There is no line " + lineRef + " on bid " + bidRef + ".");
        }
        dao.countUse(a.id(), sup.stamp());
        sup.record(c, "answer.used", ENTITY, ref, a.bu(), a.productLine(), map("bidRef", bidRef, "lineRef", lineRef));
        sup.publish("answer.used", ENTITY, ref, map("ref", ref, "bidRef", bidRef, "lineRef", lineRef));
        return map("ref", a.ref(), "question", a.question(), "answerText", a.answerText(), "source", source(a),
                "reviewDate", a.reviewDue().toString(), "useCount", a.useCount() + 1);
    }

    // ================================================================== the rules

    record Check(ErrorCode code, String reason, String field) {
    }

    /** Null when the person may take the action now; otherwise the code and the reason, in the screen's words. */
    Check check(Caller c, AnswerRow a, String action) {
        boolean editor = LibraryAccess.may(c, "LIBRARY_ANSWER_EDIT", a.bu(), a.productLine(), a.region());
        boolean approver = LibraryAccess.may(c, "LIBRARY_APPROVE", a.bu(), a.productLine(), a.region());
        boolean owner = a.owner().id() == c.userId();
        boolean security = "SECURITY".equals(a.kind());
        String st = a.status();
        switch (action) {
            case "submit" -> {
                if (!editor) {
                    return new Check(ErrorCode.NO_PERMISSION, "Only the answer's editors send it for approval.", null);
                }
                if (security && !owner) {
                    return new Check(ErrorCode.LIBRARY_OWNER, "Only " + a.owner().name() + ", the owner, sends a security answer for approval.", null);
                }
                if (!"DRAFT".equals(st)) {
                    return new Check(ErrorCode.LIBRARY_STATE, "Only a draft can be sent for approval.", null);
                }
                if (a.sourceText() == null) {
                    return new Check(ErrorCode.VAL_REQ, "Add the source before sending it for approval.", "source");
                }
                return null;
            }
            case "approve", "return" -> {
                if (!approver) {
                    return new Check(ErrorCode.NO_PERMISSION, "Only the product line approver approves or returns answers.", null);
                }
                if (!"IN_REVIEW".equals(st)) {
                    return new Check(ErrorCode.LIBRARY_STATE, "Only an answer waiting for approval can be approved or returned.", null);
                }
                if (owner) {
                    return new Check(ErrorCode.FOUR_EYES, "You own this answer, so someone else approves it.", null);
                }
                // Four eyes covers whoever sent it as well as the owner, so nobody makes an answer canonical alone, for
                // example by promoting a bid answer for another owner and then approving it (code review 9 Dec 2026).
                if (a.submittedBy() != null && a.submittedBy().id() == c.userId()) {
                    return new Check(ErrorCode.FOUR_EYES, "You sent this answer for approval, so someone else approves it.", null);
                }
                return null;
            }
            case "review" -> {
                if (!editor) {
                    return new Check(ErrorCode.NO_PERMISSION, "Only the answer's owner or a content editor reviews it.", null);
                }
                if (security ? !owner : !(owner || LibraryAccess.rolesOn(c, a.bu(), a.productLine(), a.region()).contains("CED"))) {
                    return new Check(ErrorCode.LIBRARY_OWNER, "Only " + a.owner().name() + ", the owner, reviews this answer.", null);
                }
                if (!"APPROVED".equals(st)) {
                    return new Check(ErrorCode.LIBRARY_STATE, "Only an approved answer is reviewed. A draft goes for approval instead.", null);
                }
                return null;
            }
            case "retire" -> {
                if (!editor) {
                    return new Check(ErrorCode.NO_PERMISSION, "Only the answer's editors retire it.", null);
                }
                if (security && !owner) {
                    return new Check(ErrorCode.LIBRARY_OWNER, "Only " + a.owner().name() + ", the owner, retires a security answer.", null);
                }
                if ("RETIRED".equals(st)) {
                    return new Check(ErrorCode.LIBRARY_STATE, "This answer is already retired.", null);
                }
                return null;
            }
            default -> {
                return null;
            }
        }
    }

    Check checkUse(Caller c, AnswerRow a) {
        if (!"APPROVED".equals(a.status())) {
            return new Check(ErrorCode.LIBRARY_STATE, "Only an approved answer can be used in a bid.", null);
        }
        if (isStale(a, sup.today()) && sup.staleBlocksUse(a.bu())) {
            return new Check(ErrorCode.LIBRARY_STALE, "This answer was due for review on " + a.reviewDue()
                    + ". Ask " + a.owner().name() + " to review it before it is used.", null);
        }
        return null;
    }

    private void requireNoNames(String text) {
        List<String> found = names.find(text);
        if (!found.isEmpty()) {
            throw new ApiException(ErrorCode.LIBRARY_NAME_FOUND, "The answer names " + String.join(", ", found)
                    + ". Take the client's name out first.", "answerText");
        }
    }

    // ================================================================== views

    Map<String, Object> view(Caller c, AnswerRow a) {
        LocalDate today = sup.today();
        Map<String, Object> full = new LinkedHashMap<>();
        full.put("ref", a.ref());
        full.put("kind", a.kind());
        full.put("topic", a.topic());
        full.put("question", a.question());
        full.put("answerText", a.answerText());
        full.put("status", a.status());
        full.put("stale", "APPROVED".equals(a.status()) && isStale(a, today));
        full.put("owner", person(a.owner()));
        full.put("source", source(a));
        full.put("reviewDate", a.reviewDue().toString());
        if (a.region() != null) {
            full.put("region", a.region());
        }
        full.put("productLine", a.productLine());
        if (a.lastReviewedAt() != null) {
            full.put("reviewedOn", LibrarySupport.day(a.lastReviewedAt()));
            full.put("reviewedBy", person(a.lastReviewedBy()));
        }
        if (a.submittedBy() != null) {
            full.put("submittedBy", person(a.submittedBy()));
        }
        if (a.approvedBy() != null) {
            full.put("approvedBy", person(a.approvedBy()));
            full.put("approvedOn", LibrarySupport.day(a.approvedAt()));
        }
        if (a.approvalNote() != null) {
            full.put("approvalNote", a.approvalNote());
        }
        if (a.retireReason() != null) {
            full.put("retireReason", a.retireReason());
        }
        full.put("useCount", a.useCount());
        if (a.promotedBidRef() != null) {
            full.put("promotedFrom", map("bidRef", a.promotedBidRef(), "lineRef", a.promotedLineRef()));
        }
        full.put("version", a.version());
        Map<String, FieldAccess> fa = access(c, a);
        Map<String, Object> out = FieldPolicyService.visible(full, fa, STRUCTURAL);
        out.put("access", accessMap(fa));
        Map<String, Object> actions = new LinkedHashMap<>();
        boolean editable = !"RETIRED".equals(a.status()) && fa.values().stream().anyMatch(v -> v == FieldAccess.EDIT)
                && LibraryAccess.may(c, "LIBRARY_ANSWER_EDIT", a.bu(), a.productLine(), a.region());
        actions.put("edit", LibrarySupport.verdict(editable, "RETIRED".equals(a.status())
                ? "This answer is retired." : "You can read this answer but not change it."));
        for (String act : List.of("submit", "approve", "return", "review", "retire")) {
            Check ch = check(c, a, act);
            actions.put(act, LibrarySupport.verdict(ch == null, ch == null ? null : ch.reason()));
        }
        Check use = checkUse(c, a);
        actions.put("use", LibrarySupport.verdict(use == null, use == null ? null : use.reason()));
        out.put("actions", actions);
        return out;
    }

    /** What a new answer form offers this person: the fields they fill, the kind they write and the owners to pick. */
    private Map<String, Object> createInfo(Caller c) {
        if (!LibraryAccess.holds(c, "LIBRARY_ANSWER_EDIT")) {
            return map("ok", false, "reason", "You can find answers here but not add them.");
        }
        var g = c.grants().stream().filter(x -> x.permissions().contains("LIBRARY_ANSWER_EDIT") && x.productLine() != null).findFirst();
        if (g.isEmpty()) {
            return map("ok", false, "reason", "Your editing role is not held at a product line.");
        }
        String pl = g.get().productLine();
        String bu = g.get().buCode();
        Set<String> roles = LibraryAccess.rolesOn(c, bu, pl, null);
        String kind = roles.contains("CED") ? "STANDARD" : "SECURITY";
        Map<String, FieldAccess> fa = access(roles, kind, true);
        List<Map<String, Object>> owners = new ArrayList<>();
        for (Map.Entry<String, String> e : ownerChoices(kind, bu, pl).entrySet()) {
            owners.add(map("login", e.getKey(), "name", e.getValue()));
        }
        return map("ok", true, "productLine", pl, "kind", kind, "access", accessMap(fa), "owners", owners,
                "reviewDate", sup.today().plusMonths(sup.reviewMonths(bu, kind)).toString(),
                "regions", regions());
    }

    List<Map<String, Object>> regions() {
        List<Map<String, Object>> out = new ArrayList<>();
        dao.scopes("REGION").forEach((code, name) -> out.add(map("code", code, "name", name)));
        return out;
    }

    // ================================================================== helpers

    private AnswerRow open(Caller c, String ref) {
        AnswerRow a = LibrarySupport.orNotFound(dao.answer(ref), () -> "There is no answer " + ref + ".");
        LibraryAccess.require(c, "LIBRARY_READ", a.bu(), a.productLine(), a.region());
        gate.requireScreen(LibraryAccess.SCREEN_ANSWERS, LibraryAccess.rolesOn(c, a.bu(), a.productLine(), a.region()));
        if (!visible(c, a)) {
            throw new ApiException(ErrorCode.NOT_FOUND, "There is no answer " + ref + ".");
        }
        return a;
    }

    /** Editors and approvers see every answer of their line; everyone else sees approved answers only. */
    private static boolean visible(Caller c, AnswerRow a) {
        if (!LibraryAccess.may(c, "LIBRARY_READ", a.bu(), a.productLine(), a.region())) {
            return false;
        }
        return "APPROVED".equals(a.status())
                || LibraryAccess.may(c, "LIBRARY_ANSWER_EDIT", a.bu(), a.productLine(), a.region())
                || LibraryAccess.may(c, "LIBRARY_APPROVE", a.bu(), a.productLine(), a.region());
    }

    private static boolean inView(Caller c, AnswerRow a, String view, LocalDate today) {
        boolean stale = "APPROVED".equals(a.status()) && isStale(a, today);
        return switch (view) {
            case "current" -> "APPROVED".equals(a.status()) && !stale;
            case "stale" -> stale;
            case "in_review" -> "IN_REVIEW".equals(a.status());
            case "draft" -> "DRAFT".equals(a.status());
            case "retired" -> "RETIRED".equals(a.status());
            case "mine" -> a.owner().id() == c.userId() && !"RETIRED".equals(a.status());
            default -> !"RETIRED".equals(a.status());
        };
    }

    static boolean isStale(AnswerRow a, LocalDate today) {
        return a.reviewDue().isBefore(today);
    }

    private Map<String, FieldAccess> access(Caller c, AnswerRow a) {
        return access(LibraryAccess.rolesOn(c, a.bu(), a.productLine(), a.region()), a.kind(), a.owner().id() == c.userId());
    }

    /** The field policy, then the library's own rule: a security answer's wording and source are its owner's. */
    private Map<String, FieldAccess> access(Set<String> roles, String kind, boolean owner) {
        Map<String, FieldAccess> fa = new LinkedHashMap<>(gate.fields(LibraryAccess.SCREEN_ANSWERS, RESOURCE, roles, owner));
        if ("SECURITY".equals(kind) && !owner) {
            for (String k : List.of("topic", "question", "answerText", "source", "reviewDate")) {
                fa.computeIfPresent(k, (key, v) -> v == FieldAccess.EDIT ? FieldAccess.READ : v);
            }
            // Only a content editor hands a security answer to another technical lead. A technical lead who does not
            // own it cannot make it theirs and then rewrite it (code review 9 Dec 2026).
            if (!roles.contains("CED")) {
                fa.computeIfPresent("owner", (key, v) -> v == FieldAccess.EDIT ? FieldAccess.READ : v);
            }
        }
        return fa;
    }

    static Map<String, String> accessMap(Map<String, FieldAccess> fa) {
        Map<String, String> out = new LinkedHashMap<>();
        fa.forEach((k, v) -> out.put(k, v == FieldAccess.EDIT ? "edit" : "read"));
        return out;
    }

    private static Map<String, Object> source(AnswerRow a) {
        return a.sourceText() == null ? null : map("text", a.sourceText(), "release", a.sourceRelease());
    }

    /** The source as text, or as {text, release}. */
    static String[] source(Object raw) {
        if (raw == null) {
            return new String[] {null, null};
        }
        if (raw instanceof Map<?, ?> m) {
            return new String[] {LibrarySupport.text(m.get("text"), "source", 400), LibrarySupport.text(m.get("release"), "source", 20)};
        }
        return new String[] {LibrarySupport.text(raw, "source", 400), null};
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

    private Person me(Caller c) {
        return new Person(c.userId(), c.login(), c.displayName());
    }

    /** Owners: a security answer's owner holds the technical lead role; a standard answer's a content editor role. */
    Person ownerFor(String login, String kind, String bu, String pl, String region) {
        Map<String, String> choices = ownerChoices(kind, bu, pl);
        if (!choices.containsKey(login)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "SECURITY".equals(kind)
                    ? "A security answer's owner must be a technical lead on this product line."
                    : "An answer's owner must be a content editor on this product line.", "owner");
        }
        return dao.person(login).orElseThrow(() -> new ApiException(ErrorCode.VAL_RANGE, "There is no active person " + login + ".", "owner"));
    }

    Map<String, String> ownerChoices(String kind, String bu, String pl) {
        String role = "SECURITY".equals(kind) ? "TEC" : "CED";
        Map<String, String> out = new LinkedHashMap<>();
        for (LibraryDao.Holder h : dao.holders(List.of(role))) {
            if ((h.bu() == null || h.bu().equals(bu)) && (h.productLine() == null || h.productLine().equals(pl))) {
                out.putIfAbsent(h.login(), h.name());
            }
        }
        return out;
    }

    private static void put(Map<String, Object> cols, Map<String, Object> changed, String col, String key, Object from, Object to) {
        if (from == null ? to != null : !from.equals(to)) {
            cols.put(col, to);
            changed.put(key, map("from", from, "to", to));
        }
    }

    private static void unknown(Set<String> keys) {
        for (String k : keys) {
            if (!WRITABLE.contains(k)) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "An answer has no field " + k + " that can be written.", k);
            }
        }
    }

    private static Long asLong(Object o) {
        if (o == null) {
            return null;
        }
        try {
            return Long.parseLong(o.toString().strip());
        } catch (NumberFormatException e) {
            throw new ApiException(ErrorCode.VAL_FMT, "The version must be a number.", "version");
        }
    }
}
