package com.intellect.dealstudio.ai.usecase.fit;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.intellect.dealstudio.ai.AiWorkflowArtifactsDao;
import com.intellect.dealstudio.ai.usecase.OutputHandler;
import com.intellect.dealstudio.ai.usecase.context.ContextItem;
import com.intellect.dealstudio.ai.usecase.delivery.DeliveryOutputDao;

/**
 * A08 output handler: one PROPOSED DS_AI_RFP_FITMENT row per requirement line and product in scope
 * (branch feat/ai-usecases-delivery, 12-Dec-2026). Replaces the templated PRODUCT_FITMENT branch of
 * AiWorkflowArtifactsService (fixed UNKNOWN rows against an invented "REQ-CAP-0n").
 *
 * Spec v0.2 AI-23 and DE-04:
 *   - each row links to its DS_BID_REQUIREMENT_LINE (id, ref, locator) via the cited source_ref, and stores the
 *     ORIGINAL requirement text from the pack ("preserve original requirement text");
 *   - product codes outside the opportunity's product scope are dropped (AI-13 "only valid catalogue IDs");
 *   - FIT / PARTIAL / GAP with no evidence is downgraded to UNKNOWN ("unknown when evidence insufficient";
 *     "never claim unsupported compliance"); evidence must be LIBRARY_ANSWERS items of the SAME product;
 *   - a line x product pair the assessor skipped gets an UNKNOWN row ("no silent omission");
 *   - earlier open proposals of the opportunity are SUPERSEDED, so re-running never duplicates;
 *   - KN-02: a PRODUCT_SCOPE dependency per row, so a product-scope change marks it stale.
 * Rows are proposals for the functional lead (BR-04); the run adds the RESULT_REVIEW task.
 */
@Component
public class A08OutputHandler implements OutputHandler {

    private static final Set<String> NEEDS_EVIDENCE = Set.of("FIT", "PARTIAL", "GAP");

    private final DeliveryOutputDao dao;
    private final AiWorkflowArtifactsDao links;
    private final ObjectMapper json;

    public A08OutputHandler(DeliveryOutputDao dao, AiWorkflowArtifactsDao links, ObjectMapper json) {
        this.dao = dao;
        this.links = links;
        this.json = json;
    }

    @Override
    public String useCaseCode() {
        return "A08";
    }

