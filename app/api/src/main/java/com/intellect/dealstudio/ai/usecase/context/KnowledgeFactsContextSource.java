package com.intellect.dealstudio.ai.usecase.context;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * KNOWLEDGE_FACTS: Knowledge Book facts for the organisation / opportunity (DS_KNW_FACT), VERIFIED ONLY.
 * AI use-case framework, 11-Dec-2026. Spec v0.2 DE-10 "every accepted knowledge assertion has provenance" and
 * section 02 "confidence is not a substitute for evidence": unverified (SUGGESTED / DISPUTED / STALE) facts are
 * never fed back to a model as context. The filter cannot widen this; {"visibility":"ELIGIBLE_EXTERNAL"}
 * narrows further for outward-facing use cases.
 */
@Component
public class KnowledgeFactsContextSource implements ContextSource {

    private final SpineDao spine;

    public KnowledgeFactsContextSource(SpineDao spine) {
        this.spine = spine;
    }

    @Override
    public String code() {
        return "KNOWLEDGE_FACTS";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.orgId() == null) return List.of();
        Object vis = spec.filters() == null ? null : spec.filters().get("visibility");
        List<ContextItem> out = new ArrayList<>();
        int n = 0;
        for (Map<String, Object> f : spine.factsForOpportunity(scope.orgId(), scope.oppRef())) {
            if (!"VERIFIED".equals(f.get("status"))) continue;
            if (vis != null && !String.valueOf(vis).equals(f.get("visibility"))) continue;
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("category", f.get("category"));
            d.put("statement", f.get("statement"));
            d.put("factKind", f.get("factKind"));
            d.put("sourceRef", f.get("sourceRef"));
            n++;
            out.add(new ContextItem(code() + "#" + n, code(), "DS_KNW_FACT", String.valueOf(f.get("id")),
                    "Fact " + f.get("ref") + (f.get("sourceLocator") == null ? "" : " / " + f.get("sourceLocator")), d));
        }
        return out;
    }
}
