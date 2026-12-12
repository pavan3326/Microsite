package com.intellect.dealstudio.ai.usecase.research;

import static com.intellect.dealstudio.ai.usecase.research.ResearchText.clauses;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.containsIgnoreCase;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.first;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.items;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.key;
import static com.intellect.dealstudio.ai.usecase.research.ResearchText.overlap;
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
 * A10 Win Strategy & Executive Brief, deterministic fixture (research wave, 12-Dec-2026).
 *
 * Replaces the templated A10 artifact ("Buying committee coverage: N stakeholder(s)"). Requirement source: Digital
 * Experts spec v0.2 DE-03 AI-16 Win strategy: input priority_refs, competitor_refs, stakeholder_refs; output
 * theme_id, theme, priority_refs, proof_asset_ids, action, suggested_owner_role, success_measure; control "link themes
 * to evidence and owner; do not guarantee win probability or invent customer preference; unresolved themes flagged";
 * acceptance "a theme without evidence is labelled hypothesis and cannot be published as fact". Rules:
 *   1. candidate themes, in order: the win themes the account team recorded, then the recorded competitive edge,
 *      then pain points no theme already covers ("Resolve <pain point>"), then the opportunity topic if nothing else;
 *   2. priority_refs = VERIFIED facts and pursuit pain points that share a significant word with the theme. A theme
 *      with at least one priority ref is EVIDENCED; otherwise HYPOTHESIS (AI-16 acceptance). A pain-point theme is
 *      evidenced by the pain point itself;
 *   3. owner role by keyword: hosting / cloud / integration / architecture / security / sandbox -> TCH; regulatory /
 *      suitability / onboarding / workflow -> FNL; price / licence / commercial -> BMG; otherwise SEL;
 *   4. action and success measure are templated from the theme and, when present, the first stakeholder whose
 *      authority a person confirmed (the sponsor to validate with); never a win probability;
 *   5. a competitor theme ("Differentiate against <competitor> ...") is added when a competitor is named; it is a
 *      HYPOTHESIS unless a VERIFIED fact names the competitor;
 *   6. proof_asset_ids are empty: no proof library source is wired to A10 yet, and the unknowns say so;
 *   7. the executive brief counts evidenced vs hypothesis themes and confirmed decision makers and lists open risks
 *      (no confirmed decision maker, hypotheses, no proof assets, unknown competitor position).
 */
@Component
public class A10FixtureStrategy implements FixtureStrategy {

    static final Map<String, Pattern> OWNER = new LinkedHashMap<>();

    static {
        OWNER.put("TCH", pattern("host", "cloud", "integrat", "architect", "security", "sandbox", "infrastructure", "api", "migration"));
        OWNER.put("FNL", pattern("regulat", "suitab", "onboard", "workflow", "complian", "fca", "mifid", "report", "family", "trust"));
        OWNER.put("BMG", pattern("price", "pricing", "licen", "commercial", "cost", "fee", "tco"));
    }

    private final ObjectMapper json;

    public A10FixtureStrategy(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "A10";
    }

