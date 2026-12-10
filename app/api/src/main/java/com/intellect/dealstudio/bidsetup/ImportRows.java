package com.intellect.dealstudio.bidsetup;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.intellect.dealstudio.bidsetup.BidSetupDao.Row;
import com.intellect.dealstudio.bidsetup.SheetReader.Grid;
import com.intellect.dealstudio.bidsetup.SheetReader.GridRow;

/**
 * The rules of the RFP import that need no database: finding the header, suggesting the column mapping, building
 * rows, matching sections, spotting what needs fixing, and checking a split keeps the bank's words.
 *
 * <p>10 Dec 2026: columns that hold our own answer (Intellect, vendor, response, fitment, SPOC, notes, remarks) are
 * never guessed as the bank's; "objective", "scope", "functional", "feature", "specification" and "capability"
 * headings now suggest the requirement; a reference such as "A1" finds section A without a separator; and a row
 * with no requirement whose reference reads as a heading ("A. Client & party records") is skipped, not flagged.
 *
 * <p>The web app's stand-in carries the same rules (bid-setup/import-rules.ts). When one changes, change both.
 */
public final class ImportRows {

    public static final int MAX_REF = 40;
    public static final int MAX_PRIORITY = 20;
    /**
     * The longest a reference, section or priority cell is kept on an import row (the row's columns are 1000
     * characters). Longer text is cut here, and the cut reference or priority is still flagged as too long, so a
     * wrong column pick shows as flagged rows rather than failing the step.
     */
    public static final int MAX_CELL = 1000;

    /** Problems that stop the lines being created. "looksMerged" is a warning only. */
    public static final List<String> BLOCKING = List.of("noReference", "duplicateReference", "longReference",
            "noRequirement", "unknownSection", "longPriority");

    private ImportRows() {
    }

    public record Section(String code, String name) {
    }

    public record Mapping(int headerRow, Integer reference, Integer section, Integer requirement, Integer priority) {
    }

    public record Suggestion(String kind, Integer at, String ref, Long with) {
    }

    // ------------------------------------------------------------------ header and columns

    /** The header: the first of the first 20 rows with two or more filled cells, else the first row. */
    public static int detectHeader(Grid g) {
        for (int i = 0; i < Math.min(20, g.rows().size()); i++) {
            if (g.rows().get(i).cells().stream().filter(c -> !c.isEmpty()).count() >= 2) {
                return g.rows().get(i).rowNo();
            }
        }
        return g.rows().get(0).rowNo();
    }

    public static int headerIndex(Grid g, int headerRow) {
        for (int i = 0; i < g.rows().size(); i++) {
            if (g.rows().get(i).rowNo() == headerRow) {
                return i;
            }
        }
        return -1;
    }

    public static String letter(int index) {
        StringBuilder sb = new StringBuilder();
        int n = index + 1;
        while (n > 0) {
            int r = (n - 1) % 26;
            sb.insert(0, (char) ('A' + r));
            n = (n - 1) / 26;
        }
        return sb.toString();
    }

    public static String cell(GridRow r, Integer col) {
        return col == null || col < 0 || col >= r.cells().size() ? "" : r.cells().get(col);
    }

    /** Suggests a column per role from the header words; null where nothing fits. */
    public static Mapping suggest(Grid g, int headerRow) {
        int hi = headerIndex(g, headerRow);
        List<String> headers = hi < 0 ? List.of() : g.rows().get(hi).cells();
        List<Integer> taken = new ArrayList<>();
        Integer ref = pick(headers, taken, h -> h.contains("ref") || h.equals("id") || h.equals("no") || h.equals("no.")
                || h.equals("#") || h.equals("item") || h.equals("number") || h.endsWith(" id") || h.endsWith(" no")
                || h.endsWith(" no.") || h.endsWith(" number"));
        Integer section = pick(headers, taken, h -> h.contains("section") || h.contains("area") || h.contains("module")
                || h.contains("category") || h.contains("chapter") || h.contains("domain"));
        Integer priority = pick(headers, taken, h -> h.contains("priority") || h.contains("moscow") || h.contains("importance")
                || h.contains("mandatory") || h.contains("criticality"));
        Integer requirement = pick(headers, taken, h -> h.contains("requirement") || h.contains("description")
                || h.contains("detail") || h.contains("question") || h.contains("objective") || h.contains("scope")
                || h.contains("functional") || h.contains("feature") || h.contains("specification")
                || h.contains("capabilit"));
        return new Mapping(headerRow, ref, section, requirement, priority);
    }

