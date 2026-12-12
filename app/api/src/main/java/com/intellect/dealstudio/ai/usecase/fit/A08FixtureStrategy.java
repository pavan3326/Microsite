package com.intellect.dealstudio.ai.usecase.fit;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition;
import com.intellect.dealstudio.ai.usecase.delivery.MaskedContext;
import com.intellect.dealstudio.ai.usecase.delivery.TextMatch;
import com.intellect.dealstudio.ai.usecase.provider.FixtureStrategy;

/**
 * A08 deterministic fixture: multi-product fit-gap computed from the masked context (branch
 * feat/ai-usecases-delivery, 12-Dec-2026). It replaces the templated branch that wrote one UNKNOWN row per product
 * with a made-up "REQ-CAP-0n" requirement.
 *
 * Rules (spec v0.2 AI-23 unless stated), for every REQUIREMENT_LINES item x every OPPORTUNITY_PRODUCTS item:
 *   1. Evidence = LIBRARY_ANSWERS items of THAT product only (AI-13 "only valid catalogue IDs"; multi-product).
 *   2. Score each answer by the share of the requirement's terms found in topic + question + answer text
 *      ({@link TextMatch}); keep answers scoring >= 0.20, best first, at most two.
 *   3. No requirement text, or no answer >= 0.20 -> UNKNOWN / UNKNOWN, no evidence ("missing release evidence means
 *      unknown"; "unknown when evidence insufficient").
 *   4. Best answer's release later than the product's candidate release -> UNKNOWN / UNKNOWN with the release as a
 *      dependency ("roadmap does not mean available"; acceptance: a future-release feature is not standard now).
 *   5. Best answer says the capability is not supported ("No.", "not supported", "does not support",
 *      "not available") -> GAP / GAP with that answer as evidence.
 *   6. Fit class from the answer wording: integrat / interface / API / adapter / feed -> INTEGRATION;
 *      custom / bespoke / extension / build -> CUSTOMISATION; configur / parameter / set up -> CONFIGURATION;
 *      otherwise STANDARD.
 *   7. Score >= 0.45 and class STANDARD or CONFIGURATION -> FIT. INTEGRATION or CUSTOMISATION -> PARTIAL with a
 *      dependency. Score 0.20-0.45 -> PARTIAL with the uncovered terms as unmet obligations ("partial fit records
 *      unmet obligations").
 *   8. reviewOverdue evidence caps FIT at PARTIAL and is listed as unresolved.
 */
@Component
public class A08FixtureStrategy implements FixtureStrategy {

