package com.intellect.dealstudio.ai.usecase.rfp;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition;
import com.intellect.dealstudio.ai.usecase.provider.FixtureStrategy;

/**
 * A07 deterministic fixture: parses and classifies the ACTUAL imported RFP rows by rules
 * (AI use-case framework, 11-Dec-2026).
 *
 * Replaces the old A07 path that inserted the same fake requirement ("multi-entity auditability and regional
 * data residency", REQ-SEC-01) on every run. Requirement source: Digital Experts spec v0.2
 *   - AI-18: one candidate per row, with its locator; EMPTY and NOT_A_REQUIREMENT reported, never dropped
 *     ("no silent omission").
 *   - AI-19: "classify functional, technical, security, regulatory or commercial", "allow multi-label and
 *     unclassified", "suggest product and owner", "low-evidence items go to triage"; acceptance "a requirement
 *     covering SSO and audit is assigned both relevant categories" (SSO -> SECURITY, audit -> REGULATORY).
 * The brief adds NON_FUNCTIONAL and LEGAL. Rules, all on the row's own words (+ its section heading):
 *   1. blank text -> EMPTY / UNCLASSIFIED / TRIAGE.
 *   2. no obligation language and a short or colon-ended line -> NOT_A_REQUIREMENT / UNCLASSIFIED / TRIAGE.
 *   3. every category whose keyword list hits is assigned (multi-label); the rationale names the hits.
 *   4. obligation language but no category keyword -> FUNCTIONAL (rationale says it was the default).
 *   5. no obligation language and no keyword -> UNCLASSIFIED / TRIAGE.
 *   6. owner role from the category with most hits (tie broken LEGAL > COMMERCIAL > SECURITY > REGULATORY >
 *      NON_FUNCTIONAL > TECHNICAL > FUNCTIONAL): LEGAL, COMMERCIAL -> LEG; SECURITY, TECHNICAL -> TEC;
 *      NON_FUNCTIONAL -> SIZ; REGULATORY, FUNCTIONAL -> FNL (template owner roles of V110).
 *   7. compound = two or more shall/must obligations, or "shall ... and shall" style; flagged, not split (AI-20).
 *   8. product_ids = the single product in scope when exactly one; otherwise empty (fit is A08's job).
 *   9. identical normalised text in two rows -> warning naming both rows.
 * The input is the masked context, exactly what a live model sees; pseudonym tokens pass through untouched.
 */
@Component
public class A07FixtureStrategy implements FixtureStrategy {

    static final Pattern OBLIGATION = Pattern.compile(
            "\\b(shall|must|should|will|required|requires|require|needs? to|is expected to|are expected to|mandatory|provide|support|ensure|allow|enable)\\b",
            Pattern.CASE_INSENSITIVE);
    static final Pattern STRONG_MODAL = Pattern.compile("\\b(shall|must)\\b", Pattern.CASE_INSENSITIVE);

    /** Category -> keyword regexes (word-start match, case-insensitive). Order = tie-break precedence. */
    static final Map<String, List<String>> KEYWORDS = new LinkedHashMap<>();