    @Override
    @Transactional
    public Result apply(RunContext ctx, JsonNode output) {
        String oppRef = ctx.scope().oppRef();
        List<ContextItem> lines = ctx.pack().itemsFrom("REQUIREMENT_LINES");
        if (oppRef == null || lines.isEmpty()) return new Result(0, "A08: no requirement lines in scope.", List.of());
        Map<String, ContextItem> byKey = ctx.pack().byKey();
        Set<String> products = new LinkedHashSet<>();
        ctx.pack().itemsFrom("OPPORTUNITY_PRODUCTS").forEach(p -> products.add(String.valueOf(p.data().get("productCode"))));

        dao.supersedeOpenFitment(oppRef);
        List<String> warnings = new ArrayList<>();
        output.path("warnings").forEach(w -> warnings.add(w.asText()));
        Set<String> covered = new LinkedHashSet<>();
        Map<String, Integer> counts = new LinkedHashMap<>();
        int created = 0;

        for (JsonNode f : output.path("fitments")) {
            String key = f.path("source_ref").asText();
            ContextItem line = byKey.get(key);
            String product = f.path("product_code").asText();
            if (line == null || !"REQUIREMENT_LINES".equals(line.source())) {
                warnings.add("Finding citing " + key + " ignored: not a requirement line of this bid.");
                continue;
            }
            if (!products.contains(product)) {
                warnings.add(key + ": product " + product + " is not in the opportunity's product scope; finding dropped.");
                continue;
            }
            if (!covered.add(key + "|" + product)) {
                warnings.add("Second finding for " + key + " / " + product + " ignored (one per line and product).");
                continue;
            }
            String status = f.path("fit_status").asText("UNKNOWN");
            String cls = f.path("fit_class").asText("UNKNOWN");
            List<ContextItem> evidence = new ArrayList<>();
            for (JsonNode e : f.path("evidence_refs")) {
                ContextItem ev = byKey.get(e.asText());
                if (ev != null && "LIBRARY_ANSWERS".equals(ev.source()) && product.equals(String.valueOf(ev.data().get("productCode")))) {
                    evidence.add(ev);
                } else {
                    warnings.add(key + " / " + product + ": evidence " + e.asText() + " is not an approved answer for this product; ignored.");
                }
            }
            String rationale = f.path("rationale").asText("");
            if (NEEDS_EVIDENCE.contains(status) && evidence.isEmpty()) {
                warnings.add(key + " / " + product + ": " + status + " without approved evidence downgraded to UNKNOWN.");
                rationale = "Downgraded to UNKNOWN: no approved evidence was cited. " + rationale;
                status = "UNKNOWN";
                cls = "UNKNOWN";
            }
            if ("UNKNOWN".equals(status)) cls = "UNKNOWN";
            insert(ctx, oppRef, line, product, status, cls, rationale, evidence, f.path("unmet_obligations"),
                    f.path("dependencies"), f.path("unresolved"));
            counts.merge(status, 1, Integer::sum);
            created++;
        }

        for (ContextItem line : lines) {
            for (String product : products) {
                if (covered.contains(line.key() + "|" + product)) continue;
                insert(ctx, oppRef, line, product, "UNKNOWN", "UNKNOWN",
                        "Not returned by the fit assessor; unknown until reviewed (no silent omission).", List.of(),
                        json.createArrayNode(), json.createArrayNode(),
                        json.createArrayNode().add("Assess line " + line.data().get("lineRef") + " for " + product + " manually."));
                warnings.add(line.key() + " (" + line.locator() + ") / " + product + " was not returned; recorded as UNKNOWN.");
                counts.merge("UNKNOWN", 1, Integer::sum);
                created++;
            }
        }
        String summary = "A08 assessed " + lines.size() + " requirement line(s) x " + products.size() + " product(s): "
                + created + " proposed finding(s) " + counts + ".";
        return new Result(created, summary, warnings);
    }

    private void insert(RunContext ctx, String oppRef, ContextItem line, String product, String status, String cls,
                        String rationale, List<ContextItem> evidence, JsonNode unmet, JsonNode deps, JsonNode unresolved) {
        ObjectNode detail = json.createObjectNode();
        detail.set("unmet_obligations", unmet.isArray() ? unmet : json.createArrayNode());
        detail.set("dependencies", deps.isArray() ? deps : json.createArrayNode());
        detail.set("unresolved", unresolved.isArray() ? unresolved : json.createArrayNode());
        ArrayNode answerRefs = detail.putArray("evidence_answer_refs");
        ArrayNode locators = detail.putArray("evidence_locators");
        List<String> refs = new ArrayList<>();
        for (ContextItem e : evidence) {
            refs.add(e.ref());
            answerRefs.add(String.valueOf(e.data().get("answerRef")));
            locators.add(e.locator());
        }
        long id = dao.insertFitment(new DeliveryOutputDao.NewFitment(
                "FIT-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT),
                ctx.scope().jobId(), ctx.runId(), oppRef, product, String.valueOf(line.data().get("lineRef")),
                line.data().get("requirementText") == null ? null : String.valueOf(line.data().get("requirementText")),
                status, cls, rationale.isBlank() ? "No rationale returned." : rationale, ctx.scope().inputRevision(),
                line.table(), Long.parseLong(line.id()), line.locator(), refs.isEmpty() ? null : String.join(",", refs),
                detail.toString(), ctx.mode().name()));
        links.insertDependency(oppRef, "PRODUCT_SCOPE", oppRef, "FITMENT", id);
    }
}
