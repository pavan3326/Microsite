package com.intellect.dealstudio.spine;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;
import com.intellect.dealstudio.pursuit.PursuitService;
import com.intellect.dealstudio.room.RoomDao;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Wave 2.5 Acceptance Suite covering Functional Blueprint v1.0 scenarios:
 * - S01 (Bank Danamon Wealth Management RFP walkthrough Steps 1-7)
 * - S02 (Quick room, no RFP)
 * - S03 (Multi-product: add 2nd product later preserving IDs & creating Change Impact without mutating approved room)
 * - S04 (Discovery / unknown product -> confirm later)
 * - S05 (Existing customer upsell reusing Org + Contact with independent authority & zero inherited grants)
 * - S07 (Stakeholder authority change never alters Contact identity or grants external room access)
 * - S08 (Unauthorised direct API access denied)
 * - S11 (Optimistic version conflict rejected)
 */
@SpringBootTest
@ActiveProfiles("local")
@Transactional
class BankDanamonSpineAcceptanceTest {

    @Autowired SpineService spine;
    @Autowired PursuitService pursuit;
    @Autowired RoomDao roomDao;
    @Autowired CallerService callers;

    private Caller as(String login) {
        return callers.load(login);
    }

    @Test
    @SuppressWarnings("unchecked")
    void bankDanamonEndToEnd_S01_S03_S05_S07_S11() {
        Caller sel = as("sam.okafor");
        Caller fap = as("jordan.lee");

        // Step 1: Create canonical Organisation (Bank Danamon) + verify duplicate reuse
        Map<String, Object> org = spine.createOrganisation(sel, Map.of(
                "displayName", "PT Bank Danamon Indonesia",
                "legalName", "PT Bank Danamon Indonesia Tbk",
                "countryCode", "ID",
                "websiteUrl", "https://danamon.example",
                "crmId", "CRM-DNM-001"));
        long orgId = ((Number) org.get("id")).longValue();
        assertEquals(Boolean.FALSE, org.get("reusedExisting"));

        Map<String, Object> dupCheck = spine.createOrganisation(sel, Map.of(
                "displayName", "PT Bank Danamon Indonesia",
                "websiteUrl", "https://danamon.example"));
        assertEquals(Boolean.TRUE, dupCheck.get("reusedExisting"));
        assertEquals(orgId, ((Number) dupCheck.get("id")).longValue());

        // Create Opportunity 1 (RFP) and link to Org
        Map<String, Object> opp1 = pursuit.createOpportunity(sel, "key-dnm-opp-01", Map.of(
                "accountName", "PT Bank Danamon Indonesia",
                "contactName", "Rina Kusuma",
                "topic", "Wealth Management Platform Modernisation RFP",
                "leadSource", "Inbound RFP"));
        String opp1Ref = String.valueOf(opp1.get("ref"));
        spine.linkOpportunityToOrganisation(sel, opp1Ref, orgId);

        // Primary product: WealthForce.ai
        Map<String, Object> primary = spine.addOpportunityProduct(sel, opp1Ref, Map.of(
                "productCode", "WEALTHFORCE",
                "productName", "WealthForce.ai",
                "candidateVersion", "v26.3",
                "assocRole", "PRIMARY",
                "scopeStatus", "CONFIRMED"));
        assertEquals("PRIMARY", primary.get("assocRole"));

        // Step 3: Canonical contacts + stakeholders (authority separate from external room access)
        Map<String, Object> c1 = spine.createContact(sel, orgId, Map.of(
                "fullName", "Rina Kusuma",
                "jobTitle", "Head of Wealth Management",
                "email", "rina.kusuma@danamon.example"));
        long contact1Id = ((Number) c1.get("id")).longValue();

        Map<String, Object> stk1 = spine.addStakeholder(sel, opp1Ref, Map.of(
                "contactId", contact1Id,
                "pursuitRole", "DECISION_MAKER",
                "authorityStatus", "PROPOSED",
                "authorityType", "BUSINESS",
                "influence", "HIGH"));
        long stk1Id = ((Number) stk1.get("id")).longValue();
        assertEquals("NOT_INVITED", stk1.get("invitationState"));

        // S07: Confirming decision authority updates stakeholder without changing contact ID or granting room access
        Map<String, Object> confirmedStk = spine.updateStakeholder(sel, opp1Ref, stk1Id, 1L, Map.of(
                "authorityStatus", "CONFIRMED"));
        assertEquals(contact1Id, ((Number) confirmedStk.get("contactId")).longValue());
        assertEquals("CONFIRMED", confirmedStk.get("authorityStatus"));
        assertEquals("NOT_INVITED", confirmedStk.get("invitationState"));

        // S11: Stale version update rejected with VERSION_STALE
        ApiException stale = assertThrows(ApiException.class, () ->
                spine.updateStakeholder(sel, opp1Ref, stk1Id, 1L, Map.of("influence", "LOW")));
        assertEquals(ErrorCode.VERSION_STALE, stale.code());

        // Step 6: Draft and approve early quick room (no RFP gate required) + link to Org & Opp
        Map<String, Object> draft = pursuit.createRoom(sel, "key-dnm-room-01", Map.of(
                "accountName", "PT Bank Danamon Indonesia",
                "websiteUrl", "https://danamon.example",
                "templateId", "tpl-uk-private-wealth",
                "engagementType", "new-logo",
                "expiryDays", 30,
                "primaryColor", "#1B4332",
                "accentColor", "#BF9659"));
        String roomId = String.valueOf(draft.get("id"));
        Map<String, Object> resolved = pursuit.resolveGuard(sel, roomId, "G-COPY", String.valueOf(draft.get("version")));
        Map<String, Object> submitted = pursuit.submitRoom(sel, roomId, String.valueOf(resolved.get("version")));
        Map<String, Object> published = pursuit.approveRoom(fap, roomId, String.valueOf(submitted.get("version")));
        String guestRoomRef = String.valueOf(published.get("guestRoomRef"));
        spine.linkRoom(sel, guestRoomRef, orgId, opp1Ref);
        long liveVersionBefore = roomDao.room(guestRoomRef).orElseThrow().liveVersion();

        // S03: Add 2nd product later -> preserves Opp/Contact/Room IDs, creates Change Impact, leaves live room unchanged
        Map<String, Object> secondary = spine.addOpportunityProduct(sel, opp1Ref, Map.of(
                "productCode", "EMACH_DIGITAL",
                "productName", "eMACH.ai Digital Engagement",
                "assocRole", "SECONDARY",
                "scopeStatus", "CANDIDATE"));
        assertEquals("SECONDARY", secondary.get("assocRole"));
        assertEquals(liveVersionBefore, roomDao.room(guestRoomRef).orElseThrow().liveVersion());

        // Prospect Knowledge Book: Org-level fact + Opportunity-scoped fact
        Map<String, Object> orgFact = spine.addFact(sel, opp1Ref, Map.of(
                "scope", "ORGANISATION",
                "category", "REGULATORY",
                "statement", "Subject to OJK wealth advisory guidelines in Indonesia.",
                "sourceRef", "OJK-2026-Reg-01",
                "sourceLocator", "Section 4.2"));
        spine.reviewFact(sel, opp1Ref, ((Number) orgFact.get("id")).longValue(), 1L, Map.of("status", "VERIFIED"));

        // Unified context header check (F37)
        Map<String, Object> ctx = spine.opportunityContext(sel, opp1Ref);
        assertEquals(2, ((List<?>) ctx.get("products")).size());
        assertEquals(1, ((List<?>) ctx.get("stakeholders")).size());
        assertEquals(1, ((List<?>) ctx.get("linkedRooms")).size());
        assertTrue(((Number) ctx.get("openImpactCount")).longValue() >= 2);

        // S05: Existing customer upsell reuses Org + Contact + Org-level Fact with independent authority & zero inherited grants
        Map<String, Object> opp2 = pursuit.createOpportunity(sel, "key-dnm-opp-02", Map.of(
                "accountName", "PT Bank Danamon Indonesia",
                "contactName", "Rina Kusuma",
                "topic", "Phase 2 Shariah Advisory Upsell",
                "leadSource", "Existing Customer"));
        String opp2Ref = String.valueOf(opp2.get("ref"));
        spine.linkOpportunityToOrganisation(sel, opp2Ref, orgId);
        Map<String, Object> stk2 = spine.addStakeholder(sel, opp2Ref, Map.of(
                "contactId", contact1Id,
                "pursuitRole", "SPONSOR",
                "authorityStatus", "UNKNOWN"));
        assertEquals("UNKNOWN", stk2.get("authorityStatus"));
        assertEquals("NOT_INVITED", stk2.get("invitationState"));
        Map<String, Object> ctx2 = spine.opportunityContext(sel, opp2Ref);
        assertEquals(1, ((List<?>) ctx2.get("facts")).size()); // Org-level fact reused automatically!
    }

