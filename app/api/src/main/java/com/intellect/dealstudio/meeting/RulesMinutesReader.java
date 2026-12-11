package com.intellect.dealstudio.meeting;

import java.time.LocalDate;
import java.time.Month;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

/**
 * The rules-based minutes reader (decision D6, until the AI gateway is ready). It finds:
 * <ul>
 *   <li>Decision and Action headings, and the bullet or plain lines under them;</li>
 *   <li>lines that start "Action:", "AP:" or "Decision:" anywhere in the text;</li>
 *   <li>tables with Action, Owner and Due columns (Word tables, or pipe and tab separated text);</li>
 *   <li>an "Attendees:" (or "Present:") line, or the list under an Attendees heading.</li>
 * </ul>
 * Owners and attendees are matched to the deal team by full name or login, ignoring case and spacing, or by a first
 * name only one team member has. Dates are read in UK order. Anything it cannot place is left blank, never guessed.
 * When an owner or due date is taken out of an action line, that phrase is removed from the action's text ("Tom Hale
 * to book the pricing review by 12 Dec 2026" becomes "Book the pricing review"); the source line keeps it.
 *
 * <p>The web app's stand-in carries a line-for-line port of this class (app/ui, wc-api meeting/minutes.ts). Change
 * both together: the parity check compares their drafts.
 */
@Component
public class RulesMinutesReader implements MinutesReader {

    public static final String CODE = "RULES_V1";

    private enum Section { NONE, SUMMARY, DECISIONS, ACTIONS, ATTENDEES, OTHER }