    private interface Test {
        boolean ok(String header);
    }

    private static Integer pick(List<String> headers, List<Integer> taken, Test t) {
        for (int i = 0; i < headers.size(); i++) {
            String h = headers.get(i).toLowerCase(Locale.ROOT).replaceAll("\\s+", " ").strip();
            if (!h.isEmpty() && !taken.contains(i) && !ours(h) && t.ok(h)) {
                taken.add(i);
                return i;
            }
        }
        return null;
    }

    /** A column that holds our own answer to the bank, not the bank's words: never suggested for any role. */
    private static boolean ours(String h) {
        return h.contains("intellect") || h.contains("vendor") || h.contains("response") || h.contains("fitment")
                || h.contains("spoc") || h.contains("notes") || h.contains("remark") || h.contains("presales")
                || h.contains("pre-sales");
    }

    // ------------------------------------------------------------------ rows

    /** One row per filled spreadsheet row below the header, read through the mapping. */
    public static List<Row> build(Grid g, Mapping m, List<Section> sections) {
        int hi = headerIndex(g, m.headerRow());
        List<Row> out = new ArrayList<>();
        int key = 1;
        for (int i = hi + 1; i < g.rows().size(); i++) {
            GridRow r = g.rows().get(i);
            String ref = cap(cell(r, m.reference()));
            String sec = cap(cell(r, m.section()));
            String req = cell(r, m.requirement());
            String pri = cap(cell(r, m.priority()));
            if (ref.isEmpty() && sec.isEmpty() && req.isEmpty() && pri.isEmpty()) {
                continue;
            }
            if (req.isBlank() && pri.isEmpty() && (isHeading(ref) || ref.isEmpty() && isHeading(sec))) {
                // The bank's own section heading ("A. Client & party records"): it groups lines, it is not one.
                continue;
            }
            out.add(new Row(key, key, String.valueOf(r.rowNo()), blankToNull(ref), blankToNull(sec),
                    resolveSection(sec, ref, sections), blankToNull(pri), blankToNull(req), "FILE"));
            key++;
        }
        return out;
    }

    private static final Pattern HEADING = Pattern.compile("^([A-Za-z]{1,3}|[0-9]{1,2}(\\.[0-9]{1,2})?)[.)]?\\s+\\p{L}.{2,}$");

    /** A section heading as banks write them: a short code, then words ("A. Client records", "4 Reporting"). */
    static boolean isHeading(String s) {
        return s != null && HEADING.matcher(s.strip()).matches();
    }

    private static String cap(String s) {
        return s.length() > MAX_CELL ? s.substring(0, MAX_CELL) : s;
    }

    /**
     * Length as the line table stores it: its LINE_REF and PRIORITY columns count bytes, so a reference in Arabic or
     * another non-Latin script is measured in UTF-8 bytes, not letters.
     */
    public static int storedLength(String s) {
        return s == null ? 0 : s.getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s;
    }

    private static String norm(String s) {
        return s == null ? "" : s.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
    }

    /**
     * The bid section a row belongs to: its section cell read as a code or a name ("A", "Client onboarding and KYC",
     * "A. Client onboarding and KYC", "Section A"), or, with the cell empty, the start of its reference ("A.07").
     */
    public static String resolveSection(String sectionText, String ref, List<Section> sections) {
        String t = norm(sectionText);
        if (!t.isEmpty()) {
            for (Section s : sections) {
                String c = norm(s.code()), n = norm(s.name());
                if (t.equals(c) || t.equals(n) || t.equals(c + n) || t.equals("section" + c)) {
                    return s.code();
                }
            }
            return null;
        }
        if (ref == null || ref.isBlank()) {
            return null;
        }
        Matcher mm = Pattern.compile("^([A-Za-z0-9]+)[.\\- ]").matcher(ref.strip());
        boolean found = mm.find();
        if (!found) {
            // "A1", "B12": letters straight into digits, no separator.
            mm = Pattern.compile("^([A-Za-z]+)[0-9]").matcher(ref.strip());
            found = mm.find();
        }
        if (found) {
            String p = mm.group(1);
            for (Section s : sections) {
                if (s.code().equalsIgnoreCase(p)) {
                    return s.code();
                }
            }
        }
        return null;
    }

