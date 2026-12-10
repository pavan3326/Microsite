package com.intellect.dealstudio.bidsetup;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.bid.BidDao;
import com.intellect.dealstudio.bid.BidDao.BidRow;
import com.intellect.dealstudio.bid.BidDao.SectionRow;
import com.intellect.dealstudio.bidsetup.BidGate.Opened;
import com.intellect.dealstudio.bidsetup.BidSetupDao.ImportRecord;
import com.intellect.dealstudio.bidsetup.BidSetupDao.Row;
import com.intellect.dealstudio.bidsetup.ImportRows.Mapping;
import com.intellect.dealstudio.bidsetup.ImportRows.Section;
import com.intellect.dealstudio.bidsetup.ImportRows.Suggestion;
import com.intellect.dealstudio.bidsetup.SheetReader.Grid;
import com.intellect.dealstudio.bidsetup.SheetReader.GridRow;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.BusinessDate;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldAccess;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.jobs.OutboxService;

/**
 * DS-BID-02 RFP import: upload the bank's spreadsheet, map its columns, check the line count per section against the
 * RFP's own, merge or split lines read wrongly, then create the requirement lines.
 *
 * <p>The file is kept with the import. Every step after the upload takes the import's version (If-Match), so two
 * people never fix the same rows over each other. Committing creates every line in one transaction, owned by its
 * section's owner, and raises rfp.ingested and one line.assigned per line.
 */
@Service
public class RfpImportService {

    static final int PREVIEW_ROWS = 5;
    static final int MAX_PARTS = 10;
    static final Set<String> IMPORT_STRUCTURAL = Set.of("id", "bidRef", "status", "version", "linesCreated", "access");

    private final BidSetupDao dao;
    private final BidDao bids;
    private final BidGate gate;
    private final AuditService audit;
    private final OutboxService outbox;
    private final LibraryMatcher matcher;
    private final BusinessDate businessDate;

    public RfpImportService(BidSetupDao dao, BidDao bids, BidGate gate, AuditService audit, OutboxService outbox,
                            LibraryMatcher matcher, BusinessDate businessDate) {
        this.dao = dao;
        this.bids = bids;
        this.gate = gate;
        this.audit = audit;
        this.outbox = outbox;
        this.matcher = matcher;
        this.businessDate = businessDate;
    }

    // ================================================================== read

    @Transactional(readOnly = true)
    public Map<String, Object> current(Caller c, String bidRef) {
        Opened o = gate.open(c, bidRef, BidGate.SCREEN_IMPORT);
        ImportRecord i = dao.currentImport(o.bid().bidId()).orElseThrow(() ->
                new ApiException(ErrorCode.NOT_FOUND, "No RFP file has been uploaded for this bid yet."));
        return view(o, i);
    }

