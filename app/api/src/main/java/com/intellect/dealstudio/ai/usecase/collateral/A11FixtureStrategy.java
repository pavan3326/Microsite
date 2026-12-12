package com.intellect.dealstudio.ai.usecase.collateral;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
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
 * A11 deterministic fixture: client collateral computed from the masked context (branch feat/ai-usecases-delivery,
 * 12-Dec-2026). Replaces the templated "Client Value Story & Collateral Draft" with two fixed bullets.
 *
 * Rules (spec v0.2 AI-32, AI-35, DE-06):
 *   1. Headline = confirmed product names + the client (pseudonym under MASK) + the pursuit topic.
 *   2. Problem = the verified, externally-eligible facts (client needs); with none, the opportunity topic, and an
 *      assumption saying so (AI-32 "evidence for material claims").
 *   3. Proposition = the confirmed products, citing OPPORTUNITY_PRODUCTS.
 *   4. Outcomes = one EVIDENCED claim per legal-confirmed proof point (title + summary, client label only).
 *      With no proof, one HYPOTHESIS outcome ("unverified savings claim ... expressed as a hypothesis").
 *   5. Differentiators = up to three approved answers best matching topic + needs, EVIDENCED by that answer.
 *   6. Value points = per need (fact, else topic): best-matching approved answer -> capability outcome; a metric
 *      ONLY when a matching proof point's text contains a figure; otherwise metric null and the qualification
 *      "expected benefit, no documented figure" (AI-35 "no quantified uplift without documented basis").
 */
@Component
public class A11FixtureStrategy implements FixtureStrategy {

    static final Pattern FIGURE = Pattern.compile("\\d");

    private final ObjectMapper json;

    public A11FixtureStrategy(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "A11";
    }

