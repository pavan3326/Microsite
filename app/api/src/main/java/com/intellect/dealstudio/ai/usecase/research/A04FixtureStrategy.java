package com.intellect.dealstudio.ai.usecase.research;

import static com.intellect.dealstudio.ai.usecase.research.ResearchText.items;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.key;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.pattern;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.s;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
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
 * A04 Stakeholder & Buying Committee, deterministic fixture (research wave, 12-Dec-2026).
 *
 * Replaces the templated A04 branch of AiResearchAgentEngine (a stakeholder head-count sentence). Requirement source:
 * Digital Experts spec v0.2 DE-02 AI-10 Buying committee analysis: "suggest sponsor, decision maker, evaluator,
 * influencer or unknown", "unknown roles remain unknown", "job title alone is insufficient to establish decision
 * authority", "an executive with no purchase evidence is marked unconfirmed"; DE-02 approval rule "decision-maker
 * status is a user-confirmed business classification"; AI-08 "ambiguous identity stays separate". Rules:
 *   1. the pursuit role the account team recorded (DS_OPP_STAKEHOLDER.PURSUIT_ROLE) is carried as a suggestion:
 *      SPONSOR, DECISION_MAKER, EVALUATOR, INFLUENCER as is; PROCUREMENT and TECHNICAL_REVIEWER -> EVALUATOR;
 *   2. title cues add suggestions only, never authority: technology / architecture / security / data / procurement
 *      titles -> EVALUATOR; executive titles (chief, head, director, managing, president) -> INFLUENCER. A title can
 *      never produce DECISION_MAKER;
 *   3. AUTHORITY_STATUS NOT_DECISION_MAKER removes DECISION_MAKER from the suggestions;
 *   4. nothing suggested -> [UNKNOWN];
 *   5. confirmation_state = USER_CONFIRMED only when a person already set AUTHORITY_STATUS = CONFIRMED; otherwise
 *      UNCONFIRMED. The fixture never upgrades anyone (and the handler re-checks this for any provider);
 *   6. missing_information: purchase / budget authority evidence for unconfirmed sponsors, decision makers and
 *      executives; the role itself for UNKNOWN; the business unit when the department is blank;
 *   7. coverage gaps: SPONSOR, DECISION_MAKER, EVALUATOR with no member suggesting it, and "no user-confirmed
 *      decision maker" when DECISION_MAKER is only suggested;
 *   8. two stakeholders with the same name are kept separate and warned (AI-08).
 * Names arrive pseudonymised under MASK ([[PERSON_n]]) and are passed through.
 */
@Component
public class A04FixtureStrategy implements FixtureStrategy {

    static final Pattern TECH_TITLE = pattern("cio", "cto", "ciso", "cdo", "chief information", "chief technology",
            "chief digital", "chief data", "technolog", "architect", "it ", "information technology", "security", "data",
            "engineering", "infrastructure");
    static final Pattern PROCUREMENT_TITLE = pattern("procure", "sourcing", "vendor", "purchas");
    static final Pattern EXEC_TITLE = pattern("chief", "ceo", "coo", "cfo", "head", "director", "managing", "president",
            "partner", "executive", "general manager");

    private final ObjectMapper json;

    public A04FixtureStrategy(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "A04";
    }

