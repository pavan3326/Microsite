package com.intellect.dealstudio.ai.usecase.research;

import static com.intellect.dealstudio.ai.usecase.research.ResearchText.first;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.items;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.key;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.pattern;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.s;

import java.util.List;
import java.util.Locale;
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
 * A05 Regulatory & Compliance Brief, deterministic fixture (research wave, 12-Dec-2026).
 *
 * Replaces the templated A05 artifact ("Scope: Internal compliance checklist for ..."). Requirement source: Digital
 * Experts spec v0.2 DE-01 AI-04 Regulatory research: input country, product_ids, as_of; output rule_id, regulator,
 * status (current / proposed / superseded), effective_date, obligation, applicability, capability_refs,
 * legal_review_required; control "flag legal review; prefer regulator sources; uncertain applicability remains
 * unresolved; unofficial commentary cannot establish a binding obligation"; acceptance "draft circular and
 * effective rule are separated; every compliance claim links to original clause". No regulator-source connector is
 * configured, so:
 *   1. VERIFIED Knowledge Book facts that are regulatory (category REGULATORY / COMPLIANCE or regulatory wording)
 *      give obligations with origin VERIFIED_KNOWLEDGE; rule_id = the fact's own source reference (the clause it
 *      was verified against, e.g. "FCA COBS 6.1ZA"); regulator = an acronym from REGULATORS that appears in the
 *      fact or its source reference, else null (never guessed from the country);
 *   2. RFP rows with regulatory wording give obligations with origin CLIENT_RFP, rule_id = the row's line ref,
 *      status UNKNOWN (a client requirement is not an official source and cannot establish a binding rule);
 *   3. status from wording: draft / consultation / proposed -> PROPOSED; repealed / superseded / withdrawn ->
 *      SUPERSEDED; in force / effective / mandatory / applies -> CURRENT (verified facts only); else UNKNOWN;
 *   4. effective_date only when an ISO date (yyyy-mm-dd) is in the text, else null;
 *   5. applicability is always UNRESOLVED and legal_review_required always true: the fixture cannot decide
 *      applicability and the spec requires uncertain applicability to remain unresolved;
 *   6. capability_refs = the CONFIRMED products in scope (else all products in scope), for the compliance review to
 *      relate obligations to capabilities;
 *   7. unknowns: official regulator rules for the country not searched; proposed vs effective status of client-stated
 *      obligations; nothing found.
 */
@Component
public class A05FixtureStrategy implements FixtureStrategy {

    static final Pattern REGULATORY = pattern("regulat", "complian", "mifid", "fca", "pra\\b", "gdpr", "kyc", "aml",
            "anti-money", "sanction", "fatca", "crs\\b", "suitab", "consumer duty", "audit", "data residency", "residency",
            "record keeping", "record-keeping", "sebi", "ifsca", "\\bmas\\b", "\\bojk\\b", "finma", "shariah", "cobs",
            "costs and charges", "data protection", "privacy");
    static final List<String> REGULATORS = List.of("FCA", "PRA", "ICO", "SEC", "FINRA", "SEBI", "RBI", "IFSCA", "MAS",
            "BNM", "OJK", "DFSA", "CBUAE", "SCA", "FINMA", "ESMA", "CSSF", "HKMA", "SFC", "ASIC", "APRA", "FSRA", "CBB",
            "SAMA", "CMA", "BSP");
    static final Pattern PROPOSED = pattern("draft", "consultation", "proposed", "proposal");
    static final Pattern SUPERSEDED = pattern("repealed", "superseded", "withdrawn", "revoked");
    static final Pattern IN_FORCE = pattern("in force", "effective", "mandatory", "applies", "is required", "are required");
    static final Pattern ISO_DATE = Pattern.compile("\\b(20\\d{2}-\\d{2}-\\d{2})\\b");

    private final ObjectMapper json;

    public A05FixtureStrategy(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "A05";
    }

