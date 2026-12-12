package com.intellect.dealstudio.ai.usecase.context;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;
import com.intellect.dealstudio.common.BusinessDate;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * PROOF_POINTS: legal-CONFIRMED proof points (DS_LIB_PROOF) for the opportunity's products, still inside their
 * use-until date. Added for A11 (branch feat/ai-usecases-delivery, 12-Dec-2026).
 *
 * Spec v0.2 AI-35 "identify measurable indicators and proof references ... no quantified uplift without documented
 * basis" and AI-31 "restrict disclosure according to reference permissions": only CONFIRMED proofs are evidence, and
 * only the disclosed client label is given - the real client name never leaves the library.
 */
@Component
public class ProofPointsContextSource implements ContextSource {

    private final DeliveryContextDao dao;
    private final SpineDao spine;
    private final BusinessDate businessDate;

    public ProofPointsContextSource(DeliveryContextDao dao, SpineDao spine, BusinessDate businessDate) {
        this.dao = dao;
        this.spine = spine;
        this.businessDate = businessDate;
    }

    @Override
    public String code() {
        return "PROOF_POINTS";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        List<String> products = ScopeProducts.codes(spine, scope.oppRef());
        List<ContextItem> out = new ArrayList<>();
        int n = 0;
        for (Map<String, Object> p : dao.confirmedProofs(products, businessDate.today())) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("proofRef", p.get("proofRef"));
            d.put("productCode", p.get("productLine"));
            d.put("kind", p.get("kind"));
            d.put("title", p.get("title"));
            d.put("summary", p.get("summary"));
            d.put("clientLabel", p.get("clientLabel"));
            d.put("segment", p.get("segment"));
            d.put("useUntil", p.get("useUntil"));
            n++;
            out.add(new ContextItem(code() + "#" + n, code(), "DS_LIB_PROOF", String.valueOf(p.get("proofId")),
                    "Proof library " + p.get("proofRef") + " (use until " + p.get("useUntil") + ")", d));
        }
        return out;
    }
}