    static {
        KEYWORDS.put("LEGAL", List.of("contract", "liabilit", "indemn", "governing law", "laws of", "warrant", "escrow",
                "intellectual property", "termination", "jurisdiction", "data processing agreement", "confidentiality",
                "non-disclosure", "nda", "insurance cover"));
        KEYWORDS.put("COMMERCIAL", List.of("price", "pricing", "fee", "fees", "cost", "costs", "licen", "payment", "invoice",
                "discount", "commercial", "rate card", "day rate", "tco", "subscription", "currency of the bid", "budget"));
        KEYWORDS.put("SECURITY", List.of("security", "secure", "encrypt", "sso", "single sign-on", "single sign on",
                "authenticat", "mfa", "multi-factor", "two-factor", "password", "access control", "role-based", "rbac",
                "penetration", "vulnerabilit", "iso 27001", "soc 2", "firewall", "privileged", "cyber", "tls"));
        KEYWORDS.put("REGULATORY", List.of("regulat", "complian", "mifid", "fca", "gdpr", "kyc", "aml", "anti-money",
                "sanction", "fatca", "crs", "suitability", "consumer duty", "audit", "data residency", "residency",
                "record keeping", "record-keeping", "sebi", "mas ", "ifsca", "shariah"));
        KEYWORDS.put("NON_FUNCTIONAL", List.of("performance", "response time", "throughput", "availability", "uptime",
                "sla", "scalab", "volume", "concurrent", "latency", "disaster recovery", "backup", "rto", "rpo", "capacity",
                "sized", "sizing", "peak", "load test", "within \\d+ (seconds|minutes|hours)", "\\d+(\\.\\d+)?\\s?%",
                "resilien", "failover"));
        KEYWORDS.put("TECHNICAL", List.of("api", "apis", "integrat", "interface", "architecture", "cloud", "hosting",
                "hosted", "database", "deploy", "environment", "microservice", "infrastructure", "file feed", "swift",
                "message queue", "batch", "on-premise", "on premise", "kubernetes", "container", "web service", "rest"));
        KEYWORDS.put("FUNCTIONAL", List.of("onboard", "portfolio", "order", "rebalanc", "report", "statement", "dashboard",
                "workflow", "screen", "user", "users", "client", "adviser", "advisor", "trade", "trading", "holding", "goal", "goals",
                "proposal", "alert", "notification", "corporate action", "valuation", "risk profil"));
    }

    private static final Map<String, Pattern> PATTERNS = new LinkedHashMap<>();

    static {
        // Keywords of 5+ letters match as word stems ("licen" -> licence, licensing); short ones (sso, api, fee,
        // rest) must end at a word boundary so "fee" does not hit "file feed" and "rest" does not hit "restrict".
        KEYWORDS.forEach((cat, words) -> PATTERNS.put(cat, Pattern.compile(
                "(?<![a-z])(" + String.join("|", words.stream()
                        .map(w -> w.matches("[a-z]{1,4}") ? w + "\\b" : w).toList()) + ")",
                Pattern.CASE_INSENSITIVE)));
    }

    private static final Map<String, String> OWNER = Map.of(
            "LEGAL", "LEG", "COMMERCIAL", "LEG", "SECURITY", "TEC", "TECHNICAL", "TEC",
            "NON_FUNCTIONAL", "SIZ", "REGULATORY", "FNL", "FUNCTIONAL", "FNL");

    private final ObjectMapper json;

    public A07FixtureStrategy(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "A07";
    }