    static final double MATCH = 0.20;
    static final double STRONG = 0.45;
    private static final Pattern NEGATIVE = Pattern.compile(
            "(^\\s*no[.,]|not supported|does not support|do not support|is not available|not available in)",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern INTEGRATION = Pattern.compile("(integrat|interface|\\bapis?\\b|adapter|\\bfeeds?\\b|\\bfix \\d)", Pattern.CASE_INSENSITIVE);
    private static final Pattern CUSTOM = Pattern.compile("(custom|bespoke|extension|\\bbuild\\b)", Pattern.CASE_INSENSITIVE);
    private static final Pattern CONFIG = Pattern.compile("(configur|parameter|set up|setup|configurable)", Pattern.CASE_INSENSITIVE);
    private static final Pattern RELEASE = Pattern.compile("(\\d+)(?:\\.(\\d+))?");

    private final ObjectMapper json;

    public A08FixtureStrategy(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "A08";
    }

    private record Scored(JsonNode answer, double score, Set<String> terms) {}

    @Override
    public JsonNode generate(UseCaseDefinition definition, JsonNode maskedContext) {
        MaskedContext ctx = new MaskedContext(maskedContext);
        List<JsonNode> lines = ctx.from("REQUIREMENT_LINES");
        List<JsonNode> products = ctx.from("OPPORTUNITY_PRODUCTS");
        List<JsonNode> answers = ctx.from("LIBRARY_ANSWERS");

        ObjectNode out = json.createObjectNode();
        ArrayNode fitments = out.putArray("fitments");
        ArrayNode warnings = out.putArray("warnings");
        int[] counts = new int[4];

        for (JsonNode line : lines) {
            String text = MaskedContext.text(line, "requirementText");
            Set<String> req = TextMatch.terms(text);
            for (JsonNode product : products) {
                String code = MaskedContext.text(product, "productCode");
                String candidate = MaskedContext.text(product, "candidateVersion");
                List<Scored> ranked = new ArrayList<>();
                for (JsonNode a : answers) {
                    if (!code.equals(MaskedContext.text(a, "productCode"))) continue;
                    Set<String> ev = TextMatch.terms(MaskedContext.text(a, "topic") + " " + MaskedContext.text(a, "question")
                            + " " + MaskedContext.text(a, "answerText"));
                    double s = TextMatch.coverage(req, ev);
                    if (s >= MATCH) ranked.add(new Scored(a, s, ev));
                }
                ranked.sort(Comparator.comparingDouble(Scored::score).reversed());
                ObjectNode f = fitments.addObject();
                f.put("source_ref", MaskedContext.key(line));
                f.put("product_code", code);
                ArrayNode evidence = json.createArrayNode();
                ArrayNode unmet = json.createArrayNode();
                ArrayNode deps = json.createArrayNode();
                ArrayNode unresolved = json.createArrayNode();
                String status;
                String cls;
                String rationale;
                String lineRef = MaskedContext.text(line, "lineRef");

                if (req.isEmpty()) {
                    status = "UNKNOWN";
                    cls = "UNKNOWN";
                    rationale = "Line " + lineRef + " has no assessable requirement text.";
                    unresolved.add("Line " + lineRef + " is empty or has no testable obligation; confirm with the bank.");
                } else if (ranked.isEmpty()) {
                    status = "UNKNOWN";
                    cls = "UNKNOWN";
                    rationale = "No approved " + code + " answer covers line " + lineRef + "; evidence is insufficient, so the fit is unknown.";
                    unresolved.add("Which " + code + " capability answers line " + lineRef + "? No approved library answer was found.");
                } else {
                    Scored best = ranked.get(0);
                    for (int i = 0; i < Math.min(2, ranked.size()); i++) evidence.add(MaskedContext.key(ranked.get(i).answer()));
                    String answerText = MaskedContext.text(best.answer(), "answerText");
                    String release = MaskedContext.text(best.answer(), "sourceRelease");
                    String bestKey = MaskedContext.key(best.answer());
                    String pct = Math.round(best.score() * 100) + "%";
                    if (laterRelease(release, candidate)) {
                        status = "UNKNOWN";
                        cls = "UNKNOWN";
                        evidence.removeAll();
                        deps.add("Evidence " + bestKey + " is for release " + release + ", later than the candidate release "
                                + candidate + " of " + code + ".");
                        rationale = "The closest approved answer (" + bestKey + ") describes release " + release
                                + "; roadmap does not mean available in " + candidate + ", so the fit is unknown for the current release.";
                    } else if (NEGATIVE.matcher(answerText).find()) {
                        status = "GAP";
                        cls = "GAP";
                        rationale = "Approved answer " + bestKey + " states the capability is not supported (" + pct + " term match).";
                    } else {
                        cls = INTEGRATION.matcher(answerText).find() ? "INTEGRATION"
                                : CUSTOM.matcher(answerText).find() ? "CUSTOMISATION"
                                : CONFIG.matcher(answerText).find() ? "CONFIGURATION" : "STANDARD";
                        if (best.score() >= STRONG && ("STANDARD".equals(cls) || "CONFIGURATION".equals(cls))) {
                            status = "FIT";
                            rationale = "Approved answer " + bestKey + " covers " + pct + " of the requirement's terms ("
                                    + cls.toLowerCase() + " capability, release " + (release.isBlank() ? "n/a" : release) + ").";
                        } else {
                            status = "PARTIAL";
                            if ("INTEGRATION".equals(cls) || "CUSTOMISATION".equals(cls)) {
                                deps.add(("INTEGRATION".equals(cls) ? "Needs an integration" : "Needs customisation")
                                        + " per approved answer " + bestKey + ".");
                            }
                            List<String> missing = TextMatch.missing(req, best.terms());
                            for (String m : missing.subList(0, Math.min(5, missing.size()))) unmet.add("Not evidenced: '" + m + "'");
                            rationale = "Approved answer " + bestKey + " covers " + pct + " of the requirement's terms; "
                                    + (missing.isEmpty() ? "the delivery approach needs confirmation." : "the rest is not evidenced.");
                        }
                        if (best.answer().path("data").path("reviewOverdue").asBoolean(false)) {
                            if ("FIT".equals(status)) status = "PARTIAL";
                            unresolved.add("Evidence " + bestKey + " is past its review date; re-confirm it before relying on it.");
                        }
                    }
                }
                f.put("fit_status", status);
                f.put("fit_class", cls);
                f.set("evidence_refs", evidence);
                f.put("rationale", TextMatch.clip(rationale, 700));
                f.set("unmet_obligations", unmet);
                f.set("dependencies", deps);
                f.set("unresolved", unresolved);
                counts[List.of("FIT", "PARTIAL", "GAP", "UNKNOWN").indexOf(status)]++;
            }
        }
        if (answers.isEmpty()) warnings.add("No approved answer-library evidence for the products in scope; every finding is UNKNOWN.");
        warnings.add("Fixture assessment: " + counts[0] + " FIT, " + counts[1] + " PARTIAL, " + counts[2] + " GAP, "
                + counts[3] + " UNKNOWN across " + lines.size() + " line(s) x " + products.size() + " product(s).");
        return out;
    }

    /** True when release a (e.g. R27.1) is later than release b (e.g. R26.3); unknown formats compare as not later. */
    static boolean laterRelease(String a, String b) {
        int[] x = parse(a);
        int[] y = parse(b);
        if (x == null || y == null) return false;
        return x[0] != y[0] ? x[0] > y[0] : x[1] > y[1];
    }

    private static int[] parse(String r) {
        if (r == null || r.isBlank()) return null;
        Matcher m = RELEASE.matcher(r);
        if (!m.find()) return null;
        return new int[] {Integer.parseInt(m.group(1)), m.group(2) == null ? 0 : Integer.parseInt(m.group(2))};
    }
}
