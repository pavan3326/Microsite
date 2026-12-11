package com.intellect.dealstudio.library;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

/**
 * The client-name check for library wording. It is the bid workbench's name check widened to the whole library: the
 * workbench flags a line that mentions another client (DS_BID_REQUIREMENT_LINE.NAME_FOUND, matched the way
 * BidService.mentions does, case and spacing ignored); here every client name we know is looked for, because a library
 * answer will be read by every future bank.
 *
 * <p>Names we know: every bid and opportunity account, every name the workbench check has found, and every proof
 * client. A bank is often called by its short name, so "Northgate Mutual Bank" is also found as "Northgate": the name
 * without its generic ending (Bank, Private Bank, Building Society and so on), when what is left is at least four
 * letters.</p>
 */
@Component
public class NameCheck {

    private static final Pattern ENDING = Pattern.compile(
            "(?i)\\s+(private bank|mutual bank|trust bank|merchant bank|cooperative bank|co-operative bank|building society|"
                    + "bank plc|bank|wealth|plc|limited|ltd|group)$");
    /** What a promoted answer says instead of the client's name. */
    static final String NEUTRAL = "the bank";

    private final LibraryDao dao;

    public NameCheck(LibraryDao dao) {
        this.dao = dao;
    }

    /** The client names (full form) the text mentions, in the order we know them. */
    public List<String> find(String text) {
        return find(text, dao.knownClientNames());
    }

    static List<String> find(String text, List<String> known) {
        Set<String> out = new LinkedHashSet<>();
        if (text == null || text.isBlank()) {
            return List.of();
        }
        for (String name : known) {
            for (String form : forms(name)) {
                if (pattern(form).matcher(text).find()) {
                    out.add(name.strip());
                    break;
                }
            }
        }
        return new ArrayList<>(out);
    }

    /** The text with every known client name replaced by "the bank", capitalised at the start of a sentence. */
    public String scrub(String text) {
        return scrub(text, dao.knownClientNames());
    }

    static String scrub(String text, List<String> known) {
        if (text == null) {
            return null;
        }
        List<String> forms = new ArrayList<>();
        known.forEach(n -> forms.addAll(forms(n)));
        forms.sort(Comparator.comparingInt(String::length).reversed());
        String out = text;
        for (String f : forms) {
            Matcher m = pattern(f).matcher(out);
            StringBuilder sb = new StringBuilder();
            while (m.find()) {
                boolean start = startsSentence(out, m.start());
                m.appendReplacement(sb, Matcher.quoteReplacement(start ? "The bank" : NEUTRAL));
            }
            m.appendTail(sb);
            out = sb.toString();
        }
        return out.replace("the bank's bank", "the bank").replace("The bank's bank", "The bank");
    }

    /** The full name and, when it is distinctive enough, the short name. */
    static List<String> forms(String name) {
        List<String> out = new ArrayList<>();
        if (name == null || name.isBlank()) {
            return out;
        }
        String full = name.strip().replaceAll("\\s+", " ");
        out.add(full);
        String shortName = full;
        Matcher m = ENDING.matcher(shortName);
        while (m.find()) {
            shortName = shortName.substring(0, m.start()).strip();
            m = ENDING.matcher(shortName);
        }
        if (!shortName.equals(full) && shortName.replaceAll("[^\\p{L}]", "").length() >= 4
                && !COMMON.contains(shortName.toLowerCase(Locale.ROOT))) {
            out.add(shortName);
        }
        return out;
    }

    /**
     * Short names that are ordinary words. "Standard Bank" shortened to "standard" would flag "the industry standard",
     * so a short name on this list is not looked for on its own; the full name still is (code review 9 Dec 2026). Keep
     * in step with COMMON_SHORT in the stand-in.
     */
    static final java.util.Set<String> COMMON = java.util.Set.of(("standard national global first united international commercial"
            + " general central royal private capital city state union federal investment investments asset assets trust mutual"
            + " premier prime pacific eastern western northern southern islamic community savings security secure digital direct"
            + " summit alliance heritage").split(" "));

    private static Pattern pattern(String form) {
        String[] parts = form.toLowerCase(Locale.ROOT).split(" ");
        StringBuilder re = new StringBuilder("(?iu)(?<![\\p{L}\\p{N}])");
        for (int i = 0; i < parts.length; i++) {
            if (i > 0) {
                re.append("\\s+");
            }
            re.append(Pattern.quote(parts[i]));
        }
        re.append("(?![\\p{L}\\p{N}])");
        return Pattern.compile(re.toString());
    }

    private static boolean startsSentence(String text, int at) {
        int i = at - 1;
        while (i >= 0 && Character.isWhitespace(text.charAt(i))) {
            i--;
        }
        return i < 0 || ".!?:".indexOf(text.charAt(i)) >= 0;
    }
}
