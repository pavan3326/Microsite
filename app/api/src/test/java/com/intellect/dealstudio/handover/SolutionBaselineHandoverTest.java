package com.intellect.dealstudio.handover;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;
import com.intellect.dealstudio.pursuit.PursuitService;
import com.intellect.dealstudio.spine.SpineService;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Wave 4A Acceptance Suite (F32, F33, S12):
 * Validates Immutable Solution Baselines & P5 Delivery Handover Package.
 */
@SpringBootTest
@ActiveProfiles("local")
@Transactional
class SolutionBaselineHandoverTest {

    @Autowired HandoverService handover;
    @Autowired SpineService spine;
    @Autowired PursuitService pursuit;
    @Autowired CallerService callers;

    private Caller as(String login) {
        return callers.load(login);
    }

    @Test
    void solutionBaselineImmutabilityAndFourEyesDeliveryAcceptance_S12() {
        Caller sel = as("sam.okafor");
        Caller fnl = as("asha.rao");

        // Setup: Organisation, Opportunity, Primary + Secondary products (which creates an OPEN change impact)
        Map<String, Object> org = spine.createOrganisation(sel, Map.of(
                "legalName", "PT Bank Mandiri Wealth Tbk",
                "displayName", "Bank Mandiri Wealth",
                "countryCode", "ID",
                "domain", "bankmandiri-wealth.co.id"));
        long orgId = ((Number) org.get("id")).longValue();

        Map<String, Object> opp = pursuit.createOpportunity(sel, "key-hnd-opp-01", Map.of(
                "accountName", "Bank Mandiri Wealth",
                "contactName", "Dewi Santoso",
                "topic", "Wealth Core + Advisory Modernisation",
                "leadSource", "Executive referral"));
        String oppRef = String.valueOf(opp.get("ref"));
        spine.linkOpportunityToOrganisation(sel, oppRef, orgId);

        spine.addOpportunityProduct(sel, oppRef, Map.of(
                "productCode", "WEALTHFORCE_AI",
                "productName", "WealthForce.ai",
                "assocRole", "PRIMARY",
                "scopeStatus", "CONFIRMED"));
        spine.addOpportunityProduct(sel, oppRef, Map.of(
                "productCode", "EMACH_ENGAGE",
                "productName", "eMACH.ai Digital Engagement",
                "assocRole", "SECONDARY",
                "scopeStatus", "CONFIRMED"));
        spine.addFact(sel, oppRef, Map.of(
                "scope", "OPPORTUNITY",
                "category", "REGULATORY",
                "statement", "OJK residency requires Jakarta cloud region deployment.",
                "sourceRef", "RFP-ADDENDUM-02"));

        // S12 Guard: Open change impact blocks freeze unless resolved or explicitly overridden
        ApiException blocked = assertThrows(ApiException.class, () ->
                handover.freezeBaseline(sel, oppRef, Map.of("deliveryLead", "Meera Krishnan")));
        assertEquals(ErrorCode.GUARD_OPEN, blocked.code());

        // Resolve the open impact
        Map<String, Object> ctxBefore = spine.opportunityContext(sel, oppRef);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> impacts = (List<Map<String, Object>>) ctxBefore.get("impacts");
        for (Map<String, Object> imp : impacts) {
            if ("OPEN".equals(imp.get("status"))) {
                spine.resolveImpact(sel, oppRef, ((Number) imp.get("id")).longValue(), "RESOLVED");
            }
        }

        // Freeze V1 immutable baseline with structured commitments
        Map<String, Object> v1 = handover.freezeBaseline(sel, oppRef, Map.of(
                "deliveryLead", "Meera Krishnan",
                "kickoffDate", "2027-02-01",
                "handoverNotes", "Signed SOW and OJK compliance addendum attached.",
                "commitments", List.of(
                        Map.of("category", "SECURITY", "statement", "Complete OJK Jakarta penetration test pre-UAT", "ownerName", "Security Lead", "dueDate", "2027-03-15"),
                        Map.of("category", "INTEGRATION", "statement", "Deliver ISO 20022 core banking adapter", "ownerName", "Tech Architect", "dueDate", "2027-04-01"))));

        long v1Id = ((Number) v1.get("id")).longValue();
        String v1Hash = String.valueOf(v1.get("sha256Hash"));
        String v1Snapshot = String.valueOf(v1.get("snapshotJson"));
        assertEquals(1, ((Number) v1.get("versionNo")).intValue());
        assertEquals("FROZEN", v1.get("status"));
        assertEquals(64, v1Hash.length());
        assertEquals(2, ((Number) v1.get("productCount")).intValue());
        assertEquals(2, ((List<?>) v1.get("commitments")).size());

        // Immutability check: Adding a 3rd product after freeze does NOT alter V1 snapshot or hash
        spine.addOpportunityProduct(sel, oppRef, Map.of(
                "productCode", "FABRIC_DATA",
                "productName", "Purple Fabric Data",
                "assocRole", "CANDIDATE",
                "scopeStatus", "CANDIDATE"));

        List<Map<String, Object>> afterEdit = handover.baselines(sel, oppRef);
        assertEquals(1, afterEdit.size());
        assertEquals(v1Hash, afterEdit.get(0).get("sha256Hash"));
        assertEquals(v1Snapshot, afterEdit.get(0).get("snapshotJson"));
        assertEquals(2, ((Number) afterEdit.get(0).get("productCount")).intValue());

        // Freeze V2 with explicit overrideReason (supersedes V1 while preserving V1 history)
        Map<String, Object> v2 = handover.freezeBaseline(sel, oppRef, Map.of(
                "deliveryLead", "Meera Krishnan",
                "overrideReason", "Candidate data module tracked as Phase 2 option."));
        long v2Id = ((Number) v2.get("id")).longValue();
        assertEquals(2, ((Number) v2.get("versionNo")).intValue());
        assertEquals(3, ((Number) v2.get("productCount")).intValue());
        assertNotEquals(v1Hash, v2.get("sha256Hash"));

        List<Map<String, Object>> history = handover.baselines(sel, oppRef);
        assertEquals(2, history.size());
        assertEquals("FROZEN", history.get(0).get("status"));
        assertEquals("SUPERSEDED", history.get(1).get("status"));

        // Four-eyes governance: same user who froze V2 cannot accept it
        ApiException fourEyes = assertThrows(ApiException.class, () ->
                handover.acceptBaseline(sel, oppRef, v2Id, Map.of("acceptanceNote", "Self-accept")));
        assertEquals(ErrorCode.FOUR_EYES, fourEyes.code());

        // Second reviewer (Functional / Delivery Lead) accepts V2 cleanly
        Map<String, Object> accepted = handover.acceptBaseline(fnl, oppRef, v2Id,
                Map.of("acceptanceNote", "Delivery team reviewed commitments and OJK scope."));
        assertEquals("asha.rao", accepted.get("deliveryAcceptedBy"));
        assertNotNull(accepted.get("deliveryAcceptedAt"));

        // Superseded V1 cannot be accepted
        ApiException oldState = assertThrows(ApiException.class, () ->
                handover.acceptBaseline(fnl, oppRef, v1Id, Map.of()));
        assertEquals(ErrorCode.LIFECYCLE_STATE, oldState.code());
    }

    @Test
    void unauthorisedRoleCannotFreezeBaseline() {
        Caller partner = as("maya.fischer");
        ApiException denied = assertThrows(ApiException.class, () ->
                handover.baselines(partner, "OPP-2027-014"));
        assertEquals(ErrorCode.SCREEN_NOT_ALLOWED, denied.code());
    }
}
