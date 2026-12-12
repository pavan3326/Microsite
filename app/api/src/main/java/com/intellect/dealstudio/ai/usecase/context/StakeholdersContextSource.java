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
 * STAKEHOLDERS: the opportunity's buying committee (DS_OPP_STAKEHOLDER + DS_ORG_CONTACT), one item per person.
 * AI use-case framework, 11-Dec-2026. Spec v0.2 DE-02 "no private contact scraping or sensitive traits": only
 * business fields are passed (name, title, department, pursuit role, authority status). Email, phone and
 * internal notes are NOT included; names are pseudonymised by the Masker under MASK.
 */
@Component
public class StakeholdersContextSource implements ContextSource {

    private final SpineDao spine;

    public StakeholdersContextSource(SpineDao spine) {
        this.spine = spine;
    }

    @Override
    public String code() {
        return "STAKEHOLDERS";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.oppRef() == null) return List.of();
        List<ContextItem> out = new ArrayList<>();
        int n = 0;
        for (Map<String, Object> s : spine.stakeholders(scope.oppRef())) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("fullName", s.get("fullName"));
            d.put("jobTitle", s.get("jobTitle"));
            d.put("department", s.get("department"));
            d.put("pursuitRole", s.get("pursuitRole"));
            d.put("authorityStatus", s.get("authorityStatus"));
            n++;
            out.add(new ContextItem(code() + "#" + n, code(), "DS_OPP_STAKEHOLDER", String.valueOf(s.get("id")),
                    "Stakeholder " + s.get("contactRef"), d));
        }
        return out;
    }
}