    private Map<String, Object> view(Opened o, ImportRecord i) {
        Map<String, FieldAccess> fa = fields(o);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", i.id());
        m.put("bidRef", o.bid().bidRef());
        m.put("status", i.status().toLowerCase(Locale.ROOT));
        m.put("version", i.version());
        if (fa.containsKey("rfpFile")) {
            m.put("fileName", i.fileName());
            m.put("fileKind", i.fileKind().toLowerCase(Locale.ROOT));
            m.put("fileSize", i.fileSize());
            if (i.sheetName() != null) {
                m.put("sheet", i.sheetName());
            }
        }
        List<Section> sections = sections(o.bid());
        if (fa.containsKey("columnMapping")) {
            Grid g = SheetReader.read(i.fileKind(), dao.importContent(i.id()));
            int header = i.headerRow() != null ? i.headerRow() : ImportRows.detectHeader(g);
            int hi = ImportRows.headerIndex(g, header);
            List<Map<String, Object>> cols = new ArrayList<>();
            for (int col = 0; col < g.width(); col++) {
                String sample = "";
                for (int r = hi + 1; r < g.rows().size() && sample.isEmpty(); r++) {
                    sample = ImportRows.cell(g.rows().get(r), col);
                }
                cols.add(BidSetupService.map("index", col, "letter", ImportRows.letter(col),
                        "header", hi < 0 ? "" : ImportRows.cell(g.rows().get(hi), col), "sample", sample));
            }
            m.put("headerRow", header);
            m.put("columns", cols);
            Mapping map = i.colRequirement() == null
                    ? ImportRows.suggest(g, header)
                    : new Mapping(header, i.colRef(), i.colSection(), i.colRequirement(), i.colPriority());
            m.put("mapping", BidSetupService.map("reference", map.reference(), "section", map.section(),
                    "requirement", map.requirement(), "priority", map.priority()));
            m.put("mappingSuggested", i.colRequirement() == null);
            List<Map<String, Object>> preview = new ArrayList<>();
            for (int r = hi + 1; r < g.rows().size() && preview.size() < PREVIEW_ROWS; r++) {
                GridRow gr = g.rows().get(r);
                preview.add(BidSetupService.map("rowNo", gr.rowNo(), "cells", gr.cells()));
            }
            m.put("preview", preview);
        }
        if (fa.containsKey("lineCountBySection") && !"UPLOADED".equals(i.status())) {
            List<Row> rows = dao.rows(i.id());
            Map<Long, List<String>> problems = ImportRows.problems(rows);
            List<Map<String, Object>> rv = new ArrayList<>();
            int blockers = 0, warnings = 0;
            Row prev = null;
            for (Row r : rows) {
                List<String> p = problems.get(r.key());
                if (p.stream().anyMatch(ImportRows.BLOCKING::contains)) {
                    blockers++;
                } else if (!p.isEmpty()) {
                    warnings++;
                }
                Suggestion s = ImportRows.suggestion(r, prev);
                Map<String, Object> rm = BidSetupService.map("id", r.key(), "sourceRows", r.sourceRows(), "ref", r.ref(),
                        "section", r.sectionText(), "sectionCode", r.sectionCode(), "priority", r.priority(),
                        "requirement", r.requirement(), "origin", r.origin().toLowerCase(Locale.ROOT), "problems", p);
                if (s != null) {
                    rm.put("suggestion", BidSetupService.map("kind", s.kind(), "at", s.at(), "ref", s.ref(), "with", s.with()));
                }
                rv.add(rm);
                prev = r;
            }
            m.put("rows", rv);
            m.put("counts", counts(sections, rows, dao.expectedCounts(i.id())));
            m.put("unmatched", (int) rows.stream().filter(r -> r.sectionCode() == null).count());
            m.put("blockers", blockers);
            m.put("warnings", warnings);
        }
        if (i.linesCreated() != null) {
            m.put("linesCreated", i.linesCreated());
        }
        Map<String, String> acc = new LinkedHashMap<>();
        fa.forEach((k, v) -> acc.put(k, v.name().toLowerCase(Locale.ROOT)));
        m.put("access", acc);
        return m;
    }

