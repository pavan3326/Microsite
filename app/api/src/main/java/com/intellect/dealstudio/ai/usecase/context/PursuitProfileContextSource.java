package com.intellect.dealstudio.ai.usecase.context;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;
import com.intellect.dealstudio.ai.usecase.research.ResearchContextDao;

/**
 * PURSUIT_PROFILE: what the account team has recorded about the pursuit (DS_PUR_OPPORTUNITY), one item.
 * Added 12-Dec-2026 for the research use cases A01, A02, A06 and A10.
 *
 * Spec v0.2: AI-06 / AI-16 inputs "priority_refs", "competitor_refs"; DE-03 knowledge "prospect profile, competitor
 * evidence". With no web, CRM or MSOCK connector configured, the pain points, line of business, named competitor,
 * win themes and competitive edge the sales team recorded are the only internal evidence for those use cases.
 * These are internal records, not verified Knowledge Book facts, so the use cases treat them as INFERRED evidence.
 *
 * BR-08 / section 01 isolation: revenue, bid commercial notes and the owner are not read at all (see
 * ResearchContextDao); the account contact name is not passed. Under MASK the Masker pseudonymises any client name
 * inside the free text. Returns nothing when the record carries none of the informative fields, so a use case sees
 * "Optional context PURSUIT_PROFILE had no items" rather than an empty shell.
 */
@Component
public class PursuitProfileContextSource implements ContextSource {

    private final ResearchContextDao dao;

    public PursuitProfileContextSource(ResearchContextDao dao) {
        this.dao = dao;
    }

    @Override
    public String code() {
        return "PURSUIT_PROFILE";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.oppRef() == null) return List.of();
        return dao.pursuitProfile(scope.oppRef()).map(p -> {
            boolean informative = notBlank(p.get("painPoints")) || notBlank(p.get("lineOfBusiness"))
                    || notBlank(p.get("businessUnit")) || notBlank(p.get("winThemes"))
                    || notBlank(p.get("competitiveEdge")) || notBlank(p.get("competitor"));
            if (!informative) return List.<ContextItem>of();
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("businessUnit", p.get("businessUnit"));
            d.put("lineOfBusiness", p.get("lineOfBusiness"));
            d.put("leadCategory", p.get("leadCategory"));
            d.put("dealType", p.get("dealType"));
            d.put("stage", p.get("stage"));
            d.put("painPoints", p.get("painPoints"));
            d.put("namedCompetitor", p.get("competitor"));
            d.put("winThemes", p.get("winThemes"));
            d.put("competitiveEdge", p.get("competitiveEdge"));
            d.put("estCloseDate", p.get("estCloseDate"));
            return List.of(new ContextItem(code() + "#1", code(), "DS_PUR_OPPORTUNITY", String.valueOf(p.get("oppRef")),
                    "Pursuit record " + p.get("oppRef") + " (pain points, win themes, competitor)", d));
        }).orElse(List.of());
    }

    private static boolean notBlank(Object o) {
        return o != null && !String.valueOf(o).isBlank();
    }
}
