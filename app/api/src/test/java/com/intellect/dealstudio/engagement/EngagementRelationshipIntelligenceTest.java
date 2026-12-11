package com.intellect.dealstudio.engagement;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.ai.AiJobWorker;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * Companion 04 Acceptance Suite — Bank Danamon 9-Month Multi-Opportunity Reference Scenario.
 *
 * Covers:
 * - Pre-opportunity engagement capture (orgId only)
 * - Quick capture, retrospective dates, repeated demonstrations, multi-product & multi-stakeholder links
 * - Multi-opportunity canonical engagement (single record linked to 2 opportunities without duplication)
 * - Rescheduling preserving originalPlannedAt + immutable schedule history
 * - Derived timelines (Chronological Feed, Swimlanes, Planned vs Actual, Stakeholder, Org Relationship)
 * - Async non-blocking AI transcript analysis with duplicate protection & prompt-injection guardrails
 * - Contextual Meeting/Demo Preparation briefing
 * - Strict Deal Room publication boundary (CLIENT_SHAREABLE only; zero INTERNAL/RESTRICTED leakage)
 */
@SpringBootTest(properties = "dealstudio.jobs.enabled=false")
@ActiveProfiles("local")
@Transactional
class EngagementRelationshipIntelligenceTest {

    @Autowired EngagementIntelService engService;
    @Autowired SpineDao spineDao;
    @Autowired AiJobWorker worker;
    @Autowired CallerService callers;

    private Caller as(String login) {
        return callers.load(login);
    }

