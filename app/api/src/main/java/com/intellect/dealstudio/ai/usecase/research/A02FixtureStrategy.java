package com.intellect.dealstudio.ai.usecase.research;

import static com.intellect.dealstudio.ai.usecase.research.ResearchText.clauses;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.first;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.items;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.key;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.overlap;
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
 * A02 Strategic Priorities & Initiatives, deterministic fixture (research wave, 12-Dec-2026).
 *
 * Replaces the templated A02 branch of AiResearchAgentEngine ("Strategic alignment baseline ... align N mapped
 * product(s)"), which said nothing about the prospect. Requirement source: Digital Experts spec v0.2 DE-01 AI-01
 * output "strategic_priorities: claim[]" (a claim carries assertion, source references, observed date and
 * verification status, section 05 reading convention) and AI-03 "date and source each material trend; a global
 * forecast is not presented as local". Without a filings or web connector the only evidence is internal, so:
 *   1. each pain point the account team recorded (PURSUIT_PROFILE.painPoints, split into clauses) becomes a priority
 *      "Address <pain point>", claim_status INFERRED (sales record, not the prospect's own published strategy);
 *   2. the pursuit topic (OPPORTUNITY.topic) becomes a priority, INFERRED;
 *   3. each VERIFIED Knowledge Book fact whose category or wording names a strategy, priority, initiative, programme,
 *      transformation or mandatory change becomes a priority, INFERRED (the fact is verified; calling it a
 *      priority is still an inference), citing that fact;
 *   4. theme = first matching keyword rule (order below), else OTHER;
 *   5. implication / product_ids = products in scope sharing a significant word with the priority, else
 *      "No product in scope clearly addresses this; validate scope." and no product ids;
 *   6. observed_at is null throughout: internal records carry no publication date, and the fixture never invents
 *      one (spec 05 common validation "do not substitute ... an invented value");
 *   7. duplicates (same normalised text) are kept once; unknowns name what external research would add.
 */
@Component
public class A02FixtureStrategy implements FixtureStrategy {

    static final Map<String, Pattern> THEMES = new LinkedHashMap<>();

    static {
        THEMES.put("REGULATORY_COMPLIANCE", pattern("regulat", "complian", "mifid", "suitab", "fca", "kyc", "aml", "gdpr",
                "consumer duty", "mandatory", "costs and charges", "reporting obligation"));
        THEMES.put("RISK_AND_CONTROL", pattern("risk", "control", "fraud", "audit", "resilien"));
        THEMES.put("CLIENT_EXPERIENCE", pattern("onboard", "client experience", "customer experience", "journey", "family",
                "self-serv", "personalis"));
        THEMES.put("DIGITAL_CHANNELS", pattern("mobile", "digital", "portal", "app", "online", "channel"));
        THEMES.put("DATA_AND_REPORTING", pattern("report", "pdf", "statement", "data", "analytic", "insight", "dashboard"));
        THEMES.put("OPERATIONAL_EFFICIENCY", pattern("manual", "automat", "efficien", "fragment", "cost", "straight-through", "rebalanc"));
        THEMES.put("TECHNOLOGY_MODERNISATION", pattern("moderni", "legacy", "platform", "cloud", "replace", "migrat", "transform"));
        THEMES.put("GROWTH", pattern("growth", "expan", "new market", "acquisition", "revenue", "aum"));
    }

    static final Pattern STRATEGIC_FACT = pattern("strateg", "priorit", "initiative", "programme", "program", "transform",
            "plan to", "plans to", "mandatory", "target");

    private final ObjectMapper json;

    public A02FixtureStrategy(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "A02";
    }

    @Override
    public JsonNode generate(UseCaseDefinition definition, JsonNode ctx) {
        ObjectNode out = json.createObjectNode();
        ArrayNode priorities = out.putArray("priorities");
        JsonNode opp = first(ctx, "OPPORTUNITY");
        JsonNode pursuit = first(ctx, "PURSUIT_PROFILE");
        List<JsonNode> products = items(ctx, "OPPORTUNITY_PRODUCTS");
        List<String> seen = new ArrayList<>();

        if (pursuit != null) {
            for (String pain : clauses(s(pursuit, "painPoints"))) {
                add(priorities, seen, "Address " + lowerFirst(pain), pain, List.of(key(pursuit)), products);
            }
        }
        if (opp != null && s(opp, "topic") != null) {
            add(priorities, seen, s(opp, "topic"), s(opp, "topic"), List.of(key(opp)), products);
        }
        for (JsonNode f : items(ctx, "KNOWLEDGE_FACTS")) {
            String stmt = s(f, "statement");
            String cat = A01FixtureStrategy.nz(s(f, "category"), "");
            if (stmt == null) continue;
            if (!(STRATEGIC_FACT.matcher(stmt).find() || cat.toUpperCase(Locale.ROOT).matches(".*(STRATEG|PRIORIT|REGULAT).*"))) continue;
            add(priorities, seen, stmt, stmt, List.of(key(f)), products);
        }

        ArrayNode unknowns = out.putArray("unknowns");
        unknowns.add("The prospect's published strategy (annual report, investor materials, press) was not consulted: the research connector is not configured.");
        unknowns.add("None of these priorities is dated or confirmed by the prospect; observed dates are unknown.");
        if (pursuit == null || s(pursuit, "painPoints") == null) unknowns.add("No pain points are recorded on the pursuit.");
        if (priorities.isEmpty()) unknowns.add("No strategic priority could be derived from internal records.");
        out.putArray("warnings");
        return out;
    }

    private void add(ArrayNode arr, List<String> seen, String priority, String basis, List<String> refs, List<JsonNode> products) {
        String norm = priority.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", " ").trim();
        if (seen.contains(norm) || arr.size() >= 12) return;
        seen.add(norm);
        ObjectNode p = arr.addObject();
        p.put("priority", ResearchText.clip(priority, 400));
        p.put("theme", ResearchText.classify(basis, THEMES, "OTHER"));
        p.put("claim_status", "INFERRED");
        ArrayNode ev = p.putArray("evidence_refs");
        refs.forEach(ev::add);
        p.putNull("observed_at");
        ArrayNode pids = p.putArray("product_ids");
        List<String> names = new ArrayList<>();
        for (JsonNode prod : products) {
            String frame = A01FixtureStrategy.nz(s(prod, "productName"), "") + " " + A01FixtureStrategy.nz(s(prod, "productCode"), "");
            if (!overlap(basis, frame).isEmpty()) {
                pids.add(s(prod, "productCode"));
                names.add(A01FixtureStrategy.nz(s(prod, "productName"), s(prod, "productCode")));
                ev.add(key(prod));
            }
        }
        // Single product in scope: the pursuit exists for it, so relate every priority to it (stated as such).
        if (names.isEmpty() && products.size() == 1) {
            JsonNode prod = products.get(0);
            pids.add(s(prod, "productCode"));
            names.add(A01FixtureStrategy.nz(s(prod, "productName"), s(prod, "productCode")));
            ev.add(key(prod));
            p.put("implication", "The only product in scope, " + names.get(0) + ", is the candidate answer; confirm it covers this.");
        } else {
            p.put("implication", names.isEmpty() ? "No product in scope clearly addresses this; validate scope."
                    : "Relevant to " + String.join(", ", names) + ".");
        }
    }

    private static String lowerFirst(String s) {
        return s.isEmpty() ? s : Character.toLowerCase(s.charAt(0)) + s.substring(1);
    }
}