    @Override
    public JsonNode generate(UseCaseDefinition definition, JsonNode ctx) {
        ObjectNode out = json.createObjectNode();
        ArrayNode members = out.putArray("members");
        ArrayNode warnings = json.createArrayNode();
        List<JsonNode> people = items(ctx, "STAKEHOLDERS");
        Set<String> suggestedAll = new LinkedHashSet<>();
        boolean confirmedDecisionMaker = false;
        Map<String, String> byName = new HashMap<>();
        List<String> allKeys = new ArrayList<>();

        for (JsonNode p : people) {
            allKeys.add(key(p));
            String name = A01FixtureStrategy.nz(s(p, "fullName"), "Unnamed stakeholder");
            String title = s(p, "jobTitle");
            String recorded = A01FixtureStrategy.nz(s(p, "pursuitRole"), "UNKNOWN");
            String authority = A01FixtureStrategy.nz(s(p, "authorityStatus"), "UNKNOWN");
            Set<String> roles = new LinkedHashSet<>();
            List<String> why = new ArrayList<>();

            switch (recorded) {
                case "SPONSOR", "DECISION_MAKER", "EVALUATOR", "INFLUENCER" -> {
                    roles.add(recorded);
                    why.add("the account team recorded the pursuit role " + recorded);
                }
                case "PROCUREMENT", "TECHNICAL_REVIEWER" -> {
                    roles.add("EVALUATOR");
                    why.add("the recorded pursuit role " + recorded + " evaluates suppliers");
                }
                default -> { /* OTHER / UNKNOWN: no suggestion from the record */ }
            }
            if (title != null && (TECH_TITLE.matcher(title + " ").find() || PROCUREMENT_TITLE.matcher(title).find())) {
                if (roles.add("EVALUATOR")) why.add("the title \"" + title + "\" suggests an evaluation role");
            } else if (title != null && EXEC_TITLE.matcher(title).find()) {
                if (roles.add("INFLUENCER")) why.add("the title \"" + title + "\" suggests influence; a title alone does not establish decision authority");
            }
            if ("NOT_DECISION_MAKER".equals(authority) && roles.remove("DECISION_MAKER")) {
                why.add("decision maker removed because the account team recorded NOT_DECISION_MAKER");
            }
            if (roles.isEmpty()) {
                roles.add("UNKNOWN");
                why.add("no recorded role or title cue, so the role stays unknown");
            }
            boolean userConfirmed = "CONFIRMED".equals(authority);
            if (userConfirmed && roles.contains("DECISION_MAKER")) confirmedDecisionMaker = true;
            suggestedAll.addAll(roles);

            List<String> missing = new ArrayList<>();
            boolean exec = title != null && EXEC_TITLE.matcher(title).find();
            if (!userConfirmed && (roles.contains("DECISION_MAKER") || roles.contains("SPONSOR") || exec)) {
                missing.add("Documented purchase or budget authority");
            }
            if (roles.contains("UNKNOWN")) missing.add("Role in the buying decision");
            if (s(p, "department") == null) missing.add("Business unit");

            ObjectNode m = members.addObject();
            m.put("source_ref", key(p));
            ArrayNode r = m.putArray("suggested_roles");
            roles.forEach(r::add);
            m.put("rationale", name + ": " + String.join("; ", why) + "."
                    + (userConfirmed ? " Authority was confirmed by a person on the account team." : " Authority is not confirmed."));
            m.putArray("evidence_refs").add(key(p));
            m.put("confirmation_state", userConfirmed ? "USER_CONFIRMED" : "UNCONFIRMED");
            ArrayNode mi = m.putArray("missing_information");
            missing.forEach(mi::add);

            String norm = name.toLowerCase(Locale.ROOT).replaceAll("\\s+", " ").trim();
            String prev = byName.putIfAbsent(norm, key(p));
            if (prev != null) {
                warnings.add(prev + " and " + key(p) + " have the same name; kept as separate people until identity is confirmed.");
            }
        }

        ArrayNode gaps = out.putArray("coverage_gaps");
        for (String role : List.of("SPONSOR", "DECISION_MAKER", "EVALUATOR")) {
            if (!suggestedAll.contains(role)) {
                ObjectNode g = gaps.addObject();
                g.put("role", role);
                g.put("gap", "No stakeholder is suggested as " + role.toLowerCase(Locale.ROOT).replace('_', ' ') + ".");
                ArrayNode ev = g.putArray("evidence_refs");
                allKeys.forEach(ev::add);
            }
        }
        if (suggestedAll.contains("DECISION_MAKER") && !confirmedDecisionMaker) {
            ObjectNode g = gaps.addObject();
            g.put("role", "DECISION_MAKER");
            g.put("gap", "A decision maker is suggested but no person has confirmed decision authority.");
            ArrayNode ev = g.putArray("evidence_refs");
            allKeys.forEach(ev::add);
        }

        ArrayNode unknowns = out.putArray("unknowns");
        unknowns.add("Interaction history (meetings, engagement records) was not used: no interaction source is wired to A04.");
        unknowns.add("Current titles and affiliations are not checked against official leadership pages: the research connector is not configured.");
        out.set("warnings", warnings);
        return out;
    }
}
