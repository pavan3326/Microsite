package com.intellect.dealstudio.pursuit;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.ai.AiJobService;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * Quick Pursuit (QP-01..QP-09) & Editorial Microsite Templates (DR-01..DR-14).
 *
 * Reuses the Unified Business Spine (`DS_ORG_ORGANISATION`, `DS_OPP_PRODUCT`, `DS_KNW_FACT`)
 * and Durable AI Job Runtime (`AiJobService`) without creating any duplicate entities.
 */
@RestController
@RequestMapping(WebConfig.API)
public class QuickPursuitAndComposerController {

    private static final List<Map<String, Object>> EDITORIAL_TEMPLATES = List.of(
            Map.of(
                    "code", "EXECUTIVE_TRANSFORMATION",
                    "name", "Executive Transformation Proposal (8 Sections)",
                    "audience", "CXO & Buying Committee",
                    "sections", List.of(
                            "01 Our understanding of your business",
                            "02 Your transformation priorities",
                            "03 Proposed solution",
                            "04 Business value and outcomes",
                            "05 Product experience",
                            "06 Architecture and integration",
                            "07 Credentials and case studies",
                            "08 Evaluation and next steps")),
            Map.of(
                    "code", "MULTI_PRODUCT_ENTERPRISE",
                    "name", "Multi-Product Enterprise Suite",
                    "audience", "Business, Product & Technology Leaders",
                    "sections", List.of(
                            "01 Executive vision & suite synergies",
                            "02 Cross-product target architecture",
                            "03 Product journeys & capability fit",
                            "04 Security, residency & integration",
                            "05 Phased rollout & mutual action plan")),
            Map.of(
                    "code", "RFP_EVALUATION",
                    "name", "Formal RFP Evaluation Room",
                    "audience", "RFP Evaluators & Procurement",
                    "sections", List.of(
                            "01 Executive response summary",
                            "02 Requirements fitment & compliance",
                            "03 Architecture, security & SLA commitments",
                            "04 Commercial structure & milestones")),
            Map.of(
                    "code", "CROSS_SELL_RENEWAL",
                    "name", "Existing Customer Expansion & Renewal",
                    "audience", "Existing Customer Sponsors",
                    "sections", List.of(
                            "01 Partnership achievements to date",
                            "02 Expansion capabilities & quick wins",
                            "03 Seamless upgrade path & next steps")));

    private final SpineDao spineDao;
    private final AiJobService aiJobs;

    public QuickPursuitAndComposerController(SpineDao spineDao, AiJobService aiJobs) {
        this.spineDao = spineDao;
        this.aiJobs = aiJobs;
    }

