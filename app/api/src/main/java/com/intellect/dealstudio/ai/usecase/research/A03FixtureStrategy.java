package com.intellect.dealstudio.ai.usecase.research;

import static com.intellect.dealstudio.ai.usecase.research.ResearchText.items;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.key;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.pattern;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.s;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition;
import com.intellect.dealstudio.ai.usecase.provider.FixtureStrategy;

/**
 * A03 Technical & Architecture Landscape, deterministic fixture (research wave, 12-Dec-2026).
 *
 * Replaces the templated A03 artifact ("Integration & residency notes: Pending client architecture pack upload").
 * Requirement source: Digital Experts spec v0.2 DE-01 AI-05 Technology landscape: output system_name, vendor,
 * domain, status (current / planned / historical), evidence_strength, observed_at, integration_hypothesis; control
 * "separate confirmed from inferred; job advertisements alone do not establish installed technology; disputed claims
 * remain hypotheses"; acceptance "a 2018 vendor announcement is labelled historical unless current evidence exists".
 * No public-disclosure connector is configured, so the evidence is VERIFIED Knowledge Book facts and the bid's RFP
 * rows. Rules:
 *   1. a taxonomy of system terms (TERMS below, vendor named only when the text names it) is matched against each
 *      verified fact (evidence_strength CONFIRMED) and each RFP row (INFERRED: the client's own RFP describes its
 *      estate but nobody has verified it);
 *   2. status from the sentence: decommissioned / retired / previously / formerly -> HISTORICAL; existing / current /
 *      incumbent / legacy / in place / currently -> CURRENT; planned / target / future / will / to-be / new ->
 *      PLANNED; otherwise UNKNOWN (no default to CURRENT);
 *   3. the same system seen twice is merged: evidence refs united, the stronger evidence kept, a definite status
 *      preferred to UNKNOWN; conflicting definite statuses -> UNKNOWN plus a warning ("disputed claims remain
 *      hypotheses");
 *   4. integration_hypothesis for integration-relevant domains, and one integration_dependency per product in scope
 *      per such system (A08 decides fit; this only maps likely interfaces);
 *   5. observed_at null (no publication date in internal evidence); unknowns for the key domains not evidenced.
 */
@Component
public class A03FixtureStrategy implements FixtureStrategy {

    /** One taxonomy entry: how the system is named, its domain and its vendor (null when generic). */
    record Term(Pattern p, String name, String domain, String vendor) {}

    static final List<Term> TERMS = List.of(
            new Term(pattern("temenos", "t24", "transact"), "Temenos Transact (T24)", "CORE_BANKING", "Temenos"),
            new Term(pattern("finacle"), "Finacle", "CORE_BANKING", "Infosys"),
            new Term(pattern("flexcube"), "Oracle FLEXCUBE", "CORE_BANKING", "Oracle"),
            new Term(pattern("core banking"), "Core banking system", "CORE_BANKING", null),
            new Term(pattern("avaloq"), "Avaloq", "WEALTH_PLATFORM", "Avaloq"),
            new Term(pattern("wealth platform", "portfolio management system", "pms\\b"), "Wealth / portfolio platform", "WEALTH_PLATFORM", null),
            new Term(pattern("salesforce"), "Salesforce", "CRM", "Salesforce"),
            new Term(pattern("dynamics 365", "microsoft dynamics"), "Microsoft Dynamics 365", "CRM", "Microsoft"),
            new Term(pattern("crm\\b"), "CRM system", "CRM", null),
            new Term(pattern("swift"), "SWIFT messaging", "PAYMENTS", "SWIFT"),
            new Term(pattern("payment hub", "payments hub", "payment gateway"), "Payment hub", "PAYMENTS", null),
            new Term(pattern("data warehouse", "data lake", "\\bmis\\b", "reporting platform"), "Data warehouse / reporting platform", "DATA_AND_REPORTING", null),
            new Term(pattern("mobile app", "mobile banking", "internet banking", "client portal", "online portal"), "Digital channels (portal / mobile)", "DIGITAL_CHANNELS", null),
            new Term(pattern("active directory", "azure ad", "entra", "okta", "identity provider", "sso\\b", "single sign"), "Identity provider / SSO", "IDENTITY_AND_SECURITY", null),
            new Term(pattern("kms\\b", "hsm\\b", "key management"), "Key management (KMS / HSM)", "IDENTITY_AND_SECURITY", null),
            new Term(pattern("aws\\b", "amazon web services", "eu-west", "us-east"), "AWS cloud hosting", "HOSTING_AND_INFRASTRUCTURE", "Amazon Web Services"),
            new Term(pattern("azure\\b"), "Microsoft Azure hosting", "HOSTING_AND_INFRASTRUCTURE", "Microsoft"),
            new Term(pattern("google cloud", "gcp\\b"), "Google Cloud hosting", "HOSTING_AND_INFRASTRUCTURE", "Google"),
            new Term(pattern("on-premise", "on premise", "data centre", "data center", "dedicated cloud", "private cloud"), "Hosting model", "HOSTING_AND_INFRASTRUCTURE", null),
            new Term(pattern("kafka", "\\bmq\\b", "esb\\b", "api gateway", "mulesoft", "middleware"), "Integration middleware", "INTEGRATION_MIDDLEWARE", null),
            new Term(pattern("bloomberg"), "Bloomberg market data", "MARKET_DATA", "Bloomberg"),
            new Term(pattern("refinitiv", "reuters", "lseg"), "Refinitiv / LSEG market data", "MARKET_DATA", "LSEG"),
            new Term(pattern("market data"), "Market data feed", "MARKET_DATA", null));

