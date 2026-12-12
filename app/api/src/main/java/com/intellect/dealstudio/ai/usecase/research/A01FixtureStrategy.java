package com.intellect.dealstudio.ai.usecase.research;

import static com.intellect.dealstudio.ai.usecase.research.ResearchText.clauses;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.first;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.items;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.key;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.overlap;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.s;

import java.util.List;
import java.util.Locale;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition;
import com.intellect.dealstudio.ai.usecase.provider.FixtureStrategy;

/**
 * A01 Prospect & Product Intelligence, deterministic fixture (research wave, 12-Dec-2026).
 *
 * Replaces the templated A01 branch of AiResearchAgentEngine ("Pursuit baseline verified against canonical spine
 * ..."), which wrote the same sentence for every prospect. Requirement source: Digital Experts spec v0.2
 * DE-01 AI-01 Organisation research and AI-06 Opportunity discovery. No web, filings or CRM connector is configured,
 * so the fixture works from the internal spine only and says what stays unknown. Rules:
 *   1. entity = ORG_PROFILE#1 as recorded; identity_status INTERNAL_RECORD_ONLY, because AI-01 "match official
 *      identity" needs an official register that is not reachable. Nothing is merged (AI-01 control).
 *   2. findings (profile delta for review, DE-01 workflow):
 *      - IDENTITY: legal name, display name and registered country, CONFIRMED from the canonical record, only when no
 *        VERIFIED fact of category PROFILE / IDENTITY exists yet ("changes never overwrite confirmed fields");
 *      - BUSINESS_LINE: the line of business / business unit the account team recorded, INFERRED (internal record,
 *        not an official source), only when no VERIFIED BUSINESS_LINE fact exists.
 *   3. opportunity_hypotheses (AI-06), one per product in scope:
 *      - need = the pain point that shares most words with the product name / pillar / topic, else the topic;
 *      - priority HIGH for a CONFIRMED PRIMARY product, MEDIUM for other CONFIRMED products, LOW otherwise;
 *      - validation questions: is the need funded, is the product (or an equivalent) already deployed; for an
 *        existing customer / upsell deal, confirm the upgrade scope (AI-06 "existing licensed product is not
 *        recommended as new sale unless upgrade scope is explicit");
 *      - no product in scope -> one GAP hypothesis with no product ids (AI-06 "no catalogue match produces a gap
 *        hypothesis, not a fabricated product").
 *   4. unknowns: official identity, business lines, footprint, financials and ownership, each unless a VERIFIED fact
 *      already covers that category.
 * Input is the masked context; pseudonym tokens pass through unchanged.
 */
@Component
public class A01FixtureStrategy implements FixtureStrategy {

    private final ObjectMapper json;

    public A01FixtureStrategy(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "A01";
    }

