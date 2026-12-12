package com.intellect.dealstudio.ai.usecase.research;

import static com.intellect.dealstudio.ai.usecase.research.ResearchText.clauses;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.containsIgnoreCase;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.first;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.items;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.key;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.pattern;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.s;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition;
import com.intellect.dealstudio.ai.usecase.provider.FixtureStrategy;

/**
 * A06 Competitive Battlecard (internal only), deterministic fixture (research wave, 12-Dec-2026).
 *
 * Replaces the templated A06 artifact ("Differentiators anchored to canonical spine (N product(s) ...)").
 * Requirement source: Digital Experts spec v0.2 DE-03 AI-15 Competitive intelligence: input competitor_ids,
 * product_ids, comparison_dimensions; output per competitor and dimension a dated claim, comparison basis,
 * verification status and optional differentiator; control "internal only; date claims; no fabricated weaknesses,
 * confidential third-party information or external publication"; acceptance "an unsupported competitor limitation is
 * shown as unknown, not as a disadvantage"; DE-03 "no invented competitor weaknesses". Rules:
 *   1. one comparison per competitor (COMPETITORS item) and dimension (the item's dimensions);
 *   2. a VERIFIED Knowledge Book fact that names the competitor and matches the dimension's keywords gives the claim,
 *      VERIFIED_INTERNAL, cited; otherwise the claim is "UNKNOWN: no approved evidence ..." with status UNKNOWN and
 *      no differentiator. The fixture never writes a competitor weakness;
 *   3. claim_date is null: the KNOWLEDGE_FACTS context carries no verification date, so no date is invented and the
 *      unknowns say so;
 *   4. differentiator = a clause of OUR recorded competitive edge / win themes (PURSUIT_PROFILE) that matches the
 *      dimension, labelled as our position; never a statement about the competitor;
 *   5. our differentiators list = every clause of the recorded competitive edge and win themes, INFERRED (internal
 *      sales position, still to be proven);
 *   6. validation questions: one per competitor on the prospect's current use of it, one per dimension left UNKNOWN
 *      (capped at 8);
 *   7. visibility is always INTERNAL_ONLY.
 */
@Component
public class A06FixtureStrategy implements FixtureStrategy {

    /** Dimension keyword rules (matched on the dimension name), so user-named dimensions still get a frame. */
    static final Map<String, Pattern> DIMENSION_WORDS = new LinkedHashMap<>();

    static {
        DIMENSION_WORDS.put("functional", pattern("function", "feature", "onboard", "suitab", "portfolio", "workflow", "coverage", "module"));
        DIMENSION_WORDS.put("implementation", pattern("implement", "go-live", "golive", "phase", "week", "migration", "deliver", "approach"));
        DIMENSION_WORDS.put("hosting", pattern("host", "cloud", "deploy", "saas", "on-prem", "sandbox", "infrastructure"));
        DIMENSION_WORDS.put("regulatory", pattern("regulat", "complian", "fca", "mifid", "suitab", "audit"));
        DIMENSION_WORDS.put("commercial", pattern("price", "pricing", "licen", "cost", "commercial", "fee", "tco"));
    }

    private final ObjectMapper json;

    public A06FixtureStrategy(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "A06";
    }

    @Override
    public JsonNode generate(UseCaseDefinition definition, JsonNode ctx) {
        ObjectNode out = json.createObjectNode();
        out.put("visibility", "INTERNAL_ONLY");
        JsonNode pursuit = first(ctx, "PURSUIT_PROFILE");
        JsonNode opp = first(ctx, "OPPORTUNITY");
        List<JsonNode> facts = items(ctx, "KNOWLEDGE_FACTS");
        List<String> ours = new ArrayList<>();
        if (pursuit != null) {
            ours.addAll(clauses(s(pursuit, "competitiveEdge")));
            for (String c : clauses(s(pursuit, "winThemes"))) if (ours.stream().noneMatch(o -> o.equalsIgnoreCase(c))) ours.add(c);
        }

        ArrayNode comparisons = out.putArray("comparisons");
        ArrayNode questions = out.putArray("validation_questions");
        String account = opp == null ? "the prospect" : A01FixtureStrategy.nz(s(opp, "accountName"), "the prospect");
        int unknown = 0;
        for (JsonNode comp : items(ctx, "COMPETITORS")) {
            String name = s(comp, "name");
            questions.add("Which " + name + " products are in use at " + account + " today, and since when?");
            for (JsonNode dimNode : comp.path("data").path("dimensions")) {
                String dim = dimNode.asText();
                Pattern words = dimensionPattern(dim);
                ObjectNode c = comparisons.addObject();
                c.put("competitor", name);
                c.put("dimension", dim);
                ArrayNode ev = json.createArrayNode();
                ev.add(key(comp));
                JsonNode fact = null;
                for (JsonNode f : facts) {
                    String st = s(f, "statement");
                    if (containsIgnoreCase(st, name) && (words == null || words.matcher(st).find())) {
                        fact = f;
                        break;
                    }
                }
                if (fact != null) {
                    c.put("claim", s(fact, "statement"));
                    c.put("comparison_basis", "Verified Knowledge Book fact naming " + name + ".");
                    c.put("verification_status", "VERIFIED_INTERNAL");
                    ev.add(key(fact));
                } else {
                    c.put("claim", "UNKNOWN: no approved evidence about " + name + " on " + dim.toLowerCase(Locale.ROOT) + ".");
                    c.put("comparison_basis", "No verified fact or approved battlecard in scope; shown as unknown, not as a disadvantage.");
                    c.put("verification_status", "UNKNOWN");
                    unknown++;
                    if (questions.size() < 8) questions.add("What approved evidence do we hold on " + name + " for " + dim.toLowerCase(Locale.ROOT) + "?");
                }
                c.putNull("claim_date");
                String edge = null;
                for (String o : ours) if (words != null && words.matcher(o).find()) { edge = o; break; }
                if (edge == null) {
                    c.putNull("differentiator");
                } else {
                    c.put("differentiator", "Our position (to prove): " + edge);
                    ev.add(key(pursuit));
                }
                c.set("evidence_refs", ev);
            }
        }

        ArrayNode diffs = out.putArray("differentiators");
        for (String o : ours) {
            ObjectNode d = diffs.addObject();
            d.put("statement", o);
            d.put("claim_status", "INFERRED");
            d.putArray("evidence_refs").add(key(pursuit));
        }

        ArrayNode unknowns = out.putArray("unknowns");
        unknowns.add("No approved battlecard or public competitor evidence was retrieved: the research connector is not configured.");
        unknowns.add("Claim dates are unknown: verification dates are not in the evidence provided.");
        if (unknown > 0) unknowns.add(unknown + " competitor comparison(s) have no evidence and are shown as UNKNOWN.");
        if (ours.isEmpty()) unknowns.add("No competitive edge or win themes are recorded on the pursuit.");
        out.putArray("warnings");
        return out;
    }

    private static Pattern dimensionPattern(String dim) {
        String d = dim.toLowerCase(Locale.ROOT);
        for (Map.Entry<String, Pattern> e : DIMENSION_WORDS.entrySet()) if (d.contains(e.getKey())) return e.getValue();
        // A user-named dimension outside the rules: match its own significant words.
        var w = ResearchText.words(dim);
        return w.isEmpty() ? null : pattern(w.toArray(new String[0]));
    }
}
