package com.intellect.dealstudio.ai.usecase.context;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * OPPORTUNITY: the canonical opportunity summary (DS_PUR_OPPORTUNITY), one item.
 * AI use-case framework, 11-Dec-2026. Generic source. Owner name is left out (internal person, not needed by any
 * model prompt); the account contact name is pseudonymised by the Masker under MASK.
 */
@Component
public class OpportunityContextSource implements ContextSource {

    private final SpineDao spine;

    public OpportunityContextSource(SpineDao spine) {
        this.spine = spine;
    }

    @Override
    public String code() {
        return "OPPORTUNITY";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.oppRef() == null) return List.of();
        return spine.opportunitySummary(scope.oppRef()).map(o -> {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("oppRef", o.get("ref"));
            d.put("accountName", o.get("accountName"));
            d.put("topic", o.get("topic"));
            d.put("productPillar", o.get("productPillar"));
            d.put("stage", o.get("stage"));
            return List.of(new ContextItem(code() + "#1", code(), "DS_PUR_OPPORTUNITY", String.valueOf(o.get("ref")),
                    "Opportunity " + o.get("ref"), d));
        }).orElse(List.of());
    }
}