    /** What still needs fixing on each row, by row key. */
    public static Map<Long, List<String>> problems(List<Row> rows) {
        Map<String, Integer> refs = new HashMap<>();
        rows.forEach(r -> {
            if (r.ref() != null) {
                refs.merge(r.ref().toLowerCase(Locale.ROOT), 1, Integer::sum);
            }
        });
        Map<Long, List<String>> out = new LinkedHashMap<>();
        for (Row r : rows) {
            List<String> p = new ArrayList<>();
            if (r.ref() == null) {
                p.add("noReference");
            } else {
                if (refs.get(r.ref().toLowerCase(Locale.ROOT)) > 1) {
                    p.add("duplicateReference");
                }
                if (storedLength(r.ref()) > MAX_REF) {
                    p.add("longReference");
                }
            }
            if (r.requirement() == null) {
                p.add("noRequirement");
            }
            if (r.sectionCode() == null) {
                p.add("unknownSection");
            }
            if (r.priority() != null && storedLength(r.priority()) > MAX_PRIORITY) {
                p.add("longPriority");
            }
            if (mergedAt(r) != null) {
                p.add("looksMerged");
            }
            out.put(r.key(), p);
        }
        return out;
    }

    /**
     * Where a second requirement seems to start inside a row: another reference of the same form as the row's own
     * ("D.07" finds "D.08"), after the start. Null when none.
     */
    public static Matcher mergedAt(Row r) {
        if (r.ref() == null || r.requirement() == null) {
            return null;
        }
        Matcher pm = Pattern.compile("^(.*?)\\d+$").matcher(r.ref());
        if (!pm.matches() || pm.group(1).isEmpty()) {
            return null;
        }
        Matcher m = Pattern.compile("(?<![A-Za-z0-9_.])" + Pattern.quote(pm.group(1)) + "\\d+\\b").matcher(r.requirement());
        while (m.find()) {
            if (m.start() > 0 && !m.group().equalsIgnoreCase(r.ref())) {
                return m;
            }
        }
        return null;
    }

    /** The fix we suggest for a row: split where a second reference starts, or join a row with no reference to the one above. */
    public static Suggestion suggestion(Row r, Row previous) {
        Matcher m = mergedAt(r);
        if (m != null) {
            return new Suggestion("split", m.start(), m.group(), null);
        }
        if (r.ref() == null && previous != null) {
            return new Suggestion("merge", null, null, previous.key());
        }
        return null;
    }

    /**
     * True when the parts hold exactly the original text, in order, with nothing added or left out (spaces aside). A
     * part after the first may leave out its own reference where the original text carried it ("D.08 The system...").
     */
    public static boolean keepsText(String original, List<String> partRefs, List<String> partTexts) {
        String o = squash(original);
        int at = 0;
        for (int i = 0; i < partTexts.size(); i++) {
            String t = squash(partTexts.get(i));
            String ref = i > 0 && partRefs.get(i) != null ? squash(partRefs.get(i)) : "";
            if (!ref.isEmpty() && !t.startsWith(ref) && o.startsWith(ref, at)) {
                at += ref.length();
            }
            if (t.isEmpty() || !o.startsWith(t, at)) {
                return false;
            }
            at += t.length();
        }
        return at == o.length();
    }

    private static String squash(String s) {
        return s == null ? "" : s.replaceAll("\\s+", "");
    }

    /** Renumbers the rows' order 1..n as they stand. */
    public static List<Row> renumber(List<Row> rows) {
        List<Row> out = new ArrayList<>();
        int i = 1;
        for (Row r : rows) {
            out.add(new Row(r.key(), i++, r.sourceRows(), r.ref(), r.sectionText(), r.sectionCode(), r.priority(),
                    r.requirement(), r.origin()));
        }
        return out;
    }
}
