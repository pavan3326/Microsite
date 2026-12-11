package com.intellect.dealstudio.spine;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.bid.BidService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;

/**
 * Verifies unified pursuit spine context across Sales (SEL), Presales (FNL / BID),
 * and Commercial (COM) callers: bid-to-opportunity linkage, cross-module visibility
 * of product additions and disputed Knowledge Book facts, and impact resolution.
 */
@SpringBootTest
@ActiveProfiles("local")
@Transactional
class SpineCrossModuleImpactTest {

    @Autowired SpineService spine;
    @Autowired BidService bids;
    @Autowired CallerService callers;

    private Caller as(String login) {
        return callers.load(login);
    }

    @Test
    @SuppressWarnings("unchecked")
    void demoBidLinksToCanonicalOpportunityAndIsVisibleAcrossRoles() {
        Caller presales = as("asha.rao");     // FNL
        Caller commercial = as("sofia.costa"); // COM
        Caller sales = as("sam.okafor");       // SEL

        Map<String, Object> bid = bids.getBid(presales, "BID-2027-001");
        assertEquals("OPP-2027-014", bid.get("oppRef"));

        for (Caller caller : List.of(sales, presales, commercial)) {
            Map<String, Object> ctx = spine.opportunityContext(caller, "OPP-2027-014");
            Map<String, Object> org = (Map<String, Object>) ctx.get("organisation");
            assertNotNull(org, "Expected canonical organisation for " + caller.login());
            assertEquals("Ashcombe & Hale Private Bank", org.get("displayName"));
            List<Map<String, Object>> products = (List<Map<String, Object>>) ctx.get("products");
            assertTrue(products.stream().anyMatch(p -> "eMACH.ai Wealth".equals(p.get("productName"))));
            List<Map<String, Object>> linkedBids = (List<Map<String, Object>>) ctx.get("linkedBids");
            assertTrue(linkedBids.stream().anyMatch(b -> "BID-2027-001".equals(b.get("bidRef"))));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void addingProductAndDisputingFactSurfaceImpactsAcrossSalesPresalesAndCommercial() {
        Caller sales = as("sam.okafor");       // SEL (Opportunity)
        Caller presales = as("asha.rao");      // FNL (Workbench)
        Caller commercial = as("sofia.costa"); // COM (Proposal)

        // Initial open impacts = 0
        assertEquals(0L, ((Number) spine.opportunityContext(sales, "OPP-2027-014").get("openImpactCount")).longValue());

        // 1. Sales adds a second product -> creates an OPEN OpportunityProductChanged impact
        spine.addOpportunityProduct(sales, "OPP-2027-014", Map.of(
                "productCode", "EMACH_DIGITAL",
                "productName", "eMACH.ai Digital Engagement",
                "assocRole", "SECONDARY",
                "scopeStatus", "CANDIDATE"));

        Map<String, Object> presalesCtx = spine.opportunityContext(presales, "OPP-2027-014");
        assertEquals(1L, ((Number) presalesCtx.get("openImpactCount")).longValue());
        List<Map<String, Object>> presalesImpacts = (List<Map<String, Object>>) presalesCtx.get("impacts");
        assertEquals("OpportunityProductChanged", presalesImpacts.get(0).get("eventType"));

        // 2. Presales disputes a Knowledge Book fact -> creates an OPEN FactStatusChanged impact
        List<Map<String, Object>> facts = (List<Map<String, Object>>) presalesCtx.get("facts");
        assertTrue(!facts.isEmpty(), "Expected seeded Knowledge Book facts");
        Map<String, Object> fact = facts.get(0);
        long factId = ((Number) fact.get("id")).longValue();
        long factVersion = ((Number) fact.get("version")).longValue();

        spine.reviewFact(presales, "OPP-2027-014", factId, factVersion, Map.of("status", "DISPUTED"));

        // Commercial sees both open impacts on the Proposal screen
        Map<String, Object> commercialCtx = spine.opportunityContext(commercial, "OPP-2027-014");
        assertEquals(2L, ((Number) commercialCtx.get("openImpactCount")).longValue());
        List<Map<String, Object>> commercialImpacts = (List<Map<String, Object>>) commercialCtx.get("impacts");
        assertTrue(commercialImpacts.stream().anyMatch(i -> "FactStatusChanged".equals(i.get("eventType"))));
        assertTrue(commercialImpacts.stream().anyMatch(i -> "OpportunityProductChanged".equals(i.get("eventType"))));

        // 3. Commercial resolves one impact, Presales resolves the other -> Sales sees 0 open impacts
        long firstImpactId = ((Number) commercialImpacts.get(0).get("id")).longValue();
        long secondImpactId = ((Number) commercialImpacts.get(1).get("id")).longValue();

        spine.resolveImpact(commercial, "OPP-2027-014", firstImpactId, "RESOLVED");
        assertEquals(1L, ((Number) spine.opportunityContext(presales, "OPP-2027-014").get("openImpactCount")).longValue());

        spine.resolveImpact(presales, "OPP-2027-014", secondImpactId, "RESOLVED");
        assertEquals(0L, ((Number) spine.opportunityContext(sales, "OPP-2027-014").get("openImpactCount")).longValue());
    }
}