    @Override
    public JsonNode generate(UseCaseDefinition definition, JsonNode ctx) {
        ObjectNode out = json.createObjectNode();
        JsonNode opp = first(ctx, "OPPORTUNITY");
        JsonNode pursuit = first(ctx, "PURSUIT_PROFILE");
        List<JsonNode> facts = items(ctx, "KNOWLEDGE_FACTS");
        List<JsonNode> people = items(ctx, "STAKEHOLDERS");
        List<JsonNode> competitors = items(ctx, "COMPETITORS");
        List<String> pains = pursuit == null ? List.of() : clauses(s(pursuit, "painPoints"));

        JsonNode sponsor = null;
        int confirmedDm = 0;
        for (JsonNode p : people) {
            boolean confirmed = "CONFIRMED".equals(s(p, "authorityStatus"));
            if (confirmed && sponsor == null) sponsor = p;
            if (confirmed && "DECISION_MAKER".equals(s(p, "pursuitRole"))) confirmedDm++;
        }

        List<String[]> candidates = new ArrayList<>(); // {theme, origin}
        if (pursuit != null) {
            clauses(s(pursuit, "winThemes")).forEach(t -> candidates.add(new String[] {t, "WIN_THEME"}));
            clauses(s(pursuit, "competitiveEdge")).forEach(t -> candidates.add(new String[] {t, "EDGE"}));
        }
        for (String p : pains) {
            boolean covered = candidates.stream().anyMatch(c -> !overlap(c[0], p).isEmpty());
            if (!covered) candidates.add(new String[] {"Resolve " + p, "PAIN"});
        }
        if (candidates.isEmpty() && opp != null && s(opp, "topic") != null) candidates.add(new String[] {s(opp, "topic"), "TOPIC"});

        ArrayNode themes = out.putArray("themes");
        int evidenced = 0;
        int n = 0;
        for (String[] c : candidates) {
            if (n >= 8) break;
            String theme = c[0];
            Set<String> prio = new LinkedHashSet<>();
            for (JsonNode f : facts) if (!overlap(theme, s(f, "statement")).isEmpty()) prio.add(key(f));
            boolean painLinked = pursuit != null && ("PAIN".equals(c[1]) || pains.stream().anyMatch(p -> !overlap(theme, p).isEmpty()));
            if (painLinked) prio.add(key(pursuit));
            boolean ev = !prio.isEmpty();
            if (ev) evidenced++;
            themes.add(theme(++n, theme, ev, prio, sponsor, c[1], opp, pursuit));
        }
        for (JsonNode comp : competitors) {
            if (n >= 10) break;
            String name = s(comp, "name");
            Set<String> prio = new LinkedHashSet<>();
            for (JsonNode f : facts) if (containsIgnoreCase(s(f, "statement"), name)) prio.add(key(f));
            String edge = pursuit == null ? null : s(pursuit, "competitiveEdge");
            String theme = "Differentiate against " + name + (edge == null ? "" : " on " + ResearchText.clip(clauses(edge).isEmpty() ? edge : clauses(edge).get(0), 120));
            ObjectNode t = theme(++n, theme, !prio.isEmpty(), prio, sponsor, "COMPETITOR", opp, pursuit);
            ((ArrayNode) t.get("evidence_refs")).add(key(comp));
            if (!prio.isEmpty()) evidenced++;
            themes.add(t);
        }

        int hypotheses = themes.size() - evidenced;
        ObjectNode brief = out.putObject("executive_brief");
        String account = opp == null ? "The prospect" : A01FixtureStrategy.nz(s(opp, "accountName"), "The prospect");
        brief.put("headline", account + ": " + (opp == null ? "pursuit" : A01FixtureStrategy.nz(s(opp, "topic"), "pursuit")));
        brief.put("summary", themes.size() + " win theme(s): " + evidenced + " backed by evidence, " + hypotheses
                + " still hypotheses. " + people.size() + " stakeholder(s) mapped, " + confirmedDm
                + " decision maker(s) confirmed by the account team. No win probability is estimated.");
        brief.put("confirmed_decision_makers", confirmedDm);
        ArrayNode risks = brief.putArray("open_risks");
        if (confirmedDm == 0) risks.add("No decision maker is confirmed by the account team.");
        if (hypotheses > 0) risks.add(hypotheses + " theme(s) have no evidence and must not be presented as fact.");
        risks.add("No proof assets are linked to the themes yet.");
        if (!competitors.isEmpty()) risks.add("Competitor position is not evidenced beyond verified facts.");

        ArrayNode unknowns = out.putArray("unknowns");
        unknowns.add("Proof assets (case studies, references) were not matched: no proof library source is wired to A10 yet.");
        unknowns.add("Customer preferences are not verified; themes reflect the account team's records and verified facts only.");
        if (pursuit == null) unknowns.add("No pursuit record (pain points, win themes) is available.");
        out.putArray("warnings");
        return out;
    }

    private ObjectNode theme(int n, String theme, boolean evidenced, Set<String> prio, JsonNode sponsor, String origin,
                             JsonNode opp, JsonNode pursuit) {
        ObjectNode t = json.createObjectNode();
        t.put("theme_id", "T" + n);
        t.put("theme", ResearchText.clip(theme, 300));
        t.put("status", evidenced ? "EVIDENCED" : "HYPOTHESIS");
        ArrayNode pr = t.putArray("priority_refs");
        prio.forEach(pr::add);
        t.putArray("proof_asset_ids");
        String owner = ResearchText.classify(theme, OWNER, "SEL");
        String who = sponsor == null ? "the sponsor once confirmed" : A01FixtureStrategy.nz(s(sponsor, "fullName"), "the confirmed sponsor");
        t.put("action", (evidenced ? "Show" : "Test") + " \"" + ResearchText.clip(theme, 120) + "\" with " + who
                + ("TCH".equals(owner) || "FNL".equals(owner) ? " in a scripted demo or architecture session." : " in the next executive meeting."));
        t.put("suggested_owner_role", owner);
        t.put("success_measure", (evidenced ? "The prospect confirms" : "The prospect confirms or rejects") + " \""
                + ResearchText.clip(theme, 80) + "\" as a buying criterion.");
        ArrayNode ev = t.putArray("evidence_refs");
        prio.forEach(ev::add);
        if (("WIN_THEME".equals(origin) || "EDGE".equals(origin)) && pursuit != null && !prio.contains(key(pursuit))) ev.add(key(pursuit));
        if ("TOPIC".equals(origin) && opp != null) ev.add(key(opp));
        if (sponsor != null) ev.add(key(sponsor));
        return t;
    }
}
