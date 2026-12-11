package com.intellect.dealstudio.spine;

import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.jobs.OutboxService;
import com.intellect.dealstudio.workflow.WorkflowGate;

/**
 * Wave 2.5 Unified Information Architecture Spine service (F01, F04, F05, F09, F10, F34, F37).
 * Enforces canonical ownership, multi-product opportunity mapping, decoupled stakeholder authority vs
 * external room grants, source-cited Knowledge Book facts, and transactional change-impact orchestration.
 */
@Service
public class SpineService {

    private static final Set<String> ASSOC_ROLES = Set.of("PRIMARY", "SECONDARY", "CANDIDATE", "DISCOVERY", "REMOVED");
    private static final Set<String> SCOPE_STATUSES = Set.of("CANDIDATE", "CONFIRMED", "EXCLUDED");
    private static final Set<String> PURSUIT_ROLES = Set.of("SPONSOR", "DECISION_MAKER", "EVALUATOR", "INFLUENCER", "PROCUREMENT", "TECHNICAL_REVIEWER", "OTHER", "UNKNOWN");
    private static final Set<String> AUTHORITY_STATUSES = Set.of("UNKNOWN", "PROPOSED", "CONFIRMED", "NOT_DECISION_MAKER");
    private static final Set<String> FACT_KINDS = Set.of("OBSERVED", "INFERENCE", "HYPOTHESIS", "CUSTOMER_ASSERTION");
    private static final Set<String> FACT_STATUSES = Set.of("SUGGESTED", "VERIFIED", "DISPUTED", "STALE", "SUPERSEDED");
    private static final Set<String> FACT_VIS = Set.of("INTERNAL", "RESTRICTED", "ELIGIBLE_EXTERNAL");

    private final SpineDao dao;
    private final WorkflowGate gate;
    private final OutboxService outbox;

    public SpineService(SpineDao dao, WorkflowGate gate, OutboxService outbox) {
        this.dao = dao;
        this.gate = gate;
        this.outbox = outbox;
    }

    // ------------------------------------------------------------------ Organisations (F01, F04)

    @Transactional(readOnly = true)
    public List<Map<String, Object>> searchOrganisations(Caller c, String query) {
        requireSpineRead(c);
        return dao.searchOrganisations(query);
    }