    private static List<Map<String, Object>> counts(List<Section> sections, List<Row> rows, Map<String, Integer> expected) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Section s : sections) {
            int imported = (int) rows.stream().filter(r -> s.code().equals(r.sectionCode())).count();
            Integer exp = expected.get(s.code());
            String status = exp == null ? "missing" : exp == imported ? "match" : imported < exp ? "short" : "over";
            out.add(BidSetupService.map("code", s.code(), "name", s.name(), "imported", imported, "expected", exp,
                    "status", status));
        }
        return out;
    }

    // ================================================================== upload

    @Transactional
    public Map<String, Object> upload(Caller c, String bidRef, String fileName, byte[] bytes) {
        Opened o = gate.open(c, bidRef, BidGate.SCREEN_IMPORT);
        gate.requireChange(c, o, "BID_CREATE");
        BidRow b = o.bid();
        requireEdit(c, o, List.of("rfpFile"));
        if (bytes == null || bytes.length == 0) {
            throw new ApiException(ErrorCode.VAL_REQ, "Attach the RFP spreadsheet as the form field \"file\".", "file");
        }
        if (bytes.length > SheetReader.MAX_BYTES) {
            throw new ApiException(ErrorCode.IMPORT_TOO_LARGE, "RFP files can be up to 10 MB.", "file");
        }
        dao.lockBid(b.bidId());
        requireNoLines(b);
        String name = fileName == null || fileName.isBlank() ? "rfp" : fileName.strip();
        if (name.length() > 260) {
            name = name.substring(name.length() - 260);
        }
        String kind = SheetReader.kindOf(name, bytes);
        Grid g = SheetReader.read(kind, bytes);
        dao.replaceOpenImports(b.bidId(), c.login());
        long id = dao.insertImport(b.bidId(), name, kind, bytes.length, sha256(bytes), bytes, g.sheetName(),
                ImportRows.detectHeader(g), c.login());
        audit.record(new AuditService.Entry(c.login(), "rfp.uploaded", "bid_import", bidRef + "/" + id, b.buCode(),
                "PRODUCT_LINE", b.productLine(), Map.of("file", name, "kind", kind, "bytes", bytes.length,
                "rows", g.rows().size())));
        return view(o, dao.importRecord(b.bidId(), id).orElseThrow());
    }

    private void requireNoLines(BidRow b) {
        if (dao.lineCount(b.bidId()) > 0) {
            throw new ApiException(ErrorCode.IMPORT_STATE,
                    "This bid already has its requirement lines. Change them in the workbench.");
        }
    }

    // ================================================================== map the columns

    @Transactional
    public Map<String, Object> map(Caller c, String bidRef, long importId, Long version, Map<String, Object> body) {
        Step s = step(c, bidRef, importId, version, Set.of("UPLOADED", "MAPPED"), List.of("columnMapping"), "BID_CREATE");
        Grid g = SheetReader.read(s.imp().fileKind(), dao.importContent(importId));
        Integer header = intOrNull(body.get("headerRow"), "headerRow");
        int headerRow = header != null ? header : s.imp().headerRow() != null ? s.imp().headerRow() : ImportRows.detectHeader(g);
        if (ImportRows.headerIndex(g, headerRow) < 0) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Row " + headerRow + " is empty or not in the file.", "headerRow");
        }
        Integer ref = intOrNull(body.get("reference"), "reference");
        Integer section = intOrNull(body.get("section"), "section");
        Integer req = intOrNull(body.get("requirement"), "requirement");
        Integer pri = intOrNull(body.get("priority"), "priority");
        if (ref == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Pick the column that holds the bank's reference.", "reference");
        }
        if (req == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Pick the column that holds the requirement.", "requirement");
        }
        Set<Integer> used = new LinkedHashSet<>();
        for (Map.Entry<String, Integer> e : List.of(Map.entry("reference", ref), Map.entry("section", section == null ? -1 : section),
                Map.entry("requirement", req), Map.entry("priority", pri == null ? -1 : pri))) {
            int col = e.getValue();
            if (col == -1) {
                continue;
            }
            if (col < 0 || col >= g.width()) {
                throw new ApiException(ErrorCode.VAL_RANGE, "Column " + (col + 1) + " is not in the file.", e.getKey());
            }
            if (!used.add(col)) {
                throw new ApiException(ErrorCode.VAL_RANGE, "Column " + ImportRows.letter(col) + " is picked twice.", e.getKey());
            }
        }
        Mapping m = new Mapping(headerRow, ref, section, req, pri);
        List<Row> rows = ImportRows.build(g, m, sections(s.o().bid()));
        dao.replaceRows(importId, rows);
        dao.setMapping(importId, headerRow, ref, section, req, pri);
        bump(s, Set.of("UPLOADED", "MAPPED"), "MAPPED", c);
        record(c, s, "rfp.mapped", Map.of("headerRow", headerRow, "rows", rows.size()));
        return view(s.o(), dao.importRecord(s.o().bid().bidId(), importId).orElseThrow());
    }

    // ================================================================== the RFP's own counts

    @Transactional
    public Map<String, Object> counts(Caller c, String bidRef, long importId, Long version, Map<String, Object> body) {
        Step s = step(c, bidRef, importId, version, Set.of("MAPPED"), List.of("rfpFile"), "BID_CREATE");
        if (!(body.get("counts") instanceof Map<?, ?> raw)) {
            throw new ApiException(ErrorCode.VAL_REQ, "Send the RFP's own line count per section.", "counts");
        }
        Set<String> codes = new LinkedHashSet<>();
        sections(s.o().bid()).forEach(x -> codes.add(x.code()));
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (Map.Entry<?, ?> e : raw.entrySet()) {
            String code = String.valueOf(e.getKey());
            if (!codes.contains(code)) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "This bid has no section " + code + ".", "counts." + code);
            }
            if (e.getValue() == null) {
                continue;
            }
            if (!(e.getValue() instanceof Number n) || n.doubleValue() != Math.floor(n.doubleValue())
                    || n.intValue() < 0 || n.intValue() > SheetReader.MAX_ROWS) {
                throw new ApiException(ErrorCode.VAL_RANGE, "Enter a whole number from 0 to 5,000 for section " + code + ".", "counts." + code);
            }
            counts.put(code, n.intValue());
        }
        dao.replaceCounts(importId, counts);
        bump(s, Set.of("MAPPED"), "MAPPED", c);
        record(c, s, "rfp.counts.entered", Map.of("counts", counts));
        return view(s.o(), dao.importRecord(s.o().bid().bidId(), importId).orElseThrow());
    }

    // ================================================================== merge and split

    /** Joins rows read as two that are one requirement: next to each other, in order. */
    @Transactional
    public Map<String, Object> merge(Caller c, String bidRef, long importId, Long version, Map<String, Object> body) {
        Step s = step(c, bidRef, importId, version, Set.of("MAPPED"), List.of("mergeOrSplit"), "BID_CREATE");
        if (!(body.get("rows") instanceof List<?> ids) || ids.size() < 2) {
            throw new ApiException(ErrorCode.VAL_REQ, "Pick two or more lines to join.", "rows");
        }
        List<Row> rows = dao.rows(importId);
        List<Integer> at = new ArrayList<>();
        for (Object id : ids) {
            if (!(id instanceof Number n)) {
                throw new ApiException(ErrorCode.VAL_FMT, "Lines are picked by their id.", "rows");
            }
            int idx = indexOf(rows, n.longValue());
            if (idx < 0) {
                throw new ApiException(ErrorCode.VAL_UNKNOWN, "There is no line " + n + " in this import.", "rows");
            }
            if (at.contains(idx)) {
                throw new ApiException(ErrorCode.VAL_RANGE, "A line is picked twice.", "rows");
            }
            at.add(idx);
        }
        at.sort(Integer::compare);
        for (int k = 1; k < at.size(); k++) {
            if (at.get(k) != at.get(k - 1) + 1) {
                throw new ApiException(ErrorCode.VAL_RANGE, "Only lines next to each other can be joined.", "rows");
            }
        }
        List<Row> parts = at.stream().map(rows::get).toList();
        Row anchor = parts.stream().filter(r -> r.ref() != null).findFirst().orElse(parts.get(0));
        String text = String.join(" ", parts.stream().map(Row::requirement).filter(t -> t != null && !t.isBlank())
                .map(String::strip).toList());
        String priority = parts.stream().map(Row::priority).filter(p -> p != null).findFirst().orElse(null);
        String src = String.join(",", parts.stream().map(Row::sourceRows).toList());
        if (src.length() > 4000) {
            throw new ApiException(ErrorCode.VAL_RANGE, "That joins too many lines into one. Join fewer at a time.", "rows");
        }
        Row merged = new Row(parts.get(0).key(), 0, src, anchor.ref(), anchor.sectionText(), anchor.sectionCode(), priority,
                text.isEmpty() ? null : text, "MERGED");
        List<Row> out = new ArrayList<>();
        for (int k = 0; k < rows.size(); k++) {
            if (k == at.get(0)) {
                out.add(merged);
            } else if (!at.contains(k)) {
                out.add(rows.get(k));
            }
        }
        dao.replaceRows(importId, ImportRows.renumber(out));
        bump(s, Set.of("MAPPED"), "MAPPED", c);
        record(c, s, "rfp.lines.merged", Map.of("rows", parts.stream().map(Row::key).toList(), "into", merged.key()));
        return view(s.o(), dao.importRecord(s.o().bid().bidId(), importId).orElseThrow());
    }

    /** Splits a row that holds two or more requirements. The parts must keep the bank's words, nothing added or lost. */
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> split(Caller c, String bidRef, long importId, long rowId, Long version, Map<String, Object> body) {
        Step s = step(c, bidRef, importId, version, Set.of("MAPPED"), List.of("mergeOrSplit"), "BID_CREATE");
        List<Row> rows = dao.rows(importId);
        int idx = indexOf(rows, rowId);
        if (idx < 0) {
            throw new ApiException(ErrorCode.NOT_FOUND, "There is no line " + rowId + " in this import.");
        }
        // 10 Dec 2026: one part is allowed. It keeps the bank's words and changes only the line's reference, which
        // is how a reference the bank used twice (Excel turns 2.10 into 2.1) or left blank gets fixed.
        if (!(body.get("parts") instanceof List<?> raw) || raw.isEmpty()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Give the line at least one part.", "parts");
        }
        if (raw.size() > MAX_PARTS) {
            throw new ApiException(ErrorCode.VAL_RANGE, "A line can be split into up to 10 parts.", "parts");
        }
        Row r = rows.get(idx);
        List<String> refs = new ArrayList<>(), texts = new ArrayList<>();
        for (int k = 0; k < raw.size(); k++) {
            if (!(raw.get(k) instanceof Map<?, ?> pm)) {
                throw new ApiException(ErrorCode.VAL_FMT, "Each part needs its text.", "parts[" + k + "]");
            }
            Map<String, Object> p = (Map<String, Object>) pm;
            String text = BidSetupService.text(p.get("text"));
            if (text == null) {
                throw new ApiException(ErrorCode.VAL_REQ, "Part " + (k + 1) + " has no text.", "parts[" + k + "].text");
            }
            String ref = BidSetupService.text(p.get("ref"));
            if (k == 0 && ref == null) {
                ref = r.ref();
            }
            refs.add(ref);
            texts.add(text);
        }
        if (!ImportRows.keepsText(r.requirement(), refs, texts)) {
            throw new ApiException(ErrorCode.VAL_RANGE,
                    "The parts must hold the line's text as the bank wrote it, in order, with nothing added or left out.", "parts");
        }
        List<Section> sections = sections(s.o().bid());
        long next = rows.stream().mapToLong(Row::key).max().orElse(0) + 1;
        List<Row> out = new ArrayList<>();
        List<Long> keys = new ArrayList<>();
        for (int k = 0; k < rows.size(); k++) {
            if (k != idx) {
                out.add(rows.get(k));
                continue;
            }
            for (int p = 0; p < texts.size(); p++) {
                long key = p == 0 ? r.key() : next++;
                String code = r.sectionText() != null ? r.sectionCode()
                        : ImportRows.resolveSection(null, refs.get(p), sections);
                out.add(new Row(key, 0, r.sourceRows(), refs.get(p), r.sectionText(), code, r.priority(), texts.get(p), "SPLIT"));
                keys.add(key);
            }
        }
        dao.replaceRows(importId, ImportRows.renumber(out));
        bump(s, Set.of("MAPPED"), "MAPPED", c);
        record(c, s, "rfp.line.split", Map.of("row", r.key(), "into", keys));
        return view(s.o(), dao.importRecord(s.o().bid().bidId(), importId).orElseThrow());
    }

    // ================================================================== create the lines

    @Transactional
    public Map<String, Object> commit(Caller c, String bidRef, long importId, Long version, Map<String, Object> body) {
        Step s = step(c, bidRef, importId, version, Set.of("MAPPED"), List.of("rfpFile"), "BID_CREATE");
        BidRow b = s.o().bid();
        dao.lockBid(b.bidId());
        requireNoLines(b);
        List<Row> rows = dao.rows(importId);
        if (rows.isEmpty()) {
            throw new ApiException(ErrorCode.IMPORT_ROWS, "There are no lines to create. Check the column mapping.");
        }
        Map<Long, List<String>> problems = ImportRows.problems(rows);
        long unfixed = problems.values().stream().filter(p -> p.stream().anyMatch(ImportRows.BLOCKING::contains)).count();
        if (unfixed > 0) {
            throw new ApiException(ErrorCode.IMPORT_ROWS, unfixed == 1
                    ? "1 line still needs fixing before the lines can be created."
                    : unfixed + " lines still need fixing before the lines can be created.");
        }
        List<Section> sections = sections(b);
        Map<String, Integer> expected = dao.expectedCounts(importId);
        List<Map<String, Object>> counts = counts(sections, rows, expected);
        List<String> off = counts.stream().filter(m -> !"match".equals(m.get("status"))).map(m -> (String) m.get("code")).toList();
        boolean accepted = Boolean.TRUE.equals(body == null ? null : body.get("acceptCountDifferences"));
        if (!off.isEmpty() && !accepted) {
            throw new ApiException(ErrorCode.IMPORT_COUNTS, "The counts do not match the RFP for section"
                    + (off.size() == 1 ? " " : "s ") + String.join(", ", off)
                    + ". Fix the lines, or confirm the difference to create them anyway.", "acceptCountDifferences");
        }
        Map<String, Long> sectionIds = dao.sectionIds(b.bidId());
        Map<String, SectionRow> secRows = new LinkedHashMap<>();
        bids.sections(b.bidId()).forEach(x -> secRows.put(x.code(), x));
        int sort = 0;
        List<String[]> assigned = new ArrayList<>();
        // Each new line is matched to the approved answer library, so it arrives with a band (LibraryMatcher).
        List<LibraryMatcher.Candidate> pool = matcher.candidates(b.buCode(), b.productLine(), b.regionCode());
        java.time.LocalDate today = businessDate.today();
        Map<String, Integer> bands = new LinkedHashMap<>(Map.of("strong", 0, "check", 0, "none", 0));
        for (Row r : rows) {
            SectionRow sec = secRows.get(r.sectionCode());
            Long owner = sec.owner() == null ? null : sec.owner().userId();
            long lineId = dao.insertLine(b.bidId(), sectionIds.get(r.sectionCode()), r.ref(), sort++, r.priority(),
                    r.requirement(), owner, b.buCode(), b.productLine(), c.login());
            var m = matcher.match(r.requirement(), pool, b.release(), today);
            if (m.isPresent()) {
                dao.applyMatch(lineId, m.get());
                bands.merge(m.get().band().toLowerCase(java.util.Locale.ROOT), 1, Integer::sum);
            } else {
                bands.merge("none", 1, Integer::sum);
            }
            if (sec.owner() != null) {
                assigned.add(new String[] {r.ref(), sec.owner().login()});
            }
        }
        int total = 0;
        for (Map<String, Object> m : counts) {
            String code = (String) m.get("code");
            int n = expected.containsKey(code) ? expected.get(code) : (Integer) m.get("imported");
            dao.setSectionTotal(b.bidId(), code, n);
            total += n;
        }
        dao.setBidTotal(b.bidId(), total, c.login());
        bump(s, Set.of("MAPPED"), "COMMITTED", c);
        dao.markCommitted(importId, rows.size(), c.login());
        Map<String, Integer> perSection = new LinkedHashMap<>();
        counts.forEach(m -> perSection.put((String) m.get("code"), (Integer) m.get("imported")));
        record(c, s, "rfp.committed", Map.of("lines", rows.size(), "sections", perSection,
                "countDifferencesAccepted", off, "libraryBands", bands));
        outbox.publish("rfp.ingested", "bid", bidRef, Map.of("bidRef", bidRef, "importId", importId,
                "lines", rows.size(), "sections", perSection, "by", c.login()));
        for (String[] a : assigned) {
            outbox.publish("line.assigned", "bid_line", bidRef + "/" + a[0],
                    Map.of("bidRef", bidRef, "lineRef", a[0], "owner", a[1], "by", c.login()));
        }
        return view(s.o(), dao.importRecord(b.bidId(), importId).orElseThrow());
    }

    // ================================================================== helpers

    record Step(Opened o, ImportRecord imp, long version) {
    }

    /** The checks every step after the upload makes, in order: access, bid open, field, import state, version. */
    private Step step(Caller c, String bidRef, long importId, Long version, Set<String> states, List<String> fields,
                      String permission) {
        Opened o = gate.open(c, bidRef, BidGate.SCREEN_IMPORT);
        gate.requireChange(c, o, permission);
        requireEdit(c, o, fields);
        ImportRecord i = dao.importRecord(o.bid().bidId(), importId).orElseThrow(() ->
                new ApiException(ErrorCode.NOT_FOUND, "Bid " + bidRef + " has no import " + importId + "."));
        if (!states.contains(i.status())) {
            throw new ApiException(ErrorCode.IMPORT_STATE, switch (i.status()) {
                case "COMMITTED" -> "The lines from this file have been created. Change them in the workbench.";
                case "REPLACED" -> "A newer file was uploaded for this bid. Work on that one.";
                default -> "Map the columns first.";
            });
        }
        if (version == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Send the import's version as If-Match.", "version");
        }
        if (version != i.version()) {
            throw new ApiException(ErrorCode.VERSION_STALE,
                    "Someone changed this import since you opened it. Reload to see their change.", "version");
        }
        return new Step(o, i, version);
    }

    private void bump(Step s, Set<String> from, String to, Caller c) {
        if (dao.bumpImport(s.imp().id(), s.version(), from, to, c.login()) == 0) {
            throw new ApiException(ErrorCode.VERSION_STALE,
                    "Someone changed this import since you opened it. Reload to see their change.", "version");
        }
    }

    private void record(Caller c, Step s, String action, Map<String, ?> detail) {
        BidRow b = s.o().bid();
        audit.record(new AuditService.Entry(c.login(), action, "bid_import", b.bidRef() + "/" + s.imp().id(), b.buCode(),
                "PRODUCT_LINE", b.productLine(), detail));
    }

    private Map<String, FieldAccess> fields(Opened o) {
        Map<String, FieldAccess> fa = new LinkedHashMap<>(gate.fields(BidGate.SCREEN_IMPORT, "import", o.roles()));
        fa.putAll(gate.fields(BidGate.SCREEN_IMPORT, "lines", o.roles()));
        return fa;
    }

    private void requireEdit(Caller c, Opened o, List<String> keys) {
        BidRow b = o.bid();
        gate.requireEdit(c, BidGate.SCREEN_IMPORT, fields(o), new TreeSet<>(keys), "bid_import", b.bidRef(), b.buCode(),
                b.productLine(), o.roles());
    }

    private List<Section> sections(BidRow b) {
        return bids.sections(b.bidId()).stream().map(s -> new Section(s.code(), s.name())).toList();
    }

    private static int indexOf(List<Row> rows, long key) {
        for (int k = 0; k < rows.size(); k++) {
            if (rows.get(k).key() == key) {
                return k;
            }
        }
        return -1;
    }

    private static Integer intOrNull(Object o, String field) {
        if (o == null) {
            return null;
        }
        if (o instanceof Number n && n.doubleValue() == Math.floor(n.doubleValue())) {
            if (n.intValue() < 0) {
                throw new ApiException(ErrorCode.VAL_RANGE, "Column numbers start at 0.", field);
            }
            return n.intValue();
        }
        throw new ApiException(ErrorCode.VAL_FMT, "Columns are picked by their number, starting at 0.", field);
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }
}