    @Override
    public JsonNode generate(UseCaseDefinition definition, JsonNode maskedContext) {
        MaskedContext ctx = new MaskedContext(maskedContext);
        JsonNode opp = ctx.first("OPPORTUNITY");
        List<JsonNode> products = ctx.from("OPPORTUNITY_PRODUCTS");
        List<JsonNode> facts = ctx.from("KNOWLEDGE_FACTS");
        List<JsonNode> proofs = ctx.from("PROOF_POINTS");
        List<JsonNode> answers = ctx.from("LIBRARY_ANSWERS");
        String account = opp == null ? "the client" : MaskedContext.text(opp, "accountName");
        String topic = opp == null ? "" : MaskedContext.text(opp, "topic");
        List<String> productNames = new ArrayList<>();
        products.forEach(p -> productNames.add(MaskedContext.text(p, "productName")));

        ObjectNode out = json.createObjectNode();
        ArrayNode assumptions = json.createArrayNode();
        ArrayNode warnings = json.createArrayNode();
        out.put("headline", TextMatch.clip(String.join(" and ", productNames) + " for " + account
                + (topic.isBlank() ? "" : ": " + topic), 200));

        ObjectNode problem = out.putObject("problem");
        ArrayNode problemRefs = problem.putArray("source_refs");
        if (!facts.isEmpty()) {
            List<String> needs = new ArrayList<>();
            for (JsonNode f : facts.subList(0, Math.min(3, facts.size()))) {
                needs.add(MaskedContext.text(f, "statement"));
                problemRefs.add(MaskedContext.key(f));
            }
            problem.put("text", account + " needs: " + String.join(" ", needs));
        } else {
            problem.put("text", account + " is looking at: " + (topic.isBlank() ? "its platform priorities" : topic) + ".");
            problemRefs.add(MaskedContext.key(opp));
            assumptions.add("No verified client facts are cleared for external use; the problem statement rests on the pursuit topic only.");
        }

        ObjectNode prop = out.putObject("proposition");
        prop.put("text", String.join(" and ", productNames) + (productNames.size() == 1 ? " gives " : " give ") + account
                + " one platform for " + (topic.isBlank() ? "its priorities" : topic.toLowerCase()) + ".");
        ArrayNode propRefs = prop.putArray("source_refs");
        products.forEach(p -> propRefs.add(MaskedContext.key(p)));

        ArrayNode outcomes = out.putArray("outcomes");
        for (JsonNode p : proofs) {
            ObjectNode o = outcomes.addObject();
            String label = MaskedContext.text(p, "clientLabel");
            o.put("text", MaskedContext.text(p, "title") + ": " + TextMatch.firstSentence(MaskedContext.text(p, "summary"), 300)
                    + (label.isBlank() ? "" : " (" + label + ")"));
            o.put("claim_type", "EVIDENCED");
            o.putArray("evidence_refs").add(MaskedContext.key(p));
        }
        if (proofs.isEmpty()) {
            ObjectNode o = outcomes.addObject();
            o.put("text", "A simpler operating model for " + (topic.isBlank() ? "the client's teams" : topic.toLowerCase())
                    + " (expected; to be quantified with the client).");
            o.put("claim_type", "HYPOTHESIS");
            o.putArray("evidence_refs");
            assumptions.add("No legal-confirmed proof point is in scope; outcomes are hypotheses.");
        }

        Set<String> focus = TextMatch.terms(topic + " " + String.join(" ", facts.stream().map(f -> MaskedContext.text(f, "statement")).toList()));
        List<JsonNode> ranked = new ArrayList<>(answers);
        ranked.sort(Comparator.comparingDouble((JsonNode a) -> -TextMatch.coverage(focus, answerTerms(a)))
                .thenComparing(MaskedContext::key));
        ArrayNode diffs = out.putArray("differentiators");
        for (JsonNode a : ranked.subList(0, Math.min(3, ranked.size()))) {
            ObjectNode d = diffs.addObject();
            d.put("text", MaskedContext.text(a, "topic") + ": " + TextMatch.firstSentence(MaskedContext.text(a, "answerText"), 240));
            d.put("claim_type", "EVIDENCED");
            d.putArray("evidence_refs").add(MaskedContext.key(a));
        }

        ArrayNode values = out.putArray("value_points");
        List<String[]> needs = new ArrayList<>();
        for (JsonNode f : facts) needs.add(new String[] {MaskedContext.text(f, "statement"), MaskedContext.key(f)});
        if (needs.isEmpty() && !topic.isBlank()) needs.add(new String[] {topic, MaskedContext.key(opp)});
        for (String[] need : needs) {
            Set<String> nt = TextMatch.terms(need[0]);
            JsonNode bestAnswer = best(answers, nt);
            JsonNode bestProof = best(proofs, nt);
            ObjectNode v = values.addObject();
            v.put("need", TextMatch.clip(need[0], 300));
            ArrayNode refs = json.createArrayNode().add(need[1]);
            if (bestAnswer != null) {
                v.put("product_code", MaskedContext.text(bestAnswer, "productCode"));
                v.put("outcome", TextMatch.firstSentence(MaskedContext.text(bestAnswer, "answerText"), 300));
                refs.add(MaskedContext.key(bestAnswer));
            } else {
                v.put("product_code", products.isEmpty() ? "" : MaskedContext.text(products.get(0), "productCode"));
                v.put("outcome", "Capability to be confirmed with the product team.");
            }
            String proofText = bestProof == null ? "" : MaskedContext.text(bestProof, "summary");
            if (bestProof != null && FIGURE.matcher(proofText).find()) {
                v.put("metric", TextMatch.firstSentence(proofText, 200));
                refs.add(MaskedContext.key(bestProof));
                v.put("qualification", "Evidenced at a comparable client (" + MaskedContext.text(bestProof, "clientLabel")
                        + "); not a commitment for this client.");
            } else {
                v.putNull("metric");
                v.put("qualification", "Expected benefit; no documented figure for this need (hypothesis).");
            }
            v.set("evidence_refs", refs);
        }
        out.set("assumptions", assumptions);
        out.set("warnings", warnings);
        return out;
    }

    private static Set<String> answerTerms(JsonNode a) {
        return TextMatch.terms(MaskedContext.text(a, "topic") + " " + MaskedContext.text(a, "question") + " "
                + MaskedContext.text(a, "answerText") + " " + MaskedContext.text(a, "title") + " " + MaskedContext.text(a, "summary"));
    }

    private static JsonNode best(List<JsonNode> items, Set<String> need) {
        JsonNode best = null;
        double score = 0;
        for (JsonNode i : items) {
            double s = TextMatch.coverage(need, answerTerms(i));
            if (s > score) {
                score = s;
                best = i;
            }
        }
        return score >= 0.2 ? best : null;
    }
}