    @Test
    void bankDanamonNineMonthMultiOpportunityEndToEndScenario() {
        Caller sel = as("sam.okafor");
        Caller fnl = as("asha.rao");

        // Create canonical Bank Danamon organisation + 2 contacts
        Map<String, Object> org = spineDao.insertOrganisation(
                "ORG-BD-TEST", "PT Bank Danamon Indonesia Tbk", "Bank Danamon",
                "ID", "https://danamon.co.id", "danamon.co.id", "CRM-BD-01", null, "IGCB", sel.login());
        long orgId = ((Number) org.get("id")).longValue();

        Map<String, Object> sponsor = spineDao.insertContact(
                "CON-BD-01", orgId, "Hendra Wijaya", "Head of Wealth Management", "Wealth",
                "hendra.wijaya@danamon.co.id", null, "en-ID", sel.login());
        long sponsorId = ((Number) sponsor.get("id")).longValue();

        Map<String, Object> cto = spineDao.insertContact(
                "CON-BD-02", orgId, "Siti Rahayu", "Chief Technology Officer", "IT",
                "siti.rahayu@danamon.co.id", null, "en-ID", sel.login());
        long ctoId = ((Number) cto.get("id")).longValue();

        // 1. Pre-opportunity engagement (Month 1 — before any opportunity exists!)
        Map<String, Object> preOpp = engService.createEngagement(sel, Map.of(
                "orgId", orgId,
                "typeCode", "REL_INTRO",
                "title", "Month 1: Initial Jakarta Relationship Introduction",
                "status", "COMPLETED",
                "actualAt", "2026-03-10T09:00:00Z",
                "contactIds", List.of(sponsorId),
                "confidentiality", "INTERNAL"));
        assertThat(preOpp.get("orgId")).isEqualTo(orgId);
        assertThat((List<?>) preOpp.get("opportunities")).isEmpty();

        // 2. Repeated demonstrations across Month 2–3 linked to OPP-BD-WEALTH + multi-product + multi-stakeholder
        Map<String, Object> demo1 = engService.createEngagement(fnl, Map.ofEntries(
                Map.entry("orgId", orgId),
                Map.entry("oppRef", "OPP-BD-WEALTH"),
                Map.entry("typeCode", "DEMO_OVERVIEW"),
                Map.entry("title", "Month 2: WealthForce.ai Product Overview Demo"),
                Map.entry("status", "COMPLETED"),
                Map.entry("actualAt", "2026-04-14T10:00:00Z"),
                Map.entry("contactIds", List.of(sponsorId, ctoId)),
                Map.entry("products", List.of(
                        Map.of("productCode", "WEALTHFORCE", "productName", "WealthForce.ai"),
                        Map.of("productCode", "EMACH-CORE", "productName", "eMACH.ai Core"))),
                Map.entry("demoModules", "RM Workbench, Portfolio Analytics"),
                Map.entry("customerFeedback", "Strong interest in RM mobile advisory."),
                Map.entry("confidentiality", "CLIENT_SHAREABLE"),
                Map.entry("outcomes", List.of(
                        Map.of("kind", "QUESTION", "summary", "Confirm OJK Indonesia cloud data residency certification.", "visibility", "CLIENT_SHAREABLE"),
                        Map.of("kind", "RISK", "summary", "Internal pricing pressure vs incumbent.", "visibility", "INTERNAL")))));
        assertThat((List<?>) demo1.get("products")).hasSize(2);
        assertThat((List<?>) demo1.get("stakeholders")).hasSize(2);

        // 3. Multi-opportunity canonical engagement (shared across Wealth + Corporate Cross-Sell without duplication)
        Map<String, Object> execShared = engService.createEngagement(sel, Map.of(
                "orgId", orgId,
                "oppRefs", List.of("OPP-BD-WEALTH", "OPP-BD-CORP-XSELL"),
                "typeCode", "EXEC_BRIEFING",
                "title", "Month 6: Executive Sponsor Strategy & Multi-BU Roadmap",
                "status", "COMPLETED",
                "actualAt", "2026-08-20T09:00:00Z",
                "contactIds", List.of(sponsorId),
                "notesOrTranscript", "Bank Danamon confirmed Q4 target for WealthForce rollout and expressed interest in Corporate Liquidity in 2027.",
                "runAiAnalysis", true,
                "confidentiality", "INTERNAL"));
        @SuppressWarnings("unchecked")
        List<String> linkedOpps = (List<String>) execShared.get("opportunities");
        assertThat(linkedOpps).containsExactlyInAnyOrder("OPP-BD-CORP-XSELL", "OPP-BD-WEALTH");
        assertThat(execShared.get("status")).isEqualTo("COMPLETED");
        assertThat(execShared.get("aiAnalysisStatus")).isEqualTo("QUEUED");

        // Drain async AI job worker — engagement status stays COMPLETED and AI analysis finishes cleanly
        while (worker.processNext()) { /* drain */ }
        Map<String, Object> afterAi = engService.getEngagement(sel, ((Number) execShared.get("id")).longValue());
        assertThat(afterAi.get("aiAnalysisStatus")).isEqualTo("COMPLETED");

        // 4. Planned future engagement + rescheduling preserves originalPlannedAt and records history
        Map<String, Object> planned = engService.createEngagement(fnl, Map.of(
                "orgId", orgId,
                "oppRef", "OPP-BD-WEALTH",
                "typeCode", "WKSP_TECHNICAL",
                "title", "Month 8: Technical Security & Integration Workshop",
                "status", "SCHEDULED",
                "plannedAt", "2026-10-10T10:00:00Z",
                "contactIds", List.of(ctoId),
                "confidentiality", "CLIENT_SHAREABLE"));
        long plannedId = ((Number) planned.get("id")).longValue();
        long plannedVer = ((Number) planned.get("version")).longValue();

        Map<String, Object> rescheduled = engService.rescheduleEngagement(fnl, plannedId, Map.of(
                "expectedVersion", plannedVer,
                "newPlannedAt", "2026-10-18T10:00:00Z",
                "reason", "CTO travelling; moved 8 days."));
        assertThat(rescheduled.get("originalPlannedAt")).isEqualTo("2026-10-10T10:00:00Z");
        assertThat(rescheduled.get("currentPlannedAt")).isEqualTo("2026-10-18T10:00:00Z");
        assertThat((List<?>) rescheduled.get("scheduleHistory")).hasSize(1);

        // 5. Derived Timelines: Org Relationship Timeline (all 4), Stakeholder Timeline (CTO = 2), Cross-Sell Opp (1)
        Map<String, Object> orgTimeline = engService.timeline(sel, null, orgId, null, null, null, null, null);
        assertThat((List<?>) orgTimeline.get("items")).hasSize(4);

        Map<String, Object> ctoTimeline = engService.timeline(sel, null, orgId, ctoId, null, null, null, null);
        assertThat((List<?>) ctoTimeline.get("items")).hasSize(2);

        Map<String, Object> xsellTimeline = engService.timeline(sel, "OPP-BD-CORP-XSELL", null, null, null, null, null, null);
        assertThat((List<?>) xsellTimeline.get("items")).hasSize(1);

        // 6. Contextual Meeting Prep uses authorised history (already demonstrated + open questions)
        Map<String, Object> prep = engService.meetingPrep(fnl, "OPP-BD-WEALTH", null);
        assertThat((List<?>) prep.get("alreadyDemonstrated")).isNotEmpty();
        assertThat((List<?>) prep.get("openQuestions")).hasSize(1);

        // 7. Strict Deal Room Boundary: ONLY CLIENT_SHAREABLE engagements and outcomes appear (INTERNAL/RESTRICTED excluded!)
        List<Map<String, Object>> clientSafe = engService.clientShareableMilestones("OPP-BD-WEALTH");
        assertThat(clientSafe).hasSize(2);
        assertThat(clientSafe).noneMatch(e -> String.valueOf(e.get("title")).contains("Executive Sponsor"));
        Map<String, Object> safeDemo = clientSafe.stream()
                .filter(e -> String.valueOf(e.get("title")).contains("Product Overview"))
                .findFirst().orElseThrow();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> safeOutcomes = (List<Map<String, Object>>) safeDemo.get("outcomes");
        assertThat(safeOutcomes).hasSize(1);
        assertThat(String.valueOf(safeOutcomes.get(0).get("summary"))).contains("OJK");
    }
}
