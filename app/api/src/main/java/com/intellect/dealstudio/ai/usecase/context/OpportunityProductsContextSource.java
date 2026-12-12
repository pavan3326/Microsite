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
 * OPPORTUNITY_PRODUCTS: the opportunity's product scope (DS_OPP_PRODUCT), one item per mapped product.
 * AI use-case framework, 11-Dec-2026. Spec v0.2 AI-19 input "product_scope:id[]" and AI-13 "only valid catalogue
 * IDs": a model may only suggest product codes that appear here. Filter {"scopeStatus":"CONFIRMED"} keeps
 * confirmed scope only.
 */
@Component
public class OpportunityProductsContextSource implements ContextSource {

    private final SpineDao spine;

    public OpportunityProductsContextSource(SpineDao spine) {
        this.spine = spine;
    }

    @Override
    public String code() {
        return "OPPORTUNITY_PRODUCTS";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.oppRef() == null) return List.of();
        Object wanted = spec.filters() == null ? null : spec.filters().get("scopeStatus");
        List<ContextItem> out = new ArrayList<>();
        int n = 0;
        for (Map<String, Object> p : spine.opportunityProducts(scope.oppRef())) {
            if (wanted != null && !String.valueOf(wanted).equals(p.get("scopeStatus"))) continue;
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("productCode", p.get("productCode"));
            d.put("productName", p.get("productName"));
            d.put("candidateVersion", p.get("candidateVersion"));
            d.put("assocRole", p.get("assocRole"));
            d.put("scopeStatus", p.get("scopeStatus"));
            n++;
            out.add(new ContextItem(code() + "#" + n, code(), "DS_OPP_PRODUCT", String.valueOf(p.get("id")),
                    "Product scope " + p.get("productCode"), d));
        }
        return out;
    }
}
