package com.intellect.dealstudio.ai.usecase.collateral;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.intellect.dealstudio.ai.usecase.OutputHandler;
import com.intellect.dealstudio.ai.usecase.context.ContextItem;
import com.intellect.dealstudio.ai.usecase.delivery.DerivedArtifactWriter;

/**
 * A11 output handler: one versioned COLLATERAL_DRAFT (DS_AI_DERIVED_ARTIFACT, INTERNAL DRAFT) built from the
 * validated collateral (branch feat/ai-usecases-delivery, 12-Dec-2026). Replaces the templated COLLATERAL_DRAFT
 * branch of AiWorkflowArtifactsService. Approve and publish stay the existing PUB-01 human actions.
 *
 * Claim checks applied to the provider's output (spec v0.2 AI-32 / AI-35 / DE-06):
 *   - an EVIDENCED claim with no evidence key is demoted to HYPOTHESIS ("evidence for material claims");
 *   - any figure (digits) in a claim or metric must appear in the text of a cited PROOF_POINTS, KNOWLEDGE_FACTS or
 *     LIBRARY_ANSWERS item; otherwise the claim becomes a HYPOTHESIS / the metric is dropped ("no unsupported quantified benefits";
 *     acceptance "unverified 30% saving is not stated as delivered benefit");
 *   - product codes outside the confirmed scope are dropped (AI-13);
 *   - the draft is INTERNAL; hypotheses are labelled in the markdown so a reviewer sees them before approval.
 */
@Component
public class A11OutputHandler implements OutputHandler {

    private static final Pattern NUMBER = Pattern.compile("\\d+(?:[.,]\\d+)?");

    private final DerivedArtifactWriter writer;

    public A11OutputHandler(DerivedArtifactWriter writer) {
        this.writer = writer;
    }

    @Override
    public String useCaseCode() {
        return "A11";
    }

    @Override
    @Transactional
    public Result apply(RunContext ctx, JsonNode output) {
        Map<String, ContextItem> byKey = ctx.pack().byKey();
        Set<String> products = new LinkedHashSet<>();
        ctx.pack().itemsFrom("OPPORTUNITY_PRODUCTS").forEach(p -> products.add(String.valueOf(p.data().get("productCode"))));
        List<String> warnings = new ArrayList<>();
        output.path("warnings").forEach(w -> warnings.add(w.asText()));
        Set<String> cited = new LinkedHashSet<>();
        String opp = ctx.scope().oppRef() != null ? ctx.scope().oppRef() : ctx.scope().scopeRef();

        StringBuilder md = new StringBuilder();
        md.append("## ").append(output.path("headline").asText()).append("\n\n");
        md.append("_Client collateral draft (").append(ctx.mode()).append("). Internal until approved and published (PUB-01). ")
                .append("Items marked *hypothesis* are not evidenced._\n\n");
        md.append("### The challenge\n").append(output.path("problem").path("text").asText()).append(refs(output.path("problem").path("source_refs"), byKey, cited)).append("\n\n");
        md.append("### Our proposition\n").append(output.path("proposition").path("text").asText()).append(refs(output.path("proposition").path("source_refs"), byKey, cited)).append("\n\n");

        int hypotheses = 0;
        md.append("### Outcomes\n");
        for (JsonNode o : output.path("outcomes")) hypotheses += claim(md, o, byKey, cited, warnings, "outcome");
        md.append("\n### Why us\n");
        for (JsonNode d : output.path("differentiators")) hypotheses += claim(md, d, byKey, cited, warnings, "differentiator");

        md.append("\n### Value by need\n| Need | Product | Outcome | Measure | Basis |\n|---|---|---|---|---|\n");
        int valuePoints = 0;
        for (JsonNode v : output.path("value_points")) {
            String product = v.path("product_code").asText("");
            if (!product.isBlank() && !products.contains(product)) {
                warnings.add("Value point for product " + product + " dropped: not in the confirmed scope.");
                continue;
            }
            List<ContextItem> ev = items(v.path("evidence_refs"), byKey);
            String metric = v.path("metric").isNull() ? null : v.path("metric").asText(null);
            String qualification = v.path("qualification").asText("");
            if (metric != null && !figuresSupported(metric, ev)) {
                warnings.add("Metric '" + metric + "' has no documented basis in the cited proof or fact; removed.");
                metric = null;
                qualification = "Expected benefit; no documented figure (hypothesis).";
            }
            ev.forEach(i -> cited.add(i.key()));
            md.append("| ").append(cell(v.path("need").asText())).append(" | ").append(cell(product)).append(" | ")
                    .append(cell(v.path("outcome").asText())).append(" | ").append(metric == null ? "—" : cell(metric))
                    .append(" | ").append(cell(qualification)).append(" |\n");
            valuePoints++;
        }
        List<String> assumptions = new ArrayList<>();
        output.path("assumptions").forEach(a -> assumptions.add(a.asText()));
        if (!assumptions.isEmpty()) md.append("\n### Assumptions\n").append(String.join("\n", assumptions.stream().map(a -> "- " + a).toList())).append("\n");
        if (!warnings.isEmpty()) md.append("\n### Reviewer notes\n").append(String.join("\n", warnings.stream().map(w -> "- " + w).toList())).append("\n");

        writer.write(ctx, "A11", "COLLATERAL_DRAFT", "A11 Client Collateral Draft — " + opp, md.toString(), cited);
        return new Result(1, "A11 drafted client collateral for " + opp + " (" + output.path("outcomes").size() + " outcome(s), "
                + valuePoints + " value point(s), " + hypotheses + " hypothesis claim(s)).", warnings);
    }

