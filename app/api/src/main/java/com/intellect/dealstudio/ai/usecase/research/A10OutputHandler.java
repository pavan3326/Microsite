package com.intellect.dealstudio.ai.usecase.research;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.intellect.dealstudio.ai.usecase.OutputHandler;

/**
 * A10 Win Strategy & Executive Brief output handler (research wave, 12-Dec-2026). Spec v0.2 DE-03 AI-16, BR-04.
 *
 * Writes a versioned DRAFT WIN_STRATEGY artifact (table and kind of the templated branch it replaces). Guards:
 *   - a priority ref that is not a context item key is dropped with a warning (BR-03; the runner checks only
 *     source_ref / source_refs / evidence_refs);
 *   - a theme marked EVIDENCED with no remaining priority ref is downgraded to HYPOTHESIS with a warning (AI-16
 *     acceptance "a theme without evidence is labelled hypothesis and cannot be published as fact");
 *   - hypotheses are rendered in their own section with a "not for client use as fact" note;
 *   - an executive summary that states a win probability or a guarantee is replaced with a neutral line and a
 *     warning (AI-16 "do not guarantee win probability");
 *   - the brief stays INTERNAL / DRAFT; approval and Deal Room publication remain the existing human actions (PUB-01).
 */
@Component
public class A10OutputHandler implements OutputHandler {

    static final Pattern PROBABILITY = Pattern.compile("\\b\\d{1,3}\\s?%|probabilit|guarantee|certain to win|will win",
            Pattern.CASE_INSENSITIVE);

    private final DerivedArtifactWriter writer;

    public A10OutputHandler(DerivedArtifactWriter writer) {
        this.writer = writer;
    }

    @Override
    public String useCaseCode() {
        return "A10";
    }

    @Override
    @Transactional
    public Result apply(RunContext ctx, JsonNode output) {
        List<String> warnings = new ArrayList<>(ResearchText.texts(output.path("warnings")));
        Set<String> cited = new LinkedHashSet<>();
        JsonNode brief = output.path("executive_brief");
        String summary = brief.path("summary").asText("");
        if (PROBABILITY.matcher(summary).find()) {
            warnings.add("Executive summary stated a win probability or guarantee; replaced (AI-16).");
            summary = "Summary withheld: it stated a win probability, which this brief must not do.";
        }
        StringBuilder md = new StringBuilder("## Win Strategy & Executive Brief (" + ctx.scope().oppRef() + ")\n\n");
        md.append("**").append(A03OutputHandler.cell(brief.path("headline").asText())).append("**\n\n").append(summary).append('\n');

        StringBuilder evidencedMd = new StringBuilder();
        StringBuilder hypothesisMd = new StringBuilder();
        int evidenced = 0;
        int hypotheses = 0;
        for (JsonNode t : output.path("themes")) {
            List<String> prio = new ArrayList<>();
            for (String k : ResearchText.texts(t.path("priority_refs"))) {
                if (ctx.pack().byKey(k).isPresent()) prio.add(k);
                else warnings.add(t.path("theme_id").asText() + ": priority ref " + k + " is not in the context; dropped.");
            }
            String status = t.path("status").asText("HYPOTHESIS");
            if ("EVIDENCED".equals(status) && prio.isEmpty()) {
                status = "HYPOTHESIS";
                warnings.add(t.path("theme_id").asText() + ": marked evidenced without a priority ref; labelled hypothesis.");
            }
            List<String> refs = ResearchText.texts(t.path("evidence_refs"));
            cited.addAll(refs);
            cited.addAll(prio);
            List<String> proofs = ResearchText.texts(t.path("proof_asset_ids"));
            String line = "\n- **" + t.path("theme_id").asText() + " " + A03OutputHandler.cell(t.path("theme").asText()) + "**"
                    + "\n  - Action: " + A03OutputHandler.cell(t.path("action").asText())
                    + " (owner role " + t.path("suggested_owner_role").asText() + ")"
                    + "\n  - Success measure: " + A03OutputHandler.cell(t.path("success_measure").asText())
                    + "\n  - Priority evidence: " + (prio.isEmpty() ? "none" : String.join(", ", prio))
                    + "; proof assets: " + (proofs.isEmpty() ? "none linked" : String.join(", ", proofs))
                    + "; sources: " + (refs.isEmpty() ? "none" : String.join(", ", refs));
            if ("EVIDENCED".equals(status)) {
                evidencedMd.append(line);
                evidenced++;
            } else {
                hypothesisMd.append(line);
                hypotheses++;
            }
        }
        md.append("\n### Win themes backed by evidence\n").append(evidenced == 0 ? "\n- None yet." : evidencedMd);
        md.append("\n\n### Hypotheses (not for client use as fact until evidenced)\n").append(hypotheses == 0 ? "\n- None." : hypothesisMd);
        md.append("\n\n### Open risks\n");
        List<String> risks = ResearchText.texts(brief.path("open_risks"));
        if (risks.isEmpty()) md.append("\n- None recorded.");
        risks.forEach(r -> md.append("\n- ").append(r));
        List<String> unknowns = ResearchText.texts(output.path("unknowns"));
        md.append("\n\n### Unknown\n");
        if (unknowns.isEmpty()) md.append("\n- Nothing recorded as unknown.");
        unknowns.forEach(u -> md.append("\n- ").append(u));

        DerivedArtifactWriter.Written w = writer.write(ctx, "WIN_STRATEGY",
                "A10 Win Strategy & Executive Brief — " + ctx.scope().oppRef(), md.toString(), cited);
        String result = "A10 drafted Win Strategy & Executive Brief v" + w.version() + ": " + evidenced
                + " evidenced theme(s), " + hypotheses + " hypothesis theme(s), " + risks.size() + " open risk(s)"
                + (w.superseded() > 0 ? "; earlier draft superseded." : ".");
        return new Result(1, result, warnings);
    }
}
