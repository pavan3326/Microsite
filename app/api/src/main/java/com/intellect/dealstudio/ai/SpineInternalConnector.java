package com.intellect.dealstudio.ai;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.spine.SpineDao;

/**
 * Live internal connector reading canonical Deal Studio Spine records (V220).
 * Always `AVAILABLE` and strictly scoped to internal canonical records.
 */
@Component
public class SpineInternalConnector implements SourceConnector {

    private final SpineDao spineDao;

    public SpineInternalConnector(SpineDao spineDao) {
        this.spineDao = spineDao;
    }

    @Override
    public String code() {
        return "SPINE_INTERNAL";
    }

    @Override
    public String displayName() {
        return "Deal Studio Canonical Spine & Artifacts";
    }

    @Override
    public String trustTier() {
        return "INTERNAL_CANONICAL";
    }

    @Override
    public List<String> listCapabilities() {
        return List.of("search", "fetch", "health");
    }

    @Override
    public ConnectorHealth health() {
        return new ConnectorHealth(code(), "AVAILABLE",
                "Active — reads canonical organisations, products, stakeholders, and Knowledge Book facts.");
    }

    @Override
    public String getAccessScope() {
        return "Authenticated Deal Studio opportunity & organisation records";
    }

    @Override
    public List<SourceDocument> search(String oppRef, String query, Map<String, Object> filters) {
        List<SourceDocument> docs = new ArrayList<>();
        if (oppRef == null || oppRef.isBlank()) {
            return docs;
        }
        Optional<Map<String, Object>> oppOpt = spineDao.opportunitySummary(oppRef);
        if (oppOpt.isEmpty()) {
            return docs;
        }
        Map<String, Object> opp = oppOpt.get();
        String acct = String.valueOf(opp.getOrDefault("accountName", oppRef));
        List<Map<String, Object>> products = spineDao.opportunityProducts(oppRef);
        List<Map<String, Object>> stakeholders = spineDao.stakeholders(oppRef);

        StringBuilder productSummary = new StringBuilder();
        productSummary.append("Opportunity ").append(oppRef).append(" for ").append(acct).append(". ");
        if (products.isEmpty()) {
            productSummary.append("No primary Intellect product mapped yet.");
        } else {
            productSummary.append("Mapped products: ");
            for (int i = 0; i < products.size(); i++) {
                Map<String, Object> p = products.get(i);
                if (i > 0) productSummary.append(", ");
                productSummary.append(p.get("productName")).append(" (").append(p.get("assocRole")).append(")");
            }
            productSummary.append(".");
        }
        docs.add(new SourceDocument(
                code(), "SPINE_OPPORTUNITY",
                "Canonical Pursuit Profile — " + acct,
                "spine://opportunity/" + oppRef,
                trustTier(),
                "DS_OPP_OPPORTUNITY / DS_OPP_PRODUCT (" + oppRef + ")",
                productSummary.toString()));

        StringBuilder stkSummary = new StringBuilder();
        stkSummary.append("Buying committee coverage for ").append(oppRef).append(": ")
                .append(stakeholders.size()).append(" stakeholder(s) recorded. ");
        long confirmedAuth = stakeholders.stream()
                .filter(s -> "CONFIRMED".equals(s.get("authorityStatus")))
                .count();
        stkSummary.append(confirmedAuth).append(" with confirmed decision authority.");
        docs.add(new SourceDocument(
                code(), "SPINE_STAKEHOLDERS",
                "Buying Committee Snapshot — " + acct,
                "spine://stakeholders/" + oppRef,
                trustTier(),
                "DS_OPP_STAKEHOLDER (" + oppRef + ")",
                stkSummary.toString()));

        return docs;
    }

    @Override
    public SourceDocument fetch(String externalRef) {
        String oppRef = externalRef != null && externalRef.contains("/")
                ? externalRef.substring(externalRef.lastIndexOf('/') + 1)
                : externalRef;
        List<SourceDocument> found = search(oppRef, null, Map.of());
        return found.isEmpty() ? null : found.get(0);
    }
}
