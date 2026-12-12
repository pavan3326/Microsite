package com.intellect.dealstudio.ai.usecase.context;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;

/**
 * HANDOVER: the opportunity's handover record (DS_PUR_HANDOVER), its latest FROZEN solution baseline
 * (DS_HND_BASELINE, without the snapshot body) and that baseline's commitments (DS_HND_COMMITMENT), one item each.
 * Added for A13 (branch feat/ai-usecases-delivery, 12-Dec-2026).
 *
 * Spec v0.2 AI-55 "trace each commitment to source" and DE-11 "accepted baseline immutable": the model sees the
 * recorded commitments with their ids so every commitment it carries into lessons cites a DS_HND_COMMITMENT row.
 * Read only: no use case may write a baseline (AI-55 "draft cannot become immutable baseline until authorized
 * acceptance"; AI-57 "no automatic acceptance").
 */
@Component
public class HandoverContextSource implements ContextSource {

    private final DeliveryContextDao dao;

    public HandoverContextSource(DeliveryContextDao dao) {
        this.dao = dao;
    }

    @Override
    public String code() {
        return "HANDOVER";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.oppRef() == null) return List.of();
        List<ContextItem> out = new ArrayList<>();
        int[] n = {0};
        dao.handover(scope.oppRef()).ifPresent(h -> {
            Map<String, Object> d = new LinkedHashMap<>(h);
            d.put("record", "HANDOVER");
            out.add(new ContextItem(code() + "#" + (++n[0]), code(), "DS_PUR_HANDOVER", String.valueOf(h.get("oppRef")),
                    "Handover " + h.get("oppRef") + " (" + h.get("status") + ")", d));
        });
        dao.latestBaseline(scope.oppRef()).ifPresent(b -> {
            Map<String, Object> d = new LinkedHashMap<>(b);
            d.remove("baselineId");
            d.put("record", "BASELINE");
            out.add(new ContextItem(code() + "#" + (++n[0]), code(), "DS_HND_BASELINE", String.valueOf(b.get("baselineId")),
                    "Baseline " + b.get("baselineRef") + " v" + b.get("version"), d));
            for (Map<String, Object> c : dao.commitments(((Number) b.get("baselineId")).longValue())) {
                Map<String, Object> cd = new LinkedHashMap<>(c);
                cd.remove("commitmentId");
                cd.put("record", "COMMITMENT");
                cd.put("baselineRef", b.get("baselineRef"));
                out.add(new ContextItem(code() + "#" + (++n[0]), code(), "DS_HND_COMMITMENT",
                        String.valueOf(c.get("commitmentId")),
                        "Baseline " + b.get("baselineRef") + " / commitment " + c.get("commitmentId") + " (" + c.get("category") + ")", cd));
            }
        });
        return out;
    }
}