    /** Writes one claim line; returns 1 when it is (or became) a hypothesis. */
    private int claim(StringBuilder md, JsonNode c, Map<String, ContextItem> byKey, Set<String> cited, List<String> warnings, String what) {
        String text = c.path("text").asText();
        List<ContextItem> ev = items(c.path("evidence_refs"), byKey);
        boolean evidenced = "EVIDENCED".equals(c.path("claim_type").asText());
        if (evidenced && ev.isEmpty()) {
            warnings.add("The " + what + " '" + clip(text) + "' had no evidence; shown as a hypothesis.");
            evidenced = false;
        }
        if (evidenced && !figuresSupported(text, ev)) {
            warnings.add("The " + what + " '" + clip(text) + "' states a figure its evidence does not contain; shown as a hypothesis.");
            evidenced = false;
        }
        ev.forEach(i -> cited.add(i.key()));
        md.append("- ").append(text).append(evidenced ? "" : " *(hypothesis)*")
                .append(ev.isEmpty() ? "" : " [" + String.join(", ", ev.stream().map(ContextItem::ref).toList()) + "]").append('\n');
        return evidenced ? 0 : 1;
    }

    /**
     * Every number in the text must occur in the text of a cited PROOF_POINTS, KNOWLEDGE_FACTS or LIBRARY_ANSWERS
     * item (approved, documented sources). The opportunity itself is never a basis for a figure.
     */
    static boolean figuresSupported(String text, List<ContextItem> evidence) {
        Matcher m = NUMBER.matcher(text == null ? "" : text);
        StringBuilder basis = new StringBuilder();
        for (ContextItem i : evidence) {
            if ("PROOF_POINTS".equals(i.source()) || "KNOWLEDGE_FACTS".equals(i.source())
                    || "LIBRARY_ANSWERS".equals(i.source())) basis.append(' ').append(i.data());
        }
        String b = basis.toString();
        while (m.find()) {
            if (!b.contains(m.group())) return false;
        }
        return true;
    }

    private static List<ContextItem> items(JsonNode keys, Map<String, ContextItem> byKey) {
        List<ContextItem> out = new ArrayList<>();
        for (JsonNode k : keys) {
            ContextItem i = byKey.get(k.asText());
            if (i != null) out.add(i);
        }
        return out;
    }

    private static String refs(JsonNode keys, Map<String, ContextItem> byKey, Set<String> cited) {
        List<String> r = new ArrayList<>();
        for (ContextItem i : items(keys, byKey)) {
            cited.add(i.key());
            r.add(i.ref());
        }
        return r.isEmpty() ? "" : " [" + String.join(", ", r) + "]";
    }

    private static String cell(String s) {
        return s == null ? "" : s.replace("|", "/").replace("\n", " ");
    }

    private static String clip(String s) {
        return s.length() <= 80 ? s : s.substring(0, 79) + "…";
    }
}
