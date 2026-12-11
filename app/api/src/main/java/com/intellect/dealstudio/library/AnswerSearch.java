package com.intellect.dealstudio.library;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.StringJoiner;

import org.springframework.stereotype.Component;

/**
 * How the library finds answers. This first version is a plain LIKE over the topic, the question and the answer
 * text, word by word: every word must appear ({@link Mode#ALL}, the library screen) or any of them, ranked by how many
 * appear ({@link Mode#ANY}, the workbench's lookup for one requirement line).
 *
 * <p>Oracle Text comes later: a CONTAINS index on the same three columns. It slots in behind this same interface
 * (one class that builds the condition and the ranking), so nothing above it changes.</p>
 */
@Component
public class AnswerSearch {

    public enum Mode { ALL, ANY }

    /** A WHERE fragment over {@code DS_LIB_ANSWER a} with its named parameters. Empty when there is no query. */
    public record Condition(String sql, Map<String, Object> params) {
    }

    /** Short, common words that say nothing about the topic. */
    private static final Set<String> STOP = Set.of("the", "and", "for", "with", "that", "this", "shall", "should",
            "must", "will", "can", "are", "its", "our", "your", "from", "each", "any", "all", "not", "has", "have", "able",
            "support", "system", "solution", "provide", "allow", "allows", "bank", "bank's", "you", "does", "how", "what",
            "which", "who", "when", "where", "into", "per", "also", "than", "them", "they", "their", "there", "been", "being");
    private static final int MAX_WORDS = 8;

    /**
     * The words of a query worth searching on, lower case, in order, without repeats. A person's own search keeps every
     * word of two letters or more; a requirement line drops the filler words every requirement carries.
     */
    public List<String> words(String query, Mode mode) {
        if (query == null) {
            return List.of();
        }
        Set<String> out = new LinkedHashSet<>();
        for (String w : query.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}'-]+")) {
            String t = w.replaceAll("^['-]+|['-]+$", "");
            boolean keep = mode == Mode.ALL ? t.length() >= 2 : t.length() >= 3 && !STOP.contains(t);
            if (keep) {
                out.add(t);
            }
            if (out.size() == MAX_WORDS) {
                break;
            }
        }
        return new ArrayList<>(out);
    }

    public Condition condition(String query, Mode mode) {
        List<String> words = words(query, mode);
        if (words.isEmpty()) {
            return new Condition("", Map.of());
        }
        Map<String, Object> params = new LinkedHashMap<>();
        StringJoiner all = new StringJoiner(mode == Mode.ALL ? " AND " : " OR ", "(", ")");
        for (int i = 0; i < words.size(); i++) {
            String p = "w" + i;
            params.put(p, "%" + escape(words.get(i)) + "%");
            all.add("(LOWER(a.TOPIC) LIKE :" + p + " ESCAPE '\\' OR LOWER(a.QUESTION) LIKE :" + p
                    + " ESCAPE '\\' OR LOWER(a.ANSWER_TEXT) LIKE :" + p + " ESCAPE '\\')");
        }
        return new Condition(all.toString(), params);
    }

    /** How well an answer matches: two for each word in the topic or question, one for each in the answer text. */
    public int score(List<String> words, String topic, String question, String answer) {
        String head = ((topic == null ? "" : topic) + " " + (question == null ? "" : question)).toLowerCase(Locale.ROOT);
        String body = answer == null ? "" : answer.toLowerCase(Locale.ROOT);
        int s = 0;
        for (String w : words) {
            s += head.contains(w) ? 2 : body.contains(w) ? 1 : 0;
        }
        return s;
    }

    private static String escape(String w) {
        return w.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