    @Override
    public JsonNode generate(UseCaseDefinition definition, JsonNode ctx) {
        ObjectNode out = json.createObjectNode();
        JsonNode org = first(ctx, "ORG_PROFILE");
        String country = s(org, "countryCode");
        ObjectNode jur = out.putObject("jurisdiction");
        jur.put("country", country);
        jur.put("source_ref", key(org));

        List<JsonNode> products = items(ctx, "OPPORTUNITY_PRODUCTS");
        List<String> caps = products.stream().filter(p -> "CONFIRMED".equals(s(p, "scopeStatus")))
                .map(p -> s(p, "productCode")).toList();
        if (caps.isEmpty()) caps = products.stream().map(p -> s(p, "productCode")).toList();

        ArrayNode obligations = out.putArray("obligations");
        for (JsonNode f : items(ctx, "KNOWLEDGE_FACTS")) {
            String stmt = s(f, "statement");
            String cat = A01FixtureStrategy.nz(s(f, "category"), "").toUpperCase(Locale.ROOT);
            if (stmt == null || !(cat.contains("REGULAT") || cat.contains("COMPLIAN") || REGULATORY.matcher(stmt).find())) continue;
            String src = s(f, "sourceRef");
            add(obligations, src, regulator(stmt + " " + A01FixtureStrategy.nz(src, "")), status(stmt, true), stmt,
                    caps, "VERIFIED_KNOWLEDGE", List.of(key(f)));
        }
        int rfp = 0;
        for (JsonNode r : items(ctx, "RFP_ROWS")) {
            String text = s(r, "requirementText");
            if (text == null || !REGULATORY.matcher(text).find()) continue;
            add(obligations, s(r, "lineRef"), regulator(text), status(text, false), ResearchText.clip(text, 600), caps,
                    "CLIENT_RFP", List.of(key(r)));
            if (++rfp >= 40) break;
        }

        ArrayNode unknowns = out.putArray("unknowns");
        unknowns.add("Official regulator rules and circulars for " + A01FixtureStrategy.nz(country, "the prospect's country")
                + " were not searched: the regulatory research connector is not configured.");
        if (rfp > 0) unknowns.add("Whether the client-stated obligations are current, proposed or superseded rules is unknown until checked against the regulator.");
        if (obligations.isEmpty()) unknowns.add("No regulatory obligation appears in verified knowledge or the RFP rows.");
        unknowns.add("Applicability to each product is unresolved; it needs legal and compliance review.");
        out.putArray("warnings");
        return out;
    }

    private static void add(ArrayNode arr, String ruleId, String regulator, String status, String obligation,
                            List<String> caps, String origin, List<String> refs) {
        ObjectNode o = arr.addObject();
        if (ruleId == null) o.putNull("rule_id"); else o.put("rule_id", ResearchText.clip(ruleId, 120));
        if (regulator == null) o.putNull("regulator"); else o.put("regulator", regulator);
        o.put("status", status);
        Matcher d = ISO_DATE.matcher(obligation);
        if (d.find()) o.put("effective_date", d.group(1)); else o.putNull("effective_date");
        o.put("obligation", obligation);
        o.put("applicability", "UNRESOLVED");
        ArrayNode c = o.putArray("capability_refs");
        caps.forEach(c::add);
        o.put("legal_review_required", true);
        o.put("origin", origin);
        ArrayNode ev = o.putArray("evidence_refs");
        refs.forEach(ev::add);
    }

    static String regulator(String text) {
        for (String r : REGULATORS) {
            if (Pattern.compile("\\b" + r + "\\b").matcher(text).find()) return r;
        }
        return null;
    }

    static String status(String text, boolean verified) {
        if (PROPOSED.matcher(text).find()) return "PROPOSED";
        if (SUPERSEDED.matcher(text).find()) return "SUPERSEDED";
        if (verified && IN_FORCE.matcher(text).find()) return "CURRENT";
        return "UNKNOWN";
    }
}
