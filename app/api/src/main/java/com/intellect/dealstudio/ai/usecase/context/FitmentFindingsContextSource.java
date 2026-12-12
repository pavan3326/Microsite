package com.intellect.dealstudio.ai.usecase.context;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;

/**
 * FITMENT_FINDINGS: the opportunity's open A08 fitment findings (DS_AI_RFP_FITMENT, PROPOSED or ACCEPTED, not
 * stale, written by a use-case run). Added for A09 (branch feat/ai-usecases-delivery, 12-Dec-2026).
 *
 * Spec v0.2 AI-24 input "fit_version:id!" and "An unknown fit yields a qualified response": the response
 * generator starts from the assessed fit, never from its own reading of the requirement. Stale findings (KN-02)
 * and superseded ones are excluded, so a changed RFP or product scope forces a fresh A08 run first.
 */
@Component
public class FitmentFindingsContextSource implements ContextSource {

    private final DeliveryContextDao dao;
    private final ObjectMapper json;

    public FitmentFindingsContextSource(DeliveryContextDao dao, ObjectMapper json) {
        this.dao = dao;
        this.json = json;
    }

    @Override
    public String code() {
        return "FITMENT_FINDINGS";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.oppRef() == null) return List.of();
        List<ContextItem> out = new ArrayList<>();
        int n = 0;
        for (Map<String, Object> f : dao.openFitment(scope.oppRef())) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("fitmentRef", f.get("fitmentRef"));
            d.put("lineRef", f.get("lineRef"));
            d.put("requirementLineId", f.get("sourceId"));
            d.put("productCode", f.get("productCode"));
            d.put("fitStatus", f.get("fitStatus"));
            d.put("fitClass", f.get("fitClass"));
            d.put("rationale", f.get("rationale"));
            d.put("reviewStatus", f.get("reviewStatus"));
            JsonNode detail = parse((String) f.get("detailJson"));
            d.put("unmetObligations", detail.path("unmet_obligations"));
            d.put("dependencies", detail.path("dependencies"));
            // The approved answers A08 relied on, by library ref, so A09 can quote that approved wording.
            d.put("evidenceAnswerRefs", detail.path("evidence_answer_refs"));
            n++;
            out.add(new ContextItem(code() + "#" + n, code(), "DS_AI_RFP_FITMENT", String.valueOf(f.get("fitmentId")),
                    "Fitment " + f.get("fitmentRef") + " / line " + f.get("lineRef") + " / " + f.get("productCode"), d));
        }
        return out;
    }

    private JsonNode parse(String s) {
        try {
            return s == null ? json.createObjectNode() : json.readTree(s);
        } catch (Exception e) {
            return json.createObjectNode();
        }
    }
}