    @Override
    public JsonNode generate(UseCaseDefinition definition, JsonNode maskedContext) {
        List<JsonNode> rows = new ArrayList<>();
        List<String> products = new ArrayList<>();
        for (JsonNode item : maskedContext.path("items")) {
            String src = item.path("source").asText();
            if ("RFP_ROWS".equals(src)) rows.add(item);
            if ("OPPORTUNITY_PRODUCTS".equals(src)) products.add(item.path("data").path("productCode").asText());
        }

        ObjectNode out = json.createObjectNode();
        ArrayNode candidates = out.putArray("candidates");
        ArrayNode warnings = out.putArray("warnings");
        Map<String, String> seenText = new LinkedHashMap<>();
        int compound = 0;

        for (JsonNode row : rows) {
            String key = row.path("key").asText();
            JsonNode d = row.path("data");
            String text = d.path("requirementText").isNull() ? "" : d.path("requirementText").asText("").trim();
            String section = d.path("sectionText").isNull() ? "" : d.path("sectionText").asText("");
            String lineRef = d.path("lineRef").isNull() ? null : d.path("lineRef").asText(null);

            ObjectNode c = candidates.addObject();
            c.put("source_ref", key);
            if (lineRef == null || lineRef.isBlank()) c.putNull("requirement_code"); else c.put("requirement_code", lineRef);
            c.put("raw_text", text);
            ArrayNode cats = c.putArray("category_ids");
            ArrayNode prods = c.putArray("product_ids");

            if (text.isEmpty()) {
                c.put("extraction_status", "EMPTY");
                cats.add("UNCLASSIFIED");
                c.putNull("suggested_owner_role");
                c.put("is_compound", false);
                c.put("rationale", "Row has no requirement text; reported so nothing is silently dropped.");
                c.put("review_status", "TRIAGE");
                continue;
            }

            boolean obligation = OBLIGATION.matcher(text).find();
            if (!obligation && (text.endsWith(":") || text.split("\\s+").length <= 6)) {
                c.put("extraction_status", "NOT_A_REQUIREMENT");
                cats.add("UNCLASSIFIED");
                c.putNull("suggested_owner_role");
                c.put("is_compound", false);
                c.put("rationale", "No obligation language and reads as a heading or note (" + text.split("\\s+").length + " words).");
                c.put("review_status", "TRIAGE");
                continue;
            }

            // Multi-label classification on the row text, plus its section heading.
            Map<String, Set<String>> hits = new LinkedHashMap<>();
            String haystack = text + " \n " + section;
            PATTERNS.forEach((cat, p) -> {
                Matcher m = p.matcher(haystack);
                Set<String> words = new LinkedHashSet<>();
                while (m.find()) words.add(m.group(1).toLowerCase(Locale.ROOT).trim());
                if (!words.isEmpty()) hits.put(cat, words);
            });

            String rationale;
            String review;
            if (hits.isEmpty() && obligation) {
                hits.put("FUNCTIONAL", Set.of());
                rationale = "Obligation language but no category keyword; classified FUNCTIONAL by default.";
                review = "PROPOSED";
            } else if (hits.isEmpty()) {
                rationale = "No obligation language and no category keyword; left unclassified for triage.";
                review = "TRIAGE";
            } else {
                List<String> parts = new ArrayList<>();
                hits.forEach((cat, words) -> parts.add(cat + " (" + String.join(", ", words) + ")"));
                rationale = "Keywords: " + String.join("; ", parts) + ".";
                review = "PROPOSED";
            }

            c.put("extraction_status", "EXTRACTED");
            if (hits.isEmpty()) {
                cats.add("UNCLASSIFIED");
                c.putNull("suggested_owner_role");
            } else {
                hits.keySet().forEach(cats::add);
                String primary = null;
                int best = -1;
                for (String cat : KEYWORDS.keySet()) { // precedence order
                    if (!hits.containsKey(cat)) continue;
                    int n = hits.get(cat).size();
                    if (n > best) {
                        best = n;
                        primary = cat;
                    }
                }
                c.put("suggested_owner_role", OWNER.get(primary));
            }

            Matcher modal = STRONG_MODAL.matcher(text);
            int modals = 0;
            while (modal.find()) modals++;
            boolean isCompound = modals >= 2;
            c.put("is_compound", isCompound);
            if (isCompound) compound++;

            if (products.size() == 1) prods.add(products.get(0));

            c.put("rationale", rationale.length() > 900 ? rationale.substring(0, 900) : rationale);
            c.put("review_status", review);

            String norm = text.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9\\[\\]_]+", " ").trim();
            String firstKey = seenText.putIfAbsent(norm, key);
            if (firstKey != null) {
                warnings.add(key + " repeats the text of " + firstKey + " (possible duplicate row).");
            }
        }
        if (compound > 0) {
            warnings.add(compound + " row(s) hold more than one obligation; decompose them before fit-gap (AI-20).");
        }
        if (products.size() > 1) {
            warnings.add(products.size() + " products are in scope; product suggestion left to fit-gap review (A08).");
        }
        return out;
    }
}
