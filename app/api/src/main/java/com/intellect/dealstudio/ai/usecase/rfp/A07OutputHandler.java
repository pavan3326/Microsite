package com.intellect.dealstudio.ai.usecase.rfp;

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
import com.intellect.dealstudio.ai.usecase.OutputHandler;
import com.intellect.dealstudio.ai.usecase.context.ContextItem;

/**
 * A07 output handler: writes one DS_AI_RFP_CANDIDATE per imported RFP row (AI use-case framework, 11-Dec-2026).
 *
 * Spec v0.2 AI-18 "every extracted item has source locator ... no silent omission" and "preserve original
 * requirement text" (DE-04), AI-19 "only valid catalogue IDs" (AI-13), section 01 "runtime cannot write directly
 * to canonical data". So:
 *   - outputs land as PROPOSED / TRIAGE candidates against the import preview, never as DS_BID_REQUIREMENT_LINE
 *     rows (committing the import stays the presales user's action in the bid set-up flow);
 *   - each candidate links to its DS_BID_IMPORT_ROW by id, row key and "file / sheet / row" locator, resolved
 *     from the context pack through the cited source_ref;
 *   - RAW_TEXT is the row's ORIGINAL text from the pack, not the model's copy (a mismatch is warned);
 *   - product codes not in the opportunity's product scope are dropped with a warning;
 *   - a row the model skipped gets a TRIAGE candidate ("not returned by the extractor") so none is lost;
 *   - earlier open candidates of the same import are SUPERSEDED (re-running never duplicates).
 */
@Component
public class A07OutputHandler implements OutputHandler {

    private final RfpCandidateDao dao;

    public A07OutputHandler(RfpCandidateDao dao) {
        this.dao = dao;
    }

    @Override
    public String useCaseCode() {
        return "A07";
    }

    @Override
    @Transactional
    public Result apply(RunContext ctx, JsonNode output) {
        List<ContextItem> rows = ctx.pack().itemsFrom("RFP_ROWS");
        if (rows.isEmpty() || ctx.scope().bidId() == null) {
            return new Result(0, "A07: no RFP rows in scope.", List.of());
        }
        long bidId = ctx.scope().bidId();
        long importId = ((Number) rows.get(0).data().get("importId")).longValue();
        Set<String> productScope = new LinkedHashSet<>();
        ctx.pack().itemsFrom("OPPORTUNITY_PRODUCTS").forEach(p -> productScope.add(String.valueOf(p.data().get("productCode"))));
        Map<String, ContextItem> byKey = ctx.pack().byKey();

        dao.supersedeOpen(bidId, importId);
        List<String> warnings = new ArrayList<>();
        output.path("warnings").forEach(w -> warnings.add(w.asText()));
        Set<String> covered = new LinkedHashSet<>();
        int created = 0;
        int triage = 0;
        Map<String, Integer> categoryCounts = new LinkedHashMap<>();

        for (JsonNode c : output.path("candidates")) {
            String key = c.path("source_ref").asText();
            ContextItem row = byKey.get(key);
            if (row == null || !"RFP_ROWS".equals(row.source())) {
                warnings.add("Candidate citing " + key + " ignored: not an RFP row of this import.");
                continue;
            }
            if (!covered.add(key)) {
                warnings.add("Second candidate for " + key + " ignored (one candidate per row).");
                continue;
            }
            String original = str(row.data().get("requirementText"));
            String modelText = c.path("raw_text").asText("");
            if (original != null && !normalise(original).equals(normalise(modelText))) {
                warnings.add(key + ": extractor altered the requirement text; original text kept.");
            }
            List<String> cats = new ArrayList<>();
            c.path("category_ids").forEach(x -> cats.add(x.asText()));
            List<String> prods = new ArrayList<>();
            for (JsonNode p : c.path("product_ids")) {
                if (productScope.contains(p.asText())) prods.add(p.asText());
                else warnings.add(key + ": product " + p.asText() + " is not in the opportunity's product scope; dropped.");
            }
            String review = c.path("review_status").asText("TRIAGE");
            if ("TRIAGE".equals(review)) triage++;
            cats.forEach(cat -> categoryCounts.merge(cat, 1, Integer::sum));
            insert(ctx, bidId, importId, row, cats, prods,
                    c.path("suggested_owner_role").isNull() ? null : c.path("suggested_owner_role").asText(null),
                    c.path("extraction_status").asText("EXTRACTED"), c.path("is_compound").asBoolean(false),
                    c.path("rationale").asText(""), review);
            created++;
        }

        for (ContextItem row : rows) {
            if (covered.contains(row.key())) continue;
            insert(ctx, bidId, importId, row, List.of("UNCLASSIFIED"), List.of(), null,
                    str(row.data().get("requirementText")) == null || str(row.data().get("requirementText")).isBlank() ? "EMPTY" : "EXTRACTED",
                    false, "Not returned by the extractor; needs manual review (no silent omission).", "TRIAGE");
            warnings.add(row.key() + " (" + row.locator() + ") was not returned by the extractor; added to triage.");
            created++;
            triage++;
        }

        String summary = "A07 extracted " + created + " requirement candidate(s) from import #" + importId
                + " (" + triage + " in triage; categories " + categoryCounts + ").";
        return new Result(created, summary, warnings);
    }

    private void insert(RunContext ctx, long bidId, long importId, ContextItem row, List<String> cats, List<String> prods,
                        String owner, String extraction, boolean compound, String rationale, String review) {
        Map<String, Object> d = row.data();
        dao.insert(new RfpCandidateDao.NewCandidate(
                "RFC-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT),
                ctx.runId(), ctx.scope().jobId(), bidId, importId, Long.parseLong(row.id()),
                d.get("rowKey") instanceof Number n ? n.longValue() : null,
                row.locator(), str(d.get("lineRef")), str(d.get("sectionCode")), str(d.get("priority")),
                str(d.get("requirementText")), String.join(",", cats), prods.isEmpty() ? null : String.join(",", prods),
                owner, extraction, compound, rationale.isBlank() ? "No rationale returned." : rationale, review,
                ctx.mode().name()));
    }

    private static String str(Object o) {
        return o == null ? null : String.valueOf(o);
    }

    /**
     * 12-Dec-2026 (A07): compared case-insensitively. Masking matches dictionary terms case-insensitively and
     * unmasking restores the spine's spelling (e.g. "ASHCOMBE" in the row comes back as "Ashcombe"), so a case-only
     * difference is not the extractor altering the requirement and must not raise a warning.
     */
    private static String normalise(String s) {
        return s == null ? "" : s.replaceAll("\\s+", " ").trim().toLowerCase(Locale.ROOT);
    }
}