    static final Set<String> INTEGRATION_DOMAINS = Set.of("CORE_BANKING", "CRM", "PAYMENTS", "IDENTITY_AND_SECURITY",
            "MARKET_DATA", "INTEGRATION_MIDDLEWARE", "DATA_AND_REPORTING", "WEALTH_PLATFORM");
    static final Pattern HISTORICAL = pattern("decommission", "retired", "previously", "formerly", "sunset");
    static final Pattern CURRENT = pattern("existing", "current", "incumbent", "legacy", "in place", "in use", "runs on", "uses");
    static final Pattern PLANNED = pattern("planned", "target", "future", "will", "to-be", "to be", "new ", "migrate to", "move to");

    private final ObjectMapper json;

    public A03FixtureStrategy(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "A03";
    }

    /** Mutable merge state for one system. */
    private static final class Found {
        Term term;
        String status;
        String strength;
        final Set<String> refs = new LinkedHashSet<>();
        final List<String> statuses = new ArrayList<>();
    }

    @Override
    public JsonNode generate(UseCaseDefinition definition, JsonNode ctx) {
        ObjectNode out = json.createObjectNode();
        ArrayNode warnings = json.createArrayNode();
        Map<String, Found> found = new LinkedHashMap<>();

        for (JsonNode f : items(ctx, "KNOWLEDGE_FACTS")) scan(s(f, "statement"), key(f), "CONFIRMED", found);
        for (JsonNode r : items(ctx, "RFP_ROWS")) scan(s(r, "requirementText"), key(r), "INFERRED", found);

        ArrayNode systems = out.putArray("systems");
        List<Found> integrationSystems = new ArrayList<>();
        for (Found x : found.values()) {
            Set<String> definite = new LinkedHashSet<>(x.statuses);
            definite.remove("UNKNOWN");
            String status = definite.size() == 1 ? definite.iterator().next() : "UNKNOWN";
            if (definite.size() > 1) {
                warnings.add(x.term.name() + ": sources disagree on status " + definite + "; kept UNKNOWN as a hypothesis to verify.");
            }
            ObjectNode sy = systems.addObject();
            sy.put("system_name", x.term.name());
            if (x.term.vendor() == null) sy.putNull("vendor"); else sy.put("vendor", x.term.vendor());
            sy.put("domain", x.term.domain());
            sy.put("status", status);
            sy.put("evidence_strength", definite.size() > 1 ? "HYPOTHESIS" : x.strength);
            sy.putNull("observed_at");
            if (INTEGRATION_DOMAINS.contains(x.term.domain())) {
                sy.put("integration_hypothesis", "If selected, our platform is likely to need an interface to the "
                        + x.term.name() + " (" + x.term.domain() + ").");
                integrationSystems.add(x);
            } else {
                sy.putNull("integration_hypothesis");
            }
            ArrayNode ev = sy.putArray("evidence_refs");
            x.refs.forEach(ev::add);
        }

        ArrayNode deps = out.putArray("integration_dependencies");
        for (JsonNode p : items(ctx, "OPPORTUNITY_PRODUCTS")) {
            for (Found x : integrationSystems) {
                ObjectNode d = deps.addObject();
                d.put("product_id", s(p, "productCode"));
                d.put("dependency", "Interface between " + A01FixtureStrategy.nz(s(p, "productName"), s(p, "productCode"))
                        + " and the " + x.term.name());
                ArrayNode ev = d.putArray("evidence_refs");
                ev.add(key(p));
                x.refs.forEach(ev::add);
            }
        }

        ArrayNode unknowns = out.putArray("unknowns");
        unknowns.add("Public disclosures, partner announcements and verified references were not searched: the research connector is not configured.");
        Set<String> domains = new LinkedHashSet<>();
        found.values().forEach(x -> domains.add(x.term.domain()));
        for (String d : List.of("CORE_BANKING", "CRM", "HOSTING_AND_INFRASTRUCTURE", "IDENTITY_AND_SECURITY")) {
            if (!domains.contains(d)) unknowns.add(d.replace('_', ' ').toLowerCase(java.util.Locale.ROOT) + ": no system named in verified facts or RFP rows.");
        }
        if (items(ctx, "RFP_ROWS").isEmpty()) unknowns.add("No imported RFP rows were available to read.");
        out.set("warnings", warnings);
        return out;
    }

    private static void scan(String text, String key, String strength, Map<String, Found> found) {
        if (text == null) return;
        for (Term t : TERMS) {
            if (!t.p().matcher(text).find()) continue;
            // A specific vendor term wins over its generic domain term in the same sentence.
            if (t.vendor() == null && TERMS.stream().anyMatch(o -> o.vendor() != null && o.domain().equals(t.domain()) && o.p().matcher(text).find())) {
                continue;
            }
            Found x = found.computeIfAbsent(t.name(), n -> {
                Found nf = new Found();
                nf.term = t;
                nf.strength = strength;
                return nf;
            });
            if ("CONFIRMED".equals(strength)) x.strength = "CONFIRMED";
            x.refs.add(key);
            x.statuses.add(status(text));
        }
    }

    static String status(String text) {
        if (HISTORICAL.matcher(text).find()) return "HISTORICAL";
        if (CURRENT.matcher(text).find()) return "CURRENT";
        if (PLANNED.matcher(text).find()) return "PLANNED";
        return "UNKNOWN";
    }
}
