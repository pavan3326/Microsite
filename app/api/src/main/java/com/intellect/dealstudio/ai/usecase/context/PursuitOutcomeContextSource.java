package com.intellect.dealstudio.ai.usecase.context;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;

/**
 * PURSUIT_OUTCOME: the opportunity's pursuit decisions and outcome (DS_PUR_OPPORTUNITY): stage, bid verdict, win
 * themes, competitive edge, close outcome, lost reason and competitor. Added for A13
 * (branch feat/ai-usecases-delivery, 12-Dec-2026).
 *
 * Spec v0.2 DE-11 "approved ... decisions, commitments" and DE-10 knowledge reuse: lessons are learned from what the
 * pursuit recorded, not invented. One item; provenance DS_PUR_OPPORTUNITY:OPP_NO. Internal use only (never published).
 */
@Component
public class PursuitOutcomeContextSource implements ContextSource {

    private final DeliveryContextDao dao;

    public PursuitOutcomeContextSource(DeliveryContextDao dao) {
        this.dao = dao;
    }

    @Override
    public String code() {
        return "PURSUIT_OUTCOME";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.oppRef() == null) return List.of();
        return dao.pursuitOutcome(scope.oppRef()).map(o -> {
            Map<String, Object> d = new LinkedHashMap<>(o);
            d.remove("oppNo");
            return List.of(new ContextItem(code() + "#1", code(), "DS_PUR_OPPORTUNITY", String.valueOf(o.get("oppNo")),
                    "Opportunity " + o.get("oppRef") + " / stage " + o.get("stage"), d));
        }).orElse(List.of());
    }
}
