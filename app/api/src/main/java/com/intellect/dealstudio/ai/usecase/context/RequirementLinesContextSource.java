package com.intellect.dealstudio.ai.usecase.context;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;

/**
 * REQUIREMENT_LINES: the bid's committed requirement lines (DS_BID_REQUIREMENT_LINE), one item per line, in the
 * bank's order. Added for A08 / A09 (branch feat/ai-usecases-delivery, 12-Dec-2026).
 *
 * Spec v0.2 AI-23 input "requirement_ids:id[]!" and AI-24 input "requirement_id:id!": the requirement set is the
 * bid resolved server-side from the job. Job input {@code lineRefs} (a list of line refs) may narrow the set, never
 * widen it beyond the bid. Only what a fit assessment needs is given (ref, section, priority, original text, line
 * status); our earlier fit, owners, cost and sources stay out so the model cannot simply copy a prior judgement.
 * Provenance is DS_BID_REQUIREMENT_LINE:LINE_ID; locator "BID / section / line".
 */
@Component
public class RequirementLinesContextSource implements ContextSource {

    private final DeliveryContextDao dao;

    public RequirementLinesContextSource(DeliveryContextDao dao) {
        this.dao = dao;
    }

    @Override
    public String code() {
        return "REQUIREMENT_LINES";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.bidId() == null) return List.of();
        String bidRef = dao.bidRef(scope.bidId()).orElse("BID " + scope.bidId());
        Set<String> wanted = wantedRefs(scope);
        List<ContextItem> out = new ArrayList<>();
        int n = 0;
        for (Map<String, Object> l : dao.requirementLines(scope.bidId())) {
            if (wanted != null && !wanted.contains(String.valueOf(l.get("lineRef")))) continue;
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("lineRef", l.get("lineRef"));
            d.put("sectionCode", l.get("sectionCode"));
            d.put("sectionName", l.get("sectionName"));
            d.put("priority", l.get("priority"));
            d.put("requirementText", l.get("requirementText"));
            d.put("lineStatus", l.get("status"));
            n++;
            out.add(new ContextItem(code() + "#" + n, code(), "DS_BID_REQUIREMENT_LINE", String.valueOf(l.get("lineId")),
                    bidRef + " / section " + l.get("sectionCode") + " / line " + l.get("lineRef"), d));
        }
        return out;
    }

    private static Set<String> wantedRefs(UseCaseScope scope) {
        Object v = scope.parameters() == null ? null : scope.parameters().get("lineRefs");
        if (v instanceof Collection<?> c && !c.isEmpty()) {
            return c.stream().map(String::valueOf).collect(Collectors.toSet());
        }
        return null;
    }
}
