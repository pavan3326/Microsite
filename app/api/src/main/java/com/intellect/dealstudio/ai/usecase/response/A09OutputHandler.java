package com.intellect.dealstudio.ai.usecase.response;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.intellect.dealstudio.ai.usecase.OutputHandler;
import com.intellect.dealstudio.ai.usecase.context.ContextItem;
import com.intellect.dealstudio.ai.usecase.delivery.DerivedArtifactWriter;

/**
 * A09 output handler: one versioned RESPONSE_DRAFT (DS_AI_DERIVED_ARTIFACT, INTERNAL DRAFT) holding the cited
 * draft answer per requirement line (branch feat/ai-usecases-delivery, 12-Dec-2026). Replaces the templated
 * RESPONSE_SYNTHESIS branch of AiWorkflowArtifactsService.
 *
 * Deterministic guards applied to whatever the provider returned (spec v0.2 AI-24):
 *   - each response must answer a REQUIREMENT_LINES item and cite at least one FITMENT_FINDINGS item OF THAT LINE;
 *     otherwise it is dropped with a warning (start from the reviewed fit, BR-03 source check);
 *   - the label may not be stronger than the line's assessed fit: FULLY_COMPLIANT needs a FIT finding,
 *     PARTIALLY_COMPLIANT a FIT or PARTIAL one; a stronger label is downgraded to QUALIFIED
 *     ("an unknown fit yields a qualified response rather than unconditional compliance");
 *   - a draft that promises a date, price, free or custom work ("no unapproved promises") is flagged in warnings
 *     and carries a caveat for the reviewer - it is not silently rewritten.
 * The draft is not written to DS_BID_REQUIREMENT_LINE (that is a canonical record; the SME edits and applies it).
 */
@Component
public class A09OutputHandler implements OutputHandler {

    private static final Pattern PROMISE = Pattern.compile(
            "(\\bwill be (delivered|available) (by|in)\\b|\\bguarantee|\\bfree of charge\\b|\\bat no (extra )?cost\\b|"
                    + "\\bwe will (build|develop|customi[sz]e)\\b|[£$€]\\s?\\d|\\b\\d+\\s?(usd|gbp|eur|inr)\\b|\\bby (q[1-4]|january|february|march|"
                    + "april|may|june|july|august|september|october|november|december)\\b)",
            Pattern.CASE_INSENSITIVE);

    private final DerivedArtifactWriter writer;

    public A09OutputHandler(DerivedArtifactWriter writer) {
        this.writer = writer;
    }

    @Override
    public String useCaseCode() {
        return "A09";
    }