    @Override
    public JsonNode generate(UseCaseDefinition definition, JsonNode ctx) {
        ObjectNode out = json.createObjectNode();
        JsonNode org = first(ctx, "ORG_PROFILE");
        JsonNode opp = first(ctx, "OPPORTUNITY");
        JsonNode pursuit = first(ctx, "PURSUIT_PROFILE");
        List<JsonNode> products = items(ctx, "OPPORTUNITY_PRODUCTS");
        List<JsonNode> facts = items(ctx, "KNOWLEDGE_FACTS");

        ObjectNode entity = out.putObject("entity");
        entity.put("source_ref", key(org));
        entity.put("legal_name", s(org, "legalName"));
        entity.put("country", s(org, "countryCode"));
        entity.put("domain", s(org, "domain"));
        entity.put("identity_status", "INTERNAL_RECORD_ONLY");

        ArrayNode findings = out.putArray("findings");
        if (!hasVerified(facts, "PROFILE", "IDENTITY")) {
            String country = s(org, "countryCode");
            ObjectNode f = findings.addObject();
            f.put("finding_type", "IDENTITY");
            f.put("statement", s(org, "legalName") + " (trading as " + nz(s(org, "displayName"), s(org, "legalName"))
                    + ") is recorded as an organisation registered in " + nz(country, "an unknown country")
                    + (s(org, "domain") == null ? "." : ", official domain " + s(org, "domain") + "."));
            f.put("claim_status", "CONFIRMED");
            f.putArray("evidence_refs").add(key(org));
        }
        String lob = pursuit == null ? null : s(pursuit, "lineOfBusiness");
        String bu = pursuit == null ? null : s(pursuit, "businessUnit");
        if ((lob != null || bu != null) && !hasVerified(facts, "BUSINESS_LINE")) {
            ObjectNode f = findings.addObject();
            f.put("finding_type", "BUSINESS_LINE");
            f.put("statement", "The account team works this prospect through the " + nz(lob, "unrecorded")
                    + " line of business" + (bu == null ? "" : " (" + bu + " business unit)")
                    + ". Not yet confirmed against an official source.");
            f.put("claim_status", "INFERRED");
            f.putArray("evidence_refs").add(key(pursuit));
        }

        ArrayNode hyps = out.putArray("opportunity_hypotheses");
        List<String> pains = pursuit == null ? List.of() : clauses(s(pursuit, "painPoints"));
        String topic = opp == null ? null : s(opp, "topic");
        boolean existingCustomer = pursuit != null && (contains(s(pursuit, "dealType"), "upsell", "renewal", "existing")
                || contains(s(pursuit, "leadCategory"), "existing"));
        String orgName = nz(s(org, "displayName"), s(org, "legalName"));
        for (JsonNode p : products) {
            String name = nz(s(p, "productName"), s(p, "productCode"));
            String frame = name + " " + nz(s(opp, "productPillar"), "") + " " + nz(topic, "");
            String need = bestPain(pains, frame);
            boolean fromPain = need != null;
            if (need == null) need = topic != null ? topic : "Need not recorded on the pursuit";
            String scope = nz(s(p, "scopeStatus"), "UNKNOWN");
            String role = nz(s(p, "assocRole"), "UNKNOWN");
            String priority = "CONFIRMED".equals(scope) ? ("PRIMARY".equals(role) ? "HIGH" : "MEDIUM") : "LOW";
            ObjectNode h = hyps.addObject();
            h.put("need", need);
            h.putArray("product_ids").add(s(p, "productCode"));
            h.put("rationale", name + " is in the pursuit's product scope (" + role + ", " + scope + ")"
                    + (fromPain ? " and matches the recorded pain point \"" + need + "\"." : " and matches the pursuit topic."));
            h.put("priority", priority);
            ArrayNode q = h.putArray("validation_questions");
            q.add("Is \"" + need + "\" a funded priority for " + orgName + " in this budget cycle?");
            q.add("Is " + name + " or an equivalent already deployed at " + orgName + "?");
            if (existingCustomer) q.add("Existing customer: is this an upgrade of licensed scope rather than a new sale?");
            h.put("gap", false);
            ArrayNode ev = h.putArray("evidence_refs");
            if (opp != null) ev.add(key(opp));
            ev.add(key(p));
            if (fromPain) ev.add(key(pursuit));
        }
        if (products.isEmpty() && opp != null) {
            ObjectNode h = hyps.addObject();
            h.put("need", nz(topic, "Need not recorded on the pursuit"));
            h.putArray("product_ids");
            h.put("rationale", "No product is mapped to the pursuit, so no catalogue match can be claimed. Gap hypothesis only.");
            h.put("priority", "MEDIUM");
            h.putArray("validation_questions").add("Which Intellect product, if any, addresses this need?");
            h.put("gap", true);
            h.putArray("evidence_refs").add(key(opp));
        }

        ArrayNode unknowns = out.putArray("unknowns");
        unknowns.add("Official identity is not verified against a company register or regulator: the research connector is not configured.");
        if (!hasVerified(facts, "BUSINESS_LINE")) unknowns.add("Business lines from official sources are unknown.");
        if (!hasVerified(facts, "FOOTPRINT")) unknowns.add("Geographic footprint and subsidiaries beyond the registered country are unknown.");
        if (!hasVerified(facts, "FINANCIAL")) unknowns.add("Financials (revenue, assets, reporting period) are unknown.");
        if (!hasVerified(facts, "OWNERSHIP", "PARENT")) unknowns.add("Ownership and parent entity are unknown.");
        if (opp == null) unknowns.add("No opportunity is in scope, so no opportunity hypothesis was formed.");
        out.putArray("warnings");
        return out;
    }

    /** True when a VERIFIED fact of one of the categories is in the pack (the source only returns VERIFIED facts). */
    static boolean hasVerified(List<JsonNode> facts, String... categories) {
        for (JsonNode f : facts) {
            String c = nz(s(f, "category"), "").toUpperCase(Locale.ROOT);
            for (String want : categories) if (c.contains(want)) return true;
        }
        return false;
    }

    private static String bestPain(List<String> pains, String frame) {
        String best = null;
        int score = 0;
        for (String p : pains) {
            int sc = overlap(p, frame).size();
            if (sc > score) {
                score = sc;
                best = p;
            }
        }
        return best; // no shared word -> null, and the topic is used (no pretend match)
    }

    private static boolean contains(String text, String... needles) {
        if (text == null) return false;
        String t = text.toLowerCase(Locale.ROOT);
        for (String n : needles) if (t.contains(n)) return true;
        return false;
    }

    static String nz(String a, String b) {
        return a == null ? b : a;
    }
}