    private static final Pattern HEADING = Pattern.compile(
            "^\\s*(?:#+\\s*)?(decisions?(?: made| taken)?|agreed|actions?(?: items| points| log)?|action items|next steps|"
                    + "summary|notes|discussion|minutes|attendees|present|apologies|agenda)\\s*:?\\s*$",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern ACTION_LINE = Pattern.compile("^\\s*(?:[-*•]\\s*)?(?:action|ap|to ?do)\\s*[:\\-–]\\s*(.+)$",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern DECISION_LINE = Pattern.compile("^\\s*(?:[-*•]\\s*)?(?:decision|decided|agreed)\\s*[:\\-–]\\s*(.+)$",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern BULLET = Pattern.compile("^\\s*(?:[-*•▪]|\\d+[.)]|[a-z][.)])\\s+(.+)$");
    private static final Pattern OWNER_TAG = Pattern.compile("(?:owner|who|assigned to)\\s*[:=]\\s*([^;,|()\\-–]+?)\\s*(?=$|[;,|()]|\\s[-–]\\s|\\s+due\\b|\\s+by\\b)",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern DUE_TAG = Pattern.compile("(?:due(?: date)?|deadline|by)\\s*[:=]?\\s*([0-9]{1,4}[^;,|()]*?|[A-Za-z]+\\s+[0-9][^;,|()]*?)\\s*(?=$|[;,|()]|\\s[-–]\\s)",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern AT_NAME = Pattern.compile("@([A-Za-z][A-Za-z.'\\-]*(?:\\s+[A-Z][A-Za-z'\\-]*)?)");
    private static final Pattern NAME_TO = Pattern.compile("^([A-Z][A-Za-z'\\-]+(?:\\s+[A-Z][A-Za-z'\\-]+)?)\\s+(?:to|will)\\s+(.+)$");
    private static final Pattern BECAUSE = Pattern.compile("^(.*?)\\s*(?:\\bbecause\\b|\\breason\\s*:|\\bas\\b(?= the\\b))\\s*(.+)$",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern DECIDED_BY = Pattern.compile("\\(?(?:decided by|per)\\s+([A-Za-z][A-Za-z .'\\-]+?)\\)?\\s*$",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern SPEAKER = Pattern.compile("^([A-Z][A-Za-z.'\\-]+(?:\\s+[A-Z][A-Za-z.'\\-]+)?):\\s+(.+)$");
    private static final Pattern ATTENDEES_LINE = Pattern.compile(
            "^\\s*(?:[-*•]\\s*)?(?:attendees|attending|present|participants)\\s*[:\\-–]\\s*(.+)$", Pattern.CASE_INSENSITIVE);
    /** Between names on an attendee line: commas, semicolons, slashes, ampersands and "and". */
    private static final Pattern NAME_SPLIT = Pattern.compile("\\s*(?:[,;/&]|\\band\\b)\\s*", Pattern.CASE_INSENSITIVE);
    /** "I will", "I'll", "I" or "me" opening a transcript action whose owner is the speaker. */
    private static final Pattern SELF = Pattern.compile("^(?:i will|i'll|i shall|i|me)\\b\\s*(?:to\\s+)?", Pattern.CASE_INSENSITIVE);
    /** A preposition just before a bare date ("on 18 Dec"), removed with the date. */
    private static final Pattern DATE_PREP = Pattern.compile("\\b(?:on|by|before|until|for)\\s+$", Pattern.CASE_INSENSITIVE);

    private static final Pattern ISO = Pattern.compile("\\b(\\d{4})-(\\d{1,2})-(\\d{1,2})\\b");
    private static final Pattern UK = Pattern.compile("\\b(\\d{1,2})[/.](\\d{1,2})[/.](\\d{2,4})\\b");
    private static final Pattern DAY_MONTH = Pattern.compile("\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+([A-Za-z]{3,9})\\.?(?:,?\\s+(\\d{4}))?\\b");
    private static final Pattern MONTH_DAY = Pattern.compile("\\b([A-Za-z]{3,9})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b");

    @Override
    public String code() {
        return CODE;
    }

    @Override
    public Draft read(MinutesText text, Context given) {
        // A date written in the minutes themselves ("Date: 9 December 2026") says when the meeting was held better than
        // the meeting record does (it may have been recorded later, or on the wrong day), so a day with no year in the
        // actions is resolved against it first (slice 1 review, 9 Dec 2026).
        Context ctx = new Context(given.team(), writtenDate(text, given.meetingDate()));
        Names names = new Names(ctx.team());
        List<DraftDecision> decisions = new ArrayList<>();
        List<DraftAction> actions = new ArrayList<>();
        List<DraftAttendee> attendees = new ArrayList<>();
        List<String> summary = new ArrayList<>();
        Section section = Section.NONE;
        boolean anySummaryHeading = text.lines().stream().anyMatch(l -> !l.isRow() && isHeading(l.text(), "summary", "notes", "discussion"));

        List<MinutesText.Line> lines = text.lines();
        for (int i = 0; i < lines.size(); i++) {
            MinutesText.Line line = lines.get(i);
            if (line.isRow()) {
                i = readTable(lines, i, names, ctx, actions, decisions) - 1;
                continue;
            }
            String t = line.text() == null ? "" : line.text().strip();
            if (t.isEmpty()) {
                if (section == Section.ATTENDEES) {
                    section = Section.NONE; // a blank line ends an attendee list that has no heading after it
                }
                continue;
            }
            Matcher h = HEADING.matcher(t);
            if (h.matches()) {
                String w = h.group(1).toLowerCase(Locale.ROOT);
                section = w.startsWith("decision") || w.equals("agreed") ? Section.DECISIONS
                        : w.startsWith("action") || w.equals("next steps") ? Section.ACTIONS
                        : w.equals("summary") || w.equals("notes") || w.equals("discussion") || w.equals("minutes") ? Section.SUMMARY
                        : w.equals("attendees") || w.equals("present") ? Section.ATTENDEES
                        : Section.OTHER;
                continue;
            }
            // An attendee line outside the action and decision lists, when it names at least one person; otherwise
            // the line is read as usual ("- Present: revised pricing to the CFO" under Actions is an action).
            Matcher al = ATTENDEES_LINE.matcher(t);
            if (al.matches() && section != Section.ACTIONS && section != Section.DECISIONS
                    && attendees(al.group(1), line.number(), names, attendees) > 0) {
                continue;
            }
            // A transcript line: "Asha Rao: Action: I will draft section B by 18 Dec". The speaker is a hint for the owner.
            String speaker = null;
            Matcher sp = SPEAKER.matcher(t);
            if (sp.matches() && (ACTION_LINE.matcher(sp.group(2)).matches() || DECISION_LINE.matcher(sp.group(2)).matches())) {
                speaker = sp.group(1);
                t = sp.group(2);
            }
            Matcher a = ACTION_LINE.matcher(t);
            Matcher d = DECISION_LINE.matcher(t);
            if (a.matches()) {
                actions.add(action(a.group(1), speaker, line.number(), names, ctx));
            } else if (d.matches()) {
                decisions.add(decision(d.group(1), line.number(), names));
            } else if (section == Section.ACTIONS) {
                actions.add(action(unbullet(t), null, line.number(), names, ctx));
            } else if (section == Section.DECISIONS) {
                decisions.add(decision(unbullet(t), line.number(), names));
            } else if (section == Section.ATTENDEES) {
                attendees(unbullet(t), line.number(), names, attendees);
            } else if (section == Section.SUMMARY || (section == Section.NONE && !anySummaryHeading)) {
                summary.add(t);
            }
        }
        String s = String.join("\n", summary).strip();
        if (s.length() > 4000) {
            s = s.substring(0, 4000);
        }
        return new Draft(s.isEmpty() ? null : s, decisions, actions, attendees);
    }

    /**
     * Adds the names on one attendee line. A role in brackets or after a dash is dropped ("Asha Rao (Functional
     * lead)"). Each name is matched like an owner; one that matches nobody is kept as written, unmatched. A name
     * already listed is not added twice. Anything longer than five words is not a name and is skipped.
     */
    private static int attendees(String raw, int lineNo, Names names, List<DraftAttendee> out) {
        int found = 0;
        List<String> parts = new ArrayList<>();
        // Commas and semicolons first, then drop a role after a dash, then split on "and", "&" and "/": so "Asha Rao -
        // Head of Sales and Marketing" stays one person.
        for (String seg : raw.replaceAll("\\([^)]*\\)", " ").split("[,;]")) {
            parts.addAll(List.of(NAME_SPLIT.split(seg.replaceAll("\\s[-–].*$", ""))));
        }
        for (String part : parts) {
            String n = part.replaceAll("^@", "").replaceAll("[.:]+$", "").strip();
            if (n.isEmpty() || n.length() > 60 || n.split("\\s+").length > 5) {
                continue;
            }
            found++;
            MinutesReader.Member m = names.match(n);
            Long id = m == null ? null : m.userId();
            boolean dup = out.stream().anyMatch(a -> id != null ? id.equals(a.userId())
                    : a.userId() == null && Names.norm(a.name()).equals(Names.norm(n)));
            if (!dup) {
                out.add(new DraftAttendee(n, id, lineNo));
            }
        }
        return found;
    }

    /** Reads one table from {@code start}; returns the index after it. Only Action/Owner/Due tables become actions. */
    private int readTable(List<MinutesText.Line> lines, int start, Names names, Context ctx,
                          List<DraftAction> actions, List<DraftDecision> decisions) {
        int table = lines.get(start).table();
        int end = start;
        while (end < lines.size() && lines.get(end).isRow() && lines.get(end).table() == table) {
            end++;
        }
        List<String> head = lines.get(start).cells().stream().map(c -> c.toLowerCase(Locale.ROOT)).toList();
        int act = column(head, "action", "task", "what", "item");
        int dec = column(head, "decision");
        int own = column(head, "owner", "who", "assigned to", "responsible");
        int due = column(head, "due", "date", "by when", "deadline", "when");
        int why = column(head, "reason", "why", "rationale");
        int by = column(head, "decided by", "by whom");
        for (int r = start + 1; r < end; r++) {
            MinutesText.Line row = lines.get(r);
            List<String> c = row.cells();
            if (act >= 0 && own >= 0) {
                String text = cell(c, act);
                if (text.isEmpty()) {
                    continue;
                }
                String ownerRaw = cell(c, own);
                String dueRaw = due >= 0 ? cell(c, due) : "";
                MinutesReader.Member m = names.match(ownerRaw);
                actions.add(new DraftAction(text, m == null ? null : m.userId(), blank(ownerRaw),
                        date(dueRaw, ctx.meetingDate()), blank(dueRaw), row.number()));
            } else if (dec >= 0) {
                String text = cell(c, dec);
                if (text.isEmpty()) {
                    continue;
                }
                String byRaw = by >= 0 ? cell(c, by) : "";
                MinutesReader.Member m = names.match(byRaw);
                decisions.add(new DraftDecision(text, m == null ? null : m.userId(), blank(byRaw),
                        why >= 0 ? blank(cell(c, why)) : null, row.number()));
            }
        }
        return end;
    }

    private DraftAction action(String body, String speaker, int lineNo, Names names, Context ctx) {
        String text = body.strip();
        String ownerRaw = null;
        String dueRaw = null;
        // The phrases the reader takes out, as [start, end) spans of text; removed from the action's own text.
        List<int[]> cuts = new ArrayList<>();
        Matcher o = OWNER_TAG.matcher(text);
        if (o.find()) {
            ownerRaw = o.group(1).strip();
            cuts.add(new int[] {o.start(), o.end()});
        }
        Matcher du = DUE_TAG.matcher(text);
        while (du.find()) {
            if (date(du.group(1), ctx.meetingDate()) != null || du.group(0).toLowerCase(Locale.ROOT).startsWith("due")) {
                dueRaw = du.group(1).strip();
                if (wordStart(text, du.start())) {
                    cuts.add(new int[] {du.start(), du.end()});
                }
                break;
            }
        }
        if (ownerRaw == null) {
            Matcher at = AT_NAME.matcher(text);
            Matcher nt = NAME_TO.matcher(text);
            if (at.find()) {
                ownerRaw = at.group(1).strip();
                if (atEdge(text, at.start(), at.end())) {
                    cuts.add(new int[] {at.start(), at.end()}); // "@Li send the list"; "Ask @Li to send" keeps the name
                }
            } else if (nt.matches() && names.match(nt.group(1)) != null) {
                ownerRaw = nt.group(1);
                cuts.add(new int[] {0, nt.start(2)});
            } else if (speaker != null && text.matches("(?i)^(i|i'll|i will|me)\\b.*")) {
                ownerRaw = speaker; // "I will..." in a transcript: the speaker owns it
                Matcher self = SELF.matcher(text);
                if (self.find()) {
                    cuts.add(new int[] {0, self.end()});
                }
            }
        }
        if (dueRaw == null) {
            int[] span = findDateSpan(text, ctx.meetingDate());
            if (span != null) {
                dueRaw = text.substring(span[0], span[1]);
                // A bare date is the due date's phrase only after "on", "by" and the like, or at the end of the line;
                // "Re-run the 30/09/2026 valuation" keeps its date in the text.
                Matcher prep = DATE_PREP.matcher(text.substring(0, span[0]));
                if (prep.find()) {
                    cuts.add(new int[] {prep.start(), span[1]});
                } else if (text.substring(span[1]).matches("[\\s,;:.)\\-–]*")) {
                    cuts.add(new int[] {span[0], span[1]});
                }
            }
        }
        MinutesReader.Member m = names.match(ownerRaw);
        return new DraftAction(without(text, cuts), m == null ? null : m.userId(), blank(ownerRaw),
                date(dueRaw, ctx.meetingDate()), blank(dueRaw), lineNo);
    }

    /**
     * The text with the spans removed and the seams tidied: no empty brackets, doubled or dangling separators. When the
     * start was cut ("Tom Hale to book"), a first word in lower case gets its capital ("Book"); "eMACH" and "iOS" are
     * left alone. Unchanged when nothing was taken out, and kept whole if nothing would be left.
     */
    static String without(String text, List<int[]> cuts) {
        if (cuts.isEmpty()) {
            return text;
        }
        List<int[]> sorted = new ArrayList<>(cuts);
        sorted.sort((a, b) -> Integer.compare(a[0], b[0]));
        StringBuilder sb = new StringBuilder();
        int at = 0;
        for (int[] c : sorted) {
            if (c[0] > at) {
                sb.append(text, at, c[0]);
            }
            at = Math.max(at, c[1]);
        }
        if (at < text.length()) {
            sb.append(text.substring(at));
        }
        String t = sb.toString()
                .replaceAll("\\(\\s*(?:[,;:\\-–]\\s*)*\\)", " ")
                .replaceAll("\\s+", " ")
                .replaceAll(" ([,;:.!?)])", "$1")
                .replaceAll("([,;:\\-–])(?:\\s*[,;:\\-–])+", "$1")
                .replaceAll("^[\\s,;:\\-–]+", "")
                .replaceAll("[\\s,;:\\-–]+$", "")
                .replaceAll("[\\s,;:\\-–]+([.!?])$", "$1")
                .strip();
        if (t.isEmpty() || t.matches("[.!?]+")) {
            return text;
        }
        boolean startCut = sorted.get(0)[0] == 0 || text.substring(0, sorted.get(0)[0]).isBlank();
        return startCut && t.matches("^\\p{Ll}+(?![\\p{L}\\p{N}]).*") ? Character.toUpperCase(t.charAt(0)) + t.substring(1) : t;
    }

    private static boolean wordStart(String text, int i) {
        return i == 0 || !Character.isLetterOrDigit(text.charAt(i - 1));
    }

    /** True when only punctuation or spaces stand between the span and one end of the text. */
    private static boolean atEdge(String text, int start, int end) {
        return text.substring(0, start).matches("[\\s,;:(\\-–]*") || text.substring(end).matches("[\\s,;:).\\-–]*");
    }

    private DraftDecision decision(String body, int lineNo, Names names) {
        String text = body.strip();
        String byRaw = null;
        Matcher by = DECIDED_BY.matcher(text);
        if (by.find()) {
            byRaw = by.group(1).strip();
            text = text.substring(0, by.start()).strip();
        }
        String reason = null;
        Matcher b = BECAUSE.matcher(text);
        if (b.matches() && !b.group(1).isBlank()) {
            text = b.group(1).strip().replaceAll("[,;]$", "");
            reason = b.group(2).strip();
        }
        MinutesReader.Member m = names.match(byRaw);
        return new DraftDecision(text, m == null ? null : m.userId(), blank(byRaw), reason, lineNo);
    }

    // ------------------------------------------------------------------ dates

    /** Where the first date in the text that parses is, as [start, end), or null. */
    private static int[] findDateSpan(String text, LocalDate meeting) {
        for (Pattern p : List.of(ISO, UK, DAY_MONTH, MONTH_DAY)) {
            Matcher m = p.matcher(text);
            while (m.find()) {
                if (date(m.group(), meeting) != null) {
                    return new int[] {m.start(), m.end()};
                }
            }
        }
        return null;
    }

    /**
     * A date written as 2026-12-18, 18/12/2026, 18/12/26, 18 Dec, 18 December 2026 or Dec 18. Without a year, the
     * meeting's year, or the next year when that date is already before the meeting. Weekdays and "next week" are
     * not dates: they stay blank for a person to fill in.
     */
    static LocalDate date(String raw, LocalDate meeting) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String s = raw.strip();
        try {
            Matcher m = ISO.matcher(s);
            if (m.find()) {
                return LocalDate.of(Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), Integer.parseInt(m.group(3)));
            }
            m = UK.matcher(s);
            if (m.find()) {
                int y = Integer.parseInt(m.group(3));
                return LocalDate.of(y < 100 ? 2000 + y : y, Integer.parseInt(m.group(2)), Integer.parseInt(m.group(1)));
            }
            m = DAY_MONTH.matcher(s);
            if (m.find() && month(m.group(2)) != null) {
                return withYear(Integer.parseInt(m.group(1)), month(m.group(2)), m.group(3), meeting);
            }
            m = MONTH_DAY.matcher(s);
            if (m.find() && month(m.group(1)) != null) {
                return withYear(Integer.parseInt(m.group(2)), month(m.group(1)), m.group(3), meeting);
            }
        } catch (java.time.DateTimeException | NumberFormatException e) {
            return null;
        }
        return null;
    }

    private static final Pattern DATE_LINE = Pattern.compile(
            "^\\s*(?:meeting\\s+)?date(?:\\s+of\\s+(?:the\\s+)?meeting)?\\s*[:\\-–]\\s*(.+)$", Pattern.CASE_INSENSITIVE);
    private static final Pattern HAS_YEAR = Pattern.compile("\\b\\d{4}\\b|\\b\\d{1,2}/\\d{1,2}/\\d{2,4}\\b");

    /** The first "Date: ..." line of the minutes that names a full date with its year; else the meeting's own date. */
    static LocalDate writtenDate(MinutesText text, LocalDate meeting) {
        for (MinutesText.Line l : text.lines()) {
            if (l.isRow() || l.text() == null) {
                continue;
            }
            Matcher m = DATE_LINE.matcher(l.text());
            if (m.find() && HAS_YEAR.matcher(m.group(1)).find()) {
                LocalDate d = date(m.group(1), meeting);
                if (d != null) {
                    return d;
                }
            }
        }
        return meeting;
    }

    private static LocalDate withYear(int day, Month month, String year, LocalDate meeting) {
        if (year != null) {
            return LocalDate.of(Integer.parseInt(year), month, day);
        }
        LocalDate base = meeting == null ? LocalDate.now() : meeting;
        LocalDate d = LocalDate.of(base.getYear(), month, day);
        return d.isBefore(base) ? d.plusYears(1) : d;
    }

    private static final Map<String, Month> MONTHS = new HashMap<>();

    static {
        for (Month m : Month.values()) {
            MONTHS.put(m.getDisplayName(TextStyle.FULL, Locale.UK).toLowerCase(Locale.ROOT), m);
            MONTHS.put(m.getDisplayName(TextStyle.SHORT, Locale.UK).toLowerCase(Locale.ROOT).replace(".", ""), m);
        }
        MONTHS.put("sept", Month.SEPTEMBER);
    }

    private static Month month(String s) {
        return MONTHS.get(s.toLowerCase(Locale.ROOT));
    }

    // ------------------------------------------------------------------ names and helpers

    /** Team names, normalised: lower case, single spaces, letters only. */
    static final class Names {
        private final Map<String, MinutesReader.Member> full = new HashMap<>();
        private final Map<String, List<MinutesReader.Member>> first = new HashMap<>();

        Names(List<MinutesReader.Member> team) {
            for (MinutesReader.Member m : team) {
                full.put(norm(m.name()), m);
                full.put(norm(m.login()), m);
                String f = norm(m.name()).split(" ")[0];
                first.computeIfAbsent(f, k -> new ArrayList<>()).add(m);
            }
        }

        MinutesReader.Member match(String raw) {
            if (raw == null || raw.isBlank()) {
                return null;
            }
            String n = norm(raw);
            if (full.containsKey(n)) {
                return full.get(n);
            }
            // A first name alone counts only when exactly one person has it and nobody else's first name starts with
            // it: "Dan" with a Dan and a Daniel on the team is left blank, as a person reading the minutes would.
            List<MinutesReader.Member> f = first.get(n);
            if (f == null || f.size() != 1) {
                return null;
            }
            long similar = first.entrySet().stream().filter(e -> e.getKey().startsWith(n))
                    .mapToLong(e -> e.getValue().size()).sum();
            return similar == 1 ? f.get(0) : null;
        }

        static String norm(String s) {
            return s == null ? "" : s.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]+", " ").strip();
        }
    }

    private static boolean isHeading(String t, String... words) {
        if (t == null) {
            return false;
        }
        Matcher h = HEADING.matcher(t.strip());
        if (!h.matches()) {
            return false;
        }
        String w = h.group(1).toLowerCase(Locale.ROOT);
        for (String x : words) {
            if (w.equals(x)) {
                return true;
            }
        }
        return false;
    }

    private static int column(List<String> head, String... names) {
        for (String n : names) {
            for (int i = 0; i < head.size(); i++) {
                if (head.get(i).equals(n) || head.get(i).startsWith(n)) {
                    return i;
                }
            }
        }
        return -1;
    }

    private static String cell(List<String> cells, int i) {
        return i >= 0 && i < cells.size() && cells.get(i) != null ? cells.get(i).strip() : "";
    }

    private static String unbullet(String t) {
        Matcher b = BULLET.matcher(t);
        return b.matches() ? b.group(1).strip() : t;
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
