package com.intellect.dealstudio.ai.usecase.context;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;

/**
 * ENGAGEMENTS: engagements linked to the opportunity (DS_ENG_RECORD via DS_ENG_OPPORTUNITY) with their recorded
 * outcomes. Added for A12 and A13 (branch feat/ai-usecases-delivery, 12-Dec-2026).
 *
 * Spec v0.2 DE-08 "consented ... meeting notes, opportunity milestones, approved contacts" and "avoid surveillance
 * or personal inference": RESTRICTED engagements are never read, notes / transcripts and owner logins are not given.
 * Filter {"visibility": "CLIENT_SHAREABLE"} narrows to client-shareable records (it can only narrow).
 * Provenance DS_ENG_RECORD:ENG_ID; outcomes carry their DS_ENG_OUTCOME id inside the item.
 */
@Component
public class EngagementsContextSource implements ContextSource {

    private final DeliveryContextDao dao;

    public EngagementsContextSource(DeliveryContextDao dao) {
        this.dao = dao;
    }

    @Override
    public String code() {
        return "ENGAGEMENTS";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.oppRef() == null) return List.of();
        Object vis = spec.filters() == null ? null : spec.filters().get("visibility");
        List<ContextItem> out = new ArrayList<>();
        int n = 0;
        for (Map<String, Object> e : dao.engagements(scope.oppRef())) {
            if (vis != null && !String.valueOf(vis).equals(e.get("confidentiality"))) continue;
            Map<String, Object> d = new LinkedHashMap<>(e);
            d.remove("engId");
            List<Map<String, Object>> outcomes = new ArrayList<>();
            for (Map<String, Object> o : dao.engagementOutcomes(((Number) e.get("engId")).longValue())) {
                if (vis != null && !String.valueOf(vis).equals(o.get("visibility"))) continue;
                outcomes.add(o);
            }
            d.put("outcomes", outcomes);
            n++;
            out.add(new ContextItem(code() + "#" + n, code(), "DS_ENG_RECORD", String.valueOf(e.get("engId")),
                    "Engagement " + e.get("engRef") + " (" + e.get("typeCode") + ", " + e.get("status") + ")", d));
        }
        return out;
    }
}
