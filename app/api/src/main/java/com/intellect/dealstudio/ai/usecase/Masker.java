package com.intellect.dealstudio.ai.usecase;

import java.net.URI;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.node.TextNode;
import com.intellect.dealstudio.ai.usecase.context.UseCaseContextDao;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * Deterministic per-request pseudonymisation (AI use-case framework, 11-Dec-2026).
 *
 * Spec v0.2 BR-08 "No sensitive data in external models or traces without approved contractual and security
 * controls" and 6.4 "Redact sensitive content from ordinary logs". Before a prompt leaves the platform, the
 * prospect's identity is replaced by stable tokens such as {@code [[ORG_1]]}, {@code [[PERSON_2]]},
 * {@code [[EMAIL_1]]}; the provider's answer is unmasked before it is persisted.
 *
 * Dictionary (from the canonical spine, for the request's organisation / opportunity / bid): organisation legal
 * and display names, aliases, domain and website host, the opportunity / bid account and contact names, every
 * contact's full name, surname (4+ letters), email and phone, and the bid's RFP file names. Regex on top: any e-mail address, phone numbers
 * (international "+..." or grouped 3-5/3-4/3-4 digits) and any run of 9+ digits (account / id numbers).
 *
 * The map lives only inside one {@link Session} object for one request. It is NEVER persisted or logged
 * (DS_AI_CONTEXT_PACK stores the masked prompt and only a count of pseudonyms).
 */
@Component
public class Masker {

    static final Pattern EMAIL = Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
    static final Pattern PHONE = Pattern.compile(
            "\\+\\d[\\d ().-]{6,}\\d|(?<![\\w\\[])\\(?\\d{3,5}\\)?[ .-]\\d{3,4}[ .-]\\d{3,4}(?![\\w\\]])");
    static final Pattern LONG_NUMBER = Pattern.compile("(?<![\\w\\[])\\d{9,}(?![\\w\\]])");
    static final Pattern TOKEN = Pattern.compile("\\[\\[(ORG|DOMAIN|PERSON|EMAIL|PHONE|NUM)_\\d+]]");

    private final SpineDao spine;
    private final UseCaseContextDao dao;
    private final ObjectMapper json;

    public Masker(SpineDao spine, UseCaseContextDao dao, ObjectMapper json) {
        this.spine = spine;
        this.dao = dao;
        this.json = json;
    }

    /** Builds the request's dictionary from the spine. The returned session holds the only copy of the map. */
    public Session sessionFor(UseCaseScope scope) {
        Session s = new Session();
        if (scope.orgId() != null) {
            spine.organisation(scope.orgId()).ifPresent(org -> {
                s.addTerm("ORG", (String) org.get("legalName"));
                s.addTerm("ORG", (String) org.get("displayName"));
                s.addTerm("DOMAIN", (String) org.get("domain"));
                s.addTerm("DOMAIN", host((String) org.get("websiteUrl")));
            });
            try {
                JsonNode aliases = json.readTree(dao.organisationAliasesJson(scope.orgId()));
                if (aliases != null && aliases.isArray()) aliases.forEach(a -> s.addTerm("ORG", a.asText(null)));
            } catch (Exception ignored) {
                // A malformed alias list never blocks masking of the other terms.
            }
            for (Map<String, Object> c : dao.allContactsForMasking(scope.orgId())) {
                s.addPerson((String) c.get("fullName"));
                s.addTerm("EMAIL", (String) c.get("email"));
                s.addTerm("PHONE", (String) c.get("phone"));
            }
        }
        if (scope.oppRef() != null) {
            spine.opportunitySummary(scope.oppRef()).ifPresent(o -> {
                s.addTerm("ORG", (String) o.get("accountName"));
                s.addPerson((String) o.get("contactName"));
            });
        }
        if (scope.bidId() != null) {
            dao.bidLinks(scope.bidId()).ifPresent(b -> s.addTerm("ORG", (String) b.get("accountName")));
            // 12-Dec-2026 (research wave A03/A05, BR-08): RFP file names often embed the client name with "_" between
            // words, which no name term matches; the whole file name is masked as one FILE term.
            dao.rfpImportFileNames(scope.bidId()).forEach(f -> s.addTerm("FILE", f));
        }
        return s;
    }

    private static String host(String url) {
        if (url == null || url.isBlank()) return null;
        try {
            String h = URI.create(url.trim()).getHost();
            return h == null ? null : h.replaceFirst("^www\\.", "");
        } catch (Exception e) {
            return null;
        }
    }

    /** One request's masking map. Not thread-shared, not persisted. */
    public static final class Session {
        private final Map<String, String> termToToken = new LinkedHashMap<>();
        private final Map<String, String> tokenToValue = new LinkedHashMap<>();
        private final Map<String, Integer> counters = new LinkedHashMap<>();

        void addPerson(String fullName) {
            if (fullName == null || fullName.isBlank()) return;
            addTerm("PERSON", fullName);
            String[] parts = fullName.trim().split("\\s+");
            if (parts.length > 1 && parts[parts.length - 1].length() >= 4) addTerm("PERSON", parts[parts.length - 1]);
        }

        void addTerm(String kind, String value) {
            if (value == null) return;
            String v = value.trim();
            if (v.length() < 3) return;
            String key = v.toLowerCase();
            if (termToToken.containsKey(key)) return;
            termToToken.put(key, token(kind, v));
        }

        private String token(String kind, String value) {
            int n = counters.merge(kind, 1, Integer::sum);
            String t = "[[" + kind + "_" + n + "]]";
            tokenToValue.put(t, value);
            return t;
        }

        /** Number of pseudonyms in use (persisted as a count only). */
        public int size() {
            return tokenToValue.size();
        }

        /** Masks e-mails first (so no local part leaks), then the dictionary longest-first, then phones / numbers. */
        public String mask(String text) {
            if (text == null || text.isEmpty()) return text;
            String out = replaceRegex(text, EMAIL, "EMAIL");
            List<Map.Entry<String, String>> terms = new ArrayList<>(termToToken.entrySet());
            terms.sort(Comparator.comparingInt((Map.Entry<String, String> e) -> e.getKey().length()).reversed());
            for (Map.Entry<String, String> e : terms) {
                // 12-Dec-2026 (AI use-case framework, BR-08): "[" before and "_" after are excluded too, so a short
                // dictionary term such as an alias "Org" or a surname "Email" cannot match INSIDE a token already
                // placed ("[[ORG_1]]", "[[EMAIL_2]]") and corrupt it (which would break unmasking).
                Pattern p = Pattern.compile("(?<![A-Za-z0-9\\[])" + Pattern.quote(e.getKey()) + "(?![A-Za-z0-9_])",
                        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
                out = p.matcher(out).replaceAll(Matcher.quoteReplacement(e.getValue()));
            }
            out = replaceRegex(out, PHONE, "PHONE");
            out = replaceRegex(out, LONG_NUMBER, "NUM");
            return out;
        }

        private String replaceRegex(String text, Pattern p, String kind) {
            Matcher m = p.matcher(text);
            StringBuilder sb = new StringBuilder();
            while (m.find()) {
                String found = m.group();
                if (TOKEN.matcher(found).matches()) {
                    m.appendReplacement(sb, Matcher.quoteReplacement(found));
                    continue;
                }
                String key = found.toLowerCase();
                String tok = termToToken.get(key);
                if (tok == null) {
                    tok = token(kind, found);
                    termToToken.put(key, tok);
                }
                m.appendReplacement(sb, Matcher.quoteReplacement(tok));
            }
            m.appendTail(sb);
            return sb.toString();
        }

        public String unmask(String text) {
            if (text == null || text.indexOf("[[") < 0) return text;
            Matcher m = TOKEN.matcher(text);
            StringBuilder sb = new StringBuilder();
            while (m.find()) {
                String v = tokenToValue.get(m.group());
                m.appendReplacement(sb, Matcher.quoteReplacement(v == null ? m.group() : v));
            }
            m.appendTail(sb);
            return sb.toString();
        }

        /** Deep-masks every string value of a JSON tree (the context handed to a provider), returning a new tree. */
        public JsonNode mask(JsonNode node) {
            if (node == null) return null;
            if (node.isTextual()) return TextNode.valueOf(mask(node.asText()));
            if (node.isArray()) {
                ArrayNode a = ((ArrayNode) node).arrayNode();
                node.forEach(child -> a.add(mask(child)));
                return a;
            }
            if (node.isObject()) {
                ObjectNode o = ((ObjectNode) node).objectNode();
                node.fields().forEachRemaining(e -> o.set(e.getKey(), mask(e.getValue())));
                return o;
            }
            return node;
        }

        /** Deep-unmasks every string value (and object key) of a JSON tree, returning a new tree. */
        public JsonNode unmask(JsonNode node) {
            if (node == null) return null;
            if (node.isTextual()) return TextNode.valueOf(unmask(node.asText()));
            if (node.isArray()) {
                ArrayNode a = ((ArrayNode) node).arrayNode();
                node.forEach(child -> a.add(unmask(child)));
                return a;
            }
            if (node.isObject()) {
                ObjectNode o = ((ObjectNode) node).objectNode();
                node.fields().forEachRemaining(e -> o.set(unmask(e.getKey()), unmask(e.getValue())));
                return o;
            }
            return node;
        }

        /** The original values covered (for tests: assert none of them reaches a provider). */
        public Set<String> originalValues() {
            return new LinkedHashSet<>(tokenToValue.values());
        }
    }
}
