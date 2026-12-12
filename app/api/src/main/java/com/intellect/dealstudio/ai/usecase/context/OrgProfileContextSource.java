package com.intellect.dealstudio.ai.usecase.context;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * ORG_PROFILE: the canonical organisation of the request (DS_ORG_ORGANISATION), one item.
 * AI use-case framework, 11-Dec-2026. Generic source for any use case that needs the prospect's identity
 * (spec v0.2 "Unified Knowledge Book: canonical organisation ... records"). Names, domain and aliases are
 * pseudonymised by the Masker before leaving the platform when the use case's maskingPolicy is MASK.
 */
@Component
public class OrgProfileContextSource implements ContextSource {

    private final SpineDao spine;

    public OrgProfileContextSource(SpineDao spine) {
        this.spine = spine;
    }

    @Override
    public String code() {
        return "ORG_PROFILE";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.orgId() == null) return List.of();
        return spine.organisation(scope.orgId()).map(org -> {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("legalName", org.get("legalName"));
            d.put("displayName", org.get("displayName"));
            d.put("countryCode", org.get("countryCode"));
            d.put("domain", org.get("domain"));
            d.put("buCode", org.get("buCode"));
            return List.of(new ContextItem(code() + "#1", code(), "DS_ORG_ORGANISATION", String.valueOf(org.get("id")),
                    "Organisation " + org.get("ref"), d));
        }).orElse(List.of());
    }
}
