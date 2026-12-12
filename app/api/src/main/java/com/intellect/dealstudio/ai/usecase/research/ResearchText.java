package com.intellect.dealstudio.ai.usecase.research;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;

/**
 * Small deterministic text helpers shared by the research fixture strategies (A01-A06, A10) and their output
 * handlers (AI use-case framework, research wave, 12-Dec-2026).
 *
 * Everything here works on the context exactly as a model sees it ({"items":[{key, source, locator, data}]}),
 * masked under MASK, so pseudonym tokens such as [[ORG_1]] pass through untouched. No randomness, no clock.
 */
public final class ResearchText {

    private ResearchText() {}

    /** Words ignored when comparing two texts for overlap. */
    private static final Set<String> STOP = Set.of(
            "the", "and", "for", "with", "from", "that", "this", "into", "their", "they", "have", "will", "shall", "must",
            "should", "within", "across", "over", "under", "more", "less", "than", "each", "every", "also", "such",
            "client", "clients", "bank", "banks", "platform", "solution", "system", "systems", "support", "required",
            "requirement", "provide", "using", "based", "need", "needs", "able", "full", "only", "other", "where",
            "which", "when", "what", "being", "been", "were", "your", "ours", "ourselves", "about", "after", "before");

    private static final Pattern WORD = Pattern.compile("[a-z0-9]+");

    /** Items of one source, in pack order. */
    public static List<JsonNode> items(JsonNode ctx, String source) {
        List<JsonNode> out = new ArrayList<>();
        for (JsonNode i : ctx.path("items")) {
            if (source.equals(i.path("source").asText())) out.add(i);
        }
        return out;
    }

    public static JsonNode first(JsonNode ctx, String source) {
        List<JsonNode> l = items(ctx, source);
        return l.isEmpty() ? null : l.get(0);
    }

    /** A data field as trimmed text, or null when missing, JSON null or blank. */
    public static String s(JsonNode item, String field) {
        if (item == null) return null;
        JsonNode v = item.path("data").path(field);
        if (v.isMissingNode() || v.isNull()) return null;
        String t = v.isTextual() ? v.asText() : v.toString();
        t = t.trim();
        return t.isEmpty() ? null : t;
    }

    public static String key(JsonNode item) {
        return item.path("key").asText();
    }

    /**
     * Splits free text (pain points, win themes, competitive edge) into clauses on sentence ends, semicolons, new
     * lines and commas. Clauses shorter than 4 characters are dropped; order is kept; duplicates removed.
     */
    public static List<String> clauses(String text) {
        List<String> out = new ArrayList<>();
        if (text == null) return out;
        for (String c : text.split("[;\\n]|\\.(\\s|$)|,\\s+")) {
            String t = c.trim().replaceAll("\\.$", "").trim();
            if (t.length() >= 4 && out.stream().noneMatch(o -> o.equalsIgnoreCase(t))) out.add(t);
        }
        return out;
    }

    /** Significant lower-case words (4+ letters, not a stop word). */
    public static Set<String> words(String text) {
        Set<String> out = new LinkedHashSet<>();
        if (text == null) return out;
        var m = WORD.matcher(text.toLowerCase(Locale.ROOT));
        while (m.find()) {
            String w = m.group();
            if (w.length() >= 4 && !STOP.contains(w)) out.add(stem(w));
        }
        return out;
    }

    /** Crude, deterministic stem so "onboarding" meets "onboard" and "checks" meets "check". */
    static String stem(String w) {
        for (String suf : List.of("ing", "ed", "es", "s")) {
            if (w.length() > suf.length() + 3 && w.endsWith(suf)) return w.substring(0, w.length() - suf.length());
        }
        return w;
    }

    /** Shared significant words between two texts. */
    public static Set<String> overlap(String a, String b) {
        Set<String> x = words(a);
        x.retainAll(words(b));
        return x;
    }

    public static boolean containsIgnoreCase(String hay, String needle) {
        return hay != null && needle != null && hay.toLowerCase(Locale.ROOT).contains(needle.toLowerCase(Locale.ROOT));
    }

    public static boolean anyMatch(String text, Pattern p) {
        return text != null && p.matcher(text).find();
    }

    public static String clip(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max - 1) + "…";
    }

    public static ArrayNode strings(ArrayNode arr, Iterable<String> values) {
        values.forEach(arr::add);
        return arr;
    }

    /** First theme (in map order) whose regex hits the text, else the fallback. */
    public static String classify(String text, Map<String, Pattern> rules, String fallback) {
        if (text == null) return fallback;
        for (Map.Entry<String, Pattern> e : rules.entrySet()) {
            if (e.getValue().matcher(text).find()) return e.getKey();
        }
        return fallback;
    }

    /** Case-insensitive word-start pattern from alternatives. */
    public static Pattern pattern(String... alternatives) {
        return Pattern.compile("\\b(" + String.join("|", alternatives) + ")", Pattern.CASE_INSENSITIVE);
    }

    /** Ordered map literal helper. */
    @SafeVarargs
    public static <V> Map<String, V> ordered(Map.Entry<String, V>... entries) {
        Map<String, V> m = new LinkedHashMap<>();
        for (Map.Entry<String, V> e : entries) m.put(e.getKey(), e.getValue());
        return m;
    }

    /** Text values of a JSON string array. */
    public static List<String> texts(JsonNode arr) {
        List<String> out = new ArrayList<>();
        if (arr != null) arr.forEach(x -> out.add(x.asText()));
        return out;
    }
}