    @Transactional
    public Map<String, Object> createOrganisation(Caller c, Map<String, Object> body) {
        requireSpineWrite(c);
        String displayName = required(body, "displayName", "Enter the organisation display name.");
        String legalName = textOr(body.get("legalName"), displayName);
        String website = blankNull(body.get("websiteUrl"));
        String domain = blankNull(body.get("domain"));
        if (domain == null && website != null) {
            domain = extractDomain(website);
        }
        String crmId = blankNull(body.get("crmId"));
        boolean allowDuplicate = Boolean.TRUE.equals(body.get("allowDuplicate"));

        List<Map<String, Object>> duplicates = dao.duplicateOrganisations(displayName, domain, crmId);
        if (!duplicates.isEmpty() && !allowDuplicate) {
            Map<String, Object> reused = new LinkedHashMap<>(duplicates.get(0));
            reused.put("reusedExisting", true);
            reused.put("duplicateWarning", "Matched an existing active organisation record.");
            return reused;
        }
        String ref = "ORG-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        Map<String, Object> created = dao.insertOrganisation(
                ref, legalName, displayName, blankNull(body.get("countryCode")), website, domain, crmId,
                c.userId(), textOr(body.get("buCode"), "WEALTH"), c.login());
        created.put("reusedExisting", false);
        return created;
    }

    // ------------------------------------------------------------------ Contacts (F09)

    @Transactional(readOnly = true)
    public List<Map<String, Object>> contacts(Caller c, long orgId) {
        requireSpineRead(c);
        dao.organisation(orgId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Organisation not found."));
        return dao.contacts(orgId);
    }

    @Transactional
    public Map<String, Object> createContact(Caller c, long orgId, Map<String, Object> body) {
        requireSpineWrite(c);
        dao.organisation(orgId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Organisation not found."));
        String fullName = required(body, "fullName", "Enter the contact full name.");
        String email = blankNull(body.get("email"));
        if (email != null) {
            var existing = dao.contactByEmail(orgId, email);
            if (existing.isPresent()) {
                Map<String, Object> reused = new LinkedHashMap<>(existing.get());
                reused.put("reusedExisting", true);
                return reused;
            }
        }
        String ref = "CON-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        Map<String, Object> created = dao.insertContact(
                ref, orgId, fullName, blankNull(body.get("jobTitle")), blankNull(body.get("department")),
                email, blankNull(body.get("phone")), blankNull(body.get("locale")), c.login());
        created.put("reusedExisting", false);
        return created;
    }

    // ------------------------------------------------------------------ Unified Workspace Context (F37)

    @Transactional(readOnly = true)
    public Map<String, Object> opportunityContext(Caller c, String oppRef) {
        requireSpineRead(c);
        Map<String, Object> opp = dao.opportunitySummary(oppRef)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Opportunity not found."));
        Long orgId = opp.get("orgId") instanceof Number n ? n.longValue() : null;
        Map<String, Object> org = orgId == null ? null : dao.organisation(orgId).orElse(null);
        List<Map<String, Object>> products = dao.opportunityProducts(oppRef);
        List<Map<String, Object>> stakeholders = dao.stakeholders(oppRef);
        List<Map<String, Object>> impacts = dao.impacts(oppRef);
        long openImpacts = impacts.stream().filter(i -> "OPEN".equals(i.get("status"))).count();
        List<Map<String, Object>> facts = orgId == null ? List.of() : dao.factsForOpportunity(orgId, oppRef);

        Map<String, Object> ctx = new LinkedHashMap<>();
        ctx.put("opportunity", opp);
        ctx.put("organisation", org);
        ctx.put("products", products);
        ctx.put("stakeholders", stakeholders);
        ctx.put("linkedRooms", dao.linkedRooms(oppRef));
        ctx.put("linkedBids", dao.linkedBids(oppRef));
        ctx.put("facts", facts);
        ctx.put("impacts", impacts);
        ctx.put("openImpactCount", openImpacts);
        return ctx;
    }

    @Transactional
    public Map<String, Object> linkOpportunityToOrganisation(Caller c, String oppRef, long orgId) {
        requireSpineWrite(c);
        dao.opportunitySummary(oppRef).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Opportunity not found."));
        dao.organisation(orgId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Organisation not found."));
        dao.linkOpportunityOrg(oppRef, orgId);
        return opportunityContext(c, oppRef);
    }

    @Transactional
    public void linkRoom(Caller c, String roomRef, Long orgId, String oppRef) {
        requireSpineWrite(c);
        dao.linkRoom(roomRef, orgId, oppRef);
    }

    // ------------------------------------------------------------------ Multi-Product Opportunity Mapping (F05, S03, S04)

    @Transactional
    public Map<String, Object> addOpportunityProduct(Caller c, String oppRef, Map<String, Object> body) {
        requireSpineWrite(c);
        dao.opportunitySummary(oppRef).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Opportunity not found."));
        String productCode = required(body, "productCode", "Select a product code or DISCOVERY.");
        String productName = textOr(body.get("productName"), productCode);
        String assocRole = textOr(body.get("assocRole"), "PRIMARY").toUpperCase(Locale.ROOT);
        if (!ASSOC_ROLES.contains(assocRole) || "REMOVED".equals(assocRole)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Choose PRIMARY, SECONDARY, CANDIDATE, or DISCOVERY.", "assocRole");
        }
        String justification = blankNull(body.get("justification"));
        if ("DISCOVERY".equals(assocRole) && justification == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Provide a discovery reason when the product is not yet confirmed.", "justification");
        }
        String scopeStatus = textOr(body.get("scopeStatus"), "CANDIDATE").toUpperCase(Locale.ROOT);
        if (!SCOPE_STATUSES.contains(scopeStatus)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Choose CANDIDATE, CONFIRMED, or EXCLUDED.", "scopeStatus");
        }

        List<Map<String, Object>> existing = dao.opportunityProducts(oppRef);
        boolean hadActive = existing.stream().anyMatch(p -> !"REMOVED".equals(p.get("assocRole")));
        if ("PRIMARY".equals(assocRole)) {
            dao.demotePrimaryProducts(oppRef, c.login());
        }
        Long fitmentOwnerId = body.get("fitmentOwnerId") instanceof Number n ? n.longValue() : c.userId();
        Map<String, Object> added = dao.insertOpportunityProduct(
                oppRef, productCode, productName, blankNull(body.get("candidateVersion")),
                assocRole, scopeStatus, fitmentOwnerId, justification, c.login());

        // S03 / F34: Adding a second product after intake records cross-module impact without mutating approved rooms.
        if (hadActive) {
            String summary = "Product " + productName + " (" + assocRole + ") added; review team, requirement fitment, pricing, and room drafts.";
            dao.insertImpact(oppRef, "OpportunityProductChanged", "OPP_PRODUCT", String.valueOf(added.get("id")),
                    "OPPORTUNITY", oppRef, summary, fitmentOwnerId, c.login());
            outbox.publish("OpportunityProductChanged", "OPPORTUNITY", oppRef,
                    Map.of("oppProductId", added.get("id"), "productCode", productCode, "assocRole", assocRole));
        }
        return added;
    }

    @Transactional
    public Map<String, Object> updateOpportunityProduct(Caller c, String oppRef, long oppProductId,
                                                        long expectedVersion, Map<String, Object> body) {
        requireSpineWrite(c);
        Map<String, Object> current = dao.opportunityProduct(oppProductId)
                .filter(p -> oppRef.equals(p.get("oppRef")))
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Opportunity product mapping not found."));

        String assocRole = textOr(body.get("assocRole"), String.valueOf(current.get("assocRole"))).toUpperCase(Locale.ROOT);
        String scopeStatus = textOr(body.get("scopeStatus"), String.valueOf(current.get("scopeStatus"))).toUpperCase(Locale.ROOT);
        String versionStr = body.containsKey("candidateVersion") ? blankNull(body.get("candidateVersion")) : (String) current.get("candidateVersion");
        String justification = body.containsKey("justification") ? blankNull(body.get("justification")) : (String) current.get("justification");

        if (!ASSOC_ROLES.contains(assocRole)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Invalid association role.", "assocRole");
        }
        if (!SCOPE_STATUSES.contains(scopeStatus)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Invalid scope status.", "scopeStatus");
        }
        if ("REMOVED".equals(assocRole) && justification == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Provide a reason before removing a product from scope.", "justification");
        }
        if ("PRIMARY".equals(assocRole) && !"PRIMARY".equals(current.get("assocRole"))) {
            dao.demotePrimaryProducts(oppRef, c.login());
        }
        int updated = dao.updateOpportunityProduct(oppProductId, expectedVersion, assocRole, scopeStatus, versionStr, justification, c.login());
        if (updated == 0) {
            throw new ApiException(ErrorCode.VERSION_STALE, "This product mapping was updated by someone else. Refresh and retry.");
        }
        String summary = "Product " + current.get("productName") + " updated to " + assocRole + "/" + scopeStatus + ".";
        dao.insertImpact(oppRef, "OpportunityProductChanged", "OPP_PRODUCT", String.valueOf(oppProductId),
                "OPPORTUNITY", oppRef, summary, c.userId(), c.login());
        outbox.publish("OpportunityProductChanged", "OPPORTUNITY", oppRef,
                Map.of("oppProductId", oppProductId, "assocRole", assocRole, "scopeStatus", scopeStatus));
        return dao.opportunityProduct(oppProductId).orElseThrow();
    }

    // ------------------------------------------------------------------ Opportunity Stakeholders (F09, S07)

    @Transactional
    public Map<String, Object> addStakeholder(Caller c, String oppRef, Map<String, Object> body) {
        requireSpineWrite(c);
        dao.opportunitySummary(oppRef).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Opportunity not found."));
        if (!(body.get("contactId") instanceof Number n)) {
            throw new ApiException(ErrorCode.VAL_REQ, "Select a contact from the organisation register.", "contactId");
        }
        long contactId = n.longValue();
        dao.contact(contactId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Contact not found."));

        String pursuitRole = textOr(body.get("pursuitRole"), "UNKNOWN").toUpperCase(Locale.ROOT);
        String authorityStatus = textOr(body.get("authorityStatus"), "UNKNOWN").toUpperCase(Locale.ROOT);
        if (!PURSUIT_ROLES.contains(pursuitRole)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Choose a valid pursuit role.", "pursuitRole");
        }
        if (!AUTHORITY_STATUSES.contains(authorityStatus)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Choose a valid decision-authority status.", "authorityStatus");
        }
        // F09: Internal stakeholder assignment NEVER creates or mutates an external room access grant.
        return dao.insertStakeholder(
                oppRef, contactId, pursuitRole, authorityStatus, blankNull(body.get("authorityType")),
                blankNull(body.get("influence")), blankNull(body.get("sentiment")), c.userId(),
                textOr(body.get("sourceType"), "SALES"), blankNull(body.get("notesInternal")), c.login());
    }

    @Transactional
    public Map<String, Object> updateStakeholder(Caller c, String oppRef, long stakeholderId,
                                                 long expectedVersion, Map<String, Object> body) {
        requireSpineWrite(c);
        Map<String, Object> current = dao.stakeholder(stakeholderId)
                .filter(s -> oppRef.equals(s.get("oppRef")))
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Stakeholder not found on this opportunity."));

        String pursuitRole = textOr(body.get("pursuitRole"), String.valueOf(current.get("pursuitRole"))).toUpperCase(Locale.ROOT);
        String authorityStatus = textOr(body.get("authorityStatus"), String.valueOf(current.get("authorityStatus"))).toUpperCase(Locale.ROOT);
        if (!PURSUIT_ROLES.contains(pursuitRole) || !AUTHORITY_STATUSES.contains(authorityStatus)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Invalid stakeholder role or authority status.");
        }
        int updated = dao.updateStakeholder(
                stakeholderId, expectedVersion, pursuitRole, authorityStatus,
                body.containsKey("authorityType") ? blankNull(body.get("authorityType")) : (String) current.get("authorityType"),
                body.containsKey("influence") ? blankNull(body.get("influence")) : (String) current.get("influence"),
                body.containsKey("sentiment") ? blankNull(body.get("sentiment")) : (String) current.get("sentiment"),
                body.containsKey("notesInternal") ? blankNull(body.get("notesInternal")) : (String) current.get("notesInternal"),
                c.login());
        if (updated == 0) {
            throw new ApiException(ErrorCode.VERSION_STALE, "This stakeholder record was updated by someone else. Refresh and retry.");
        }
        // S07: Authority change prompts independent access review without mutating Contact identity or granting room access.
        dao.insertImpact(oppRef, "StakeholderRoleChanged", "OPP_STAKEHOLDER", String.valueOf(stakeholderId),
                "ROOM_ACCESS", oppRef,
                "Stakeholder " + current.get("fullName") + " authority/role updated (" + pursuitRole + " / " + authorityStatus + "); review room access separately.",
                c.userId(), c.login());
        outbox.publish("StakeholderRoleChanged", "OPPORTUNITY", oppRef,
                Map.of("stakeholderId", stakeholderId, "pursuitRole", pursuitRole, "authorityStatus", authorityStatus));
        return dao.stakeholder(stakeholderId).orElseThrow();
    }

    // ------------------------------------------------------------------ Prospect Knowledge Book Facts (F10)

    @Transactional
    public Map<String, Object> addFact(Caller c, String oppRef, Map<String, Object> body) {
        requireSpineWrite(c);
        Map<String, Object> opp = dao.opportunitySummary(oppRef)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Opportunity not found."));
        Long orgId = body.get("orgId") instanceof Number n ? n.longValue()
                : (opp.get("orgId") instanceof Number m ? m.longValue() : null);
        if (orgId == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Link this opportunity to an organisation before recording Knowledge Book facts.", "orgId");
        }
        String category = required(body, "category", "Choose a fact category.");
        String statement = required(body, "statement", "Enter the fact statement.");
        String sourceRef = required(body, "sourceRef", "Provide a source citation for this fact.");
        String factKind = textOr(body.get("factKind"), "OBSERVED").toUpperCase(Locale.ROOT);
        String visibility = textOr(body.get("visibility"), "INTERNAL").toUpperCase(Locale.ROOT);
        if (!FACT_KINDS.contains(factKind) || !FACT_VIS.contains(visibility)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Invalid fact kind or visibility.");
        }
        boolean orgWide = "ORGANISATION".equalsIgnoreCase(textOr(body.get("scope"), "OPPORTUNITY"));
        String ref = "FCT-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        return dao.insertFact(ref, orgId, orgWide ? null : oppRef, category, statement, factKind,
                sourceRef, blankNull(body.get("sourceLocator")), visibility, c.userId(), c.login());
    }

    @Transactional
    public Map<String, Object> reviewFact(Caller c, String oppRef, long factId, long expectedVersion, Map<String, Object> body) {
        requireSpineWrite(c);
        Map<String, Object> current = dao.fact(factId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Knowledge Book fact not found."));
        String status = textOr(body.get("status"), String.valueOf(current.get("status"))).toUpperCase(Locale.ROOT);
        String visibility = textOr(body.get("visibility"), String.valueOf(current.get("visibility"))).toUpperCase(Locale.ROOT);
        if (!FACT_STATUSES.contains(status) || !FACT_VIS.contains(visibility)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Invalid fact status or visibility.");
        }
        int updated = dao.updateFactStatus(factId, expectedVersion, status, visibility, c.login());
        if (updated == 0) {
            throw new ApiException(ErrorCode.VERSION_STALE, "This fact was updated by someone else. Refresh and retry.");
        }
        if ("DISPUTED".equals(status) || "STALE".equals(status)) {
            dao.insertImpact(oppRef, "FactStatusChanged", "KNW_FACT", String.valueOf(factId),
                    "OPPORTUNITY", oppRef,
                    "Knowledge Book fact " + current.get("ref") + " marked " + status + "; review dependent claims and fitment.",
                    c.userId(), c.login());
        }
        return dao.fact(factId).orElseThrow();
    }

    @Transactional
    public Map<String, Object> resolveImpact(Caller c, String oppRef, long impactId, String status) {
        requireSpineWrite(c);
        String next = status == null || status.isBlank() ? "RESOLVED" : status.toUpperCase(Locale.ROOT);
        if (!Set.of("REVIEWED", "RESOLVED").contains(next)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Use REVIEWED or RESOLVED.");
        }
        int updated = dao.resolveImpact(impactId, next, c.login());
        if (updated == 0) {
            throw new ApiException(ErrorCode.NOT_FOUND, "Impact record not found.");
        }
        return dao.impacts(oppRef).stream().filter(i -> Long.valueOf(impactId).equals(i.get("id"))).findFirst().orElseThrow();
    }

    // ------------------------------------------------------------------ Helpers & Authz (F38)

    private static final String[] SPINE_READ_SCREENS = {
            "DS-STU-01", "DS-SEL-02", "DS-SEL-04", "DS-SEL-09",
            "DS-BID-01", "DS-BID-04", "DS-BID-08",
            "DS-DSK-02", "DS-DSK-03", "DS-DSK-04", "DS-ADM-01"
    };
    private static final Set<String> SPINE_WRITE_ROLES = Set.of(
            "SEL", "SOP", "FNL", "TEC", "TCH", "SIZ", "PRV", "BID", "BMG", "FAP", "COM", "BUH", "LEG", "ADM"
    );

    private void requireSpineRead(Caller c) {
        if (c == null || c.roles().isEmpty()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Sign in with an authorised Deal Studio role.");
        }
        gate.requireAny(c, SPINE_READ_SCREENS);
    }

    private void requireSpineWrite(Caller c) {
        requireSpineRead(c);
        boolean allowed = c.roles().stream().anyMatch(SPINE_WRITE_ROLES::contains);
        if (!allowed) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Your role has read-only access to pursuit spine records.");
        }
    }

    private static String required(Map<String, Object> body, String field, String detail) {
        String v = blankNull(body.get(field));
        if (v == null) throw new ApiException(ErrorCode.VAL_REQ, detail, field);
        return v;
    }

    private static String textOr(Object v, String fallback) {
        String s = blankNull(v);
        return s == null ? fallback : s;
    }

    private static String blankNull(Object v) {
        if (v == null) return null;
        String s = String.valueOf(v).trim();
        return s.isEmpty() ? null : s;
    }

    private static String extractDomain(String websiteUrl) {
        try {
            String host = URI.create(websiteUrl).getHost();
            if (host == null) return null;
            return host.toLowerCase(Locale.ROOT).replaceFirst("^www\\.", "");
        } catch (Exception ignored) {
            return null;
        }
    }
}