    @Test
    void discoveryProductRequiresJustificationAndCanBeConfirmedLater_S04() {
        Caller sel = as("sam.okafor");
        Map<String, Object> opp = pursuit.createOpportunity(sel, "key-disc-opp-01", Map.of(
                "accountName", "Nordic Private Bank",
                "contactName", "Erik Lind",
                "topic", "Discovery — core vs wealth platform",
                "leadSource", "Executive referral"));
        String oppRef = String.valueOf(opp.get("ref"));

        // Discovery without justification rejected
        assertThrows(ApiException.class, () -> spine.addOpportunityProduct(sel, oppRef, Map.of(
                "productCode", "DISCOVERY",
                "productName", "Discovery Pending",
                "assocRole", "DISCOVERY")));

        Map<String, Object> disc = spine.addOpportunityProduct(sel, oppRef, Map.of(
                "productCode", "DISCOVERY",
                "productName", "Discovery Pending",
                "assocRole", "DISCOVERY",
                "justification", "Awaiting workshop to confirm Wealth vs Core scope."));
        long id = ((Number) disc.get("id")).longValue();

        // Confirm later into PRIMARY without recreating opportunity
        Map<String, Object> confirmed = spine.updateOpportunityProduct(sel, oppRef, id, 1L, Map.of(
                "assocRole", "PRIMARY",
                "scopeStatus", "CONFIRMED",
                "candidateVersion", "v26.3"));
        assertEquals("PRIMARY", confirmed.get("assocRole"));
        assertEquals("CONFIRMED", confirmed.get("scopeStatus"));
    }

    @Test
    void unauthorisedActorDeniedDirectSpineWrite_S08() {
        Caller partner = as("maya.fischer");
        ApiException ex = assertThrows(ApiException.class, () -> spine.createOrganisation(partner, Map.of(
                "displayName", "Unauthorised Bank")));
        assertNotNull(ex.code());
    }
}