    /**
     * 4-step Quick Pursuit initiation (QP-01..QP-09):
     * 1) Deduplicate/reuse canonical Organisation (zero duplicate Knowledge Books)
     * 2) Record pursuit objective & map selected multi-products
     * 3) Reuse existing Knowledge Book intelligence + queue non-blocking AI Research & Strategy Brief
     * 4) Return ready pursuit payload + recommended editorial microsite template
     */
    @PostMapping("/pursuit/quick-pursuit")
    @Transactional
    public ResponseEntity<Map<String, Object>> createQuickPursuit(Caller c, @RequestBody Map<String, Object> body) {
        if (c == null || c.roles().isEmpty()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Sign in with an authorised Deal Studio role.");
        }
        String orgName = blankNull(body.get("organisationName"));
        if (orgName == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Provide organisationName.", "organisationName");
        }
        String domain = blankNull(body.get("domain"));
        String country = Optional.ofNullable(blankNull(body.get("countryCode"))).orElse("GB");
        String objective = Optional.ofNullable(blankNull(body.get("objective"))).orElse("Initial executive discovery & tailored Deal Room.");
        String templateCode = Optional.ofNullable(blankNull(body.get("templateCode"))).orElse("EXECUTIVE_TRANSFORMATION");

        // Step 1: Canonical Organisation dedup / reuse (QP-02)
        List<Map<String, Object>> existing = spineDao.duplicateOrganisations(orgName, domain, null);
        boolean reusedOrg = !existing.isEmpty();
        Map<String, Object> org = reusedOrg
                ? existing.get(0)
                : spineDao.insertOrganisation(
                        "ORG-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT),
                        orgName, orgName, country,
                        domain != null ? "https://" + domain : null, domain, null, null, "IGCB", c.login());
        long orgId = ((Number) org.get("id")).longValue();

        // Step 2: Retrieve existing Knowledge Book intelligence (QP-05)
        List<Map<String, Object>> reusedFacts = spineDao.factsForOpportunity(orgId, null);

        // Step 3: Record pursuit objective in Knowledge Book & queue non-blocking AI research (QP-04 + QP-06)
        spineDao.insertFact(
                "FACT-QP-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT),
                orgId, null, "STRATEGIC_PRIORITY",
                "Quick Pursuit objective: " + objective,
                "OBSERVED", "QUICK_PURSUIT", "Quick Pursuit Wizard",
                "INTERNAL", null, c.login());

        Map<String, Object> researchJob = aiJobs.submitJob(c, Map.of(
                "jobType", "PROSPECT_RESEARCH",
                "scopeType", "ORGANISATION",
                "scopeRef", String.valueOf(org.get("ref")),
                "orgId", orgId,
                "title", "Quick Pursuit research — " + orgName),
                "qp-research-" + orgId + "-" + System.currentTimeMillis());

        Map<String, Object> strategyJob = aiJobs.submitJob(c, Map.of(
                "jobType", "STRATEGY_BRIEF",
                "scopeType", "ORGANISATION",
                "scopeRef", String.valueOf(org.get("ref")),
                "orgId", orgId,
                "title", "Quick Pursuit positioning brief — " + orgName),
                "qp-strategy-" + orgId + "-" + System.currentTimeMillis());

        // Step 4: Assemble recommended co-branded editorial microsite blueprint (QP-07 + DR-02..DR-05)
        Map<String, Object> selectedTemplate = EDITORIAL_TEMPLATES.stream()
                .filter(t -> templateCode.equals(t.get("code")))
                .findFirst().orElse(EDITORIAL_TEMPLATES.get(0));

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("organisation", org);
        response.put("reusedExistingOrganisation", reusedOrg);
        response.put("reusedKnowledgeFactsCount", reusedFacts.size());
        response.put("objective", objective);
        response.put("selectedProducts", body.getOrDefault("products", List.of()));
        response.put("queuedAiJobs", List.of(researchJob, strategyJob));
        response.put("recommendedMicrosite", Map.of(
                "coBrandedHero", "Intellect × " + orgName,
                "template", selectedTemplate,
                "publicationStatus", "DRAFT_REQUIRES_REVIEW"));
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    /** Reusable Editorial Microsite Templates (DR-09). */
    @GetMapping("/rooms/templates")
    public List<Map<String, Object>> editorialTemplates(Caller c) {
        if (c == null || c.roles().isEmpty()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Sign in with an authorised Deal Studio role.");
        }
        return EDITORIAL_TEMPLATES;
    }

    /** Auto-compose an editorial microsite draft blueprint grounded in Knowledge Book facts (DR-01..DR-05). */
    @PostMapping("/rooms/{roomId}/compose-editorial")
    public Map<String, Object> composeEditorial(
            Caller c, @PathVariable String roomId, @RequestBody(required = false) Map<String, Object> body) {
        if (c == null || c.roles().isEmpty()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Sign in with an authorised Deal Studio role.");
        }
        String oppRef = body == null ? "OPP-2027-014" : Optional.ofNullable(blankNull(body.get("oppRef"))).orElse("OPP-2027-014");
        String templateCode = body == null ? "EXECUTIVE_TRANSFORMATION"
                : Optional.ofNullable(blankNull(body.get("templateCode"))).orElse("EXECUTIVE_TRANSFORMATION");
        Map<String, Object> tpl = EDITORIAL_TEMPLATES.stream()
                .filter(t -> templateCode.equals(t.get("code")))
                .findFirst().orElse(EDITORIAL_TEMPLATES.get(0));

        Optional<Map<String, Object>> oppOpt = spineDao.opportunitySummary(oppRef);
        String prospectName = oppOpt.map(o -> String.valueOf(o.getOrDefault("accountName", oppRef))).orElse(oppRef);
        List<Map<String, Object>> products = spineDao.opportunityProducts(oppRef);
        Long orgId = oppOpt.map(o -> o.get("orgId") instanceof Number n ? n.longValue() : null).orElse(null);
        List<Map<String, Object>> facts = orgId != null ? spineDao.factsForOpportunity(orgId, oppRef) : List.of();

        @SuppressWarnings("unchecked")
        List<String> sectionTitles = (List<String>) tpl.get("sections");
        List<Map<String, Object>> composedSections = new ArrayList<>();
        for (int i = 0; i < sectionTitles.size(); i++) {
            String title = sectionTitles.get(i);
            String draftCopy = switch (i) {
                case 0 -> "Tailored executive perspective for " + prospectName + ", grounded in " + facts.size() + " verified Knowledge Book insight(s).";
                case 2 -> "Proposed Intellect eMACH.ai solution spanning " + (products.isEmpty() ? "selected banking capabilities" : products.size() + " mapped product line(s)") + ".";
                default -> "Draft section prepared from approved Intellect solution positioning for " + prospectName + ". Review and approve before publishing.";
            };
            composedSections.add(Map.of(
                    "order", i + 1,
                    "title", title,
                    "draftSummary", draftCopy,
                    "publishState", "DRAFT"));
        }

        return Map.of(
                "roomId", roomId,
                "oppRef", oppRef,
                "coBrandedHero", "Intellect × " + prospectName,
                "templateCode", tpl.get("code"),
                "sections", composedSections,
                "requiresHumanApprovalBeforePublish", true);
    }

    private static String blankNull(Object v) {
        if (v == null) return null;
        String s = String.valueOf(v).trim();
        return s.isEmpty() ? null : s;
    }
}
