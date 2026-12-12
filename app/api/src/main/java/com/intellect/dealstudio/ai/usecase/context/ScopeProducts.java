package com.intellect.dealstudio.ai.usecase.context;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import com.intellect.dealstudio.spine.SpineDao;

/**
 * The product codes an opportunity's evidence may come from (branch feat/ai-usecases-delivery, 12-Dec-2026).
 *
 * Spec v0.2 AI-13 "only valid catalogue IDs" and DE-04 "multi-product scope supported": product knowledge is read
 * for every DS_OPP_PRODUCT row of the opportunity except EXCLUDED scope and REMOVED products. The same code keys
 * the answer library and proof library (DS_LIB_ANSWER / DS_LIB_PROOF.PRODUCT_LINE, e.g. EMACH_WEALTH).
 */
final class ScopeProducts {

    private ScopeProducts() {}

    static List<String> codes(SpineDao spine, String oppRef) {
        List<String> out = new ArrayList<>();
        if (oppRef == null) return out;
        for (Map<String, Object> p : spine.opportunityProducts(oppRef)) {
            if ("EXCLUDED".equals(p.get("scopeStatus")) || "REMOVED".equals(p.get("assocRole"))) continue;
            String code = String.valueOf(p.get("productCode"));
            if (!out.contains(code)) out.add(code);
        }
        return out;
    }

    /** Candidate release per product code (DS_OPP_PRODUCT.CANDIDATE_VERSION), for release applicability checks. */
    static String candidateVersion(SpineDao spine, String oppRef, String productCode) {
        if (oppRef == null) return null;
        for (Map<String, Object> p : spine.opportunityProducts(oppRef)) {
            if (productCode.equals(p.get("productCode"))) {
                Object v = p.get("candidateVersion");
                return v == null ? null : String.valueOf(v);
            }
        }
        return null;
    }
}