    @Override
    @Transactional
    public Result apply(RunContext ctx, JsonNode output) {
        Map<String, ContextItem> byKey = ctx.pack().byKey();
        List<String> warnings = new ArrayList<>();
        output.path("warnings").forEach(w -> warnings.add(w.asText()));
        Set<String> cited = new LinkedHashSet<>();
        Set<String> answered = new LinkedHashSet<>();
        Map<String, Integer> counts = new LinkedHashMap<>();
        StringBuilder rows = new StringBuilder();

        for (JsonNode r : output.path("responses")) {
            String key = r.path("source_ref").asText();
            ContextItem line = byKey.get(key);
            if (line == null || !"REQUIREMENT_LINES".equals(line.source())) {
                warnings.add("Response citing " + key + " ignored: not a requirement line of this bid.");
                continue;
            }
            if (!answered.add(key)) {
                warnings.add("Second response for " + key + " ignored.");
                continue;
            }
            String lineRef = String.valueOf(line.data().get("lineRef"));
            List<ContextItem> findings = new ArrayList<>();
            List<String> evidenceKeys = new ArrayList<>();
            for (JsonNode e : r.path("evidence_refs")) {
                ContextItem ev = byKey.get(e.asText());
                if (ev == null) continue;
                if ("FITMENT_FINDINGS".equals(ev.source())) {
                    if (!lineRef.equals(String.valueOf(ev.data().get("lineRef")))) {
                        warnings.add(key + ": fitment " + ev.key() + " belongs to another line; ignored.");
                        continue;
                    }
                    findings.add(ev);
                }
                evidenceKeys.add(ev.key());
            }
            if (findings.isEmpty()) {
                warnings.add(key + " (line " + lineRef + "): no fit finding of this line cited; response dropped.");
                continue;
            }
            Set<String> fits = new LinkedHashSet<>();
            findings.forEach(f -> fits.add(String.valueOf(f.data().get("fitStatus"))));
            String label = r.path("compliance_label").asText("QUALIFIED");
            boolean allowed = switch (label) {
                case "FULLY_COMPLIANT" -> fits.contains("FIT");
                case "PARTIALLY_COMPLIANT" -> fits.contains("FIT") || fits.contains("PARTIAL");
                case "NOT_COMPLIANT" -> fits.contains("GAP");
                default -> true;
            };
            List<String> caveats = new ArrayList<>();
            r.path("caveats").forEach(c -> caveats.add(c.asText()));
            if (!allowed) {
                warnings.add(key + " (line " + lineRef + "): label " + label + " is stronger than the assessed fit " + fits
                        + "; downgraded to QUALIFIED.");
                caveats.add("Label downgraded from " + label + ": the assessed fit is " + fits + ".");
                label = "QUALIFIED";
            }
            String draft = r.path("draft_answer").asText("");
            if (PROMISE.matcher(draft).find()) {
                warnings.add(key + " (line " + lineRef + "): the draft appears to promise a date, price or custom work; check before use.");
                caveats.add("Reviewer: the wording may contain an unapproved promise.");
            }
            cited.addAll(evidenceKeys);
            counts.merge(label, 1, Integer::sum);
            List<String> unresolved = new ArrayList<>();
            r.path("unresolved").forEach(u -> unresolved.add(u.asText()));
            List<String> assumptions = new ArrayList<>();
            r.path("assumptions").forEach(a -> assumptions.add(a.asText()));
            rows.append("| ").append(cell(lineRef)).append(" | ").append(label).append(" | ").append(cell(draft))
                    .append(" | ").append(cell(String.join("; ", caveats)))
                    .append(" | ").append(cell(String.join("; ", unresolved)))
                    .append(" | ").append(cell(String.join(", ", evidenceKeys.stream().map(k -> byKey.get(k).ref()).toList())))
                    .append(" |\n");
            if (!assumptions.isEmpty()) {
                rows.append("|  | _assumptions_ | ").append(cell(String.join("; ", assumptions))).append(" |  |  |  |\n");
            }
        }

        int created = answered.isEmpty() || counts.isEmpty() ? 0 : 1;
        String opp = ctx.scope().oppRef() != null ? ctx.scope().oppRef() : ctx.scope().scopeRef();
        if (created == 0) {
            return new Result(0, "A09: no response could be drafted (no line had a cited fit finding).", warnings);
        }
        String md = "## Cited RFP response draft (" + opp + ")\n\n"
                + "_Internal draft for SME review (" + ctx.mode() + "). Labels follow the assessed fit; nothing here is "
                + "approved or published (PUB-01)._\n\n"
                + "| Line | Compliance | Draft answer | Caveats | Unresolved | Evidence |\n"
                + "|---|---|---|---|---|---|\n" + rows
                + (warnings.isEmpty() ? "" : "\n### Warnings\n" + String.join("\n", warnings.stream().map(w -> "- " + w).toList()) + "\n");
        writer.write(ctx, "A09", "RESPONSE_DRAFT", "A09 Cited RFP Response Draft — " + opp, md, cited);
        int total = counts.values().stream().mapToInt(Integer::intValue).sum();
        return new Result(created, "A09 drafted " + total + " cited response(s) " + counts + " as an internal draft.", warnings);
    }

    private static String cell(String s) {
        return s == null ? "" : s.replace("|", "/").replace("\n", " ");
    }
}
