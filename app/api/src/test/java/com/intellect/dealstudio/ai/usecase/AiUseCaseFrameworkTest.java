package com.intellect.dealstudio.ai.usecase;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.intellect.dealstudio.ai.AiJobDao;
import com.intellect.dealstudio.ai.AiJobService;
import com.intellect.dealstudio.ai.AiJobWorker;
import com.intellect.dealstudio.ai.usecase.RfpImportFixture.Row;
import com.intellect.dealstudio.ai.usecase.rfp.RfpCandidateDao;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;

/**
 * AI use-case framework acceptance (11-Dec-2026), fixture provider (no AI key configured):
 *  - the registry loads every definition and refuses a bad one (fail fast);
 *  - A07 end to end through the durable job: actual imported rows are classified, outputs land as candidates with
 *    provenance to DS_BID_IMPORT_ROW, labelled DETERMINISTIC_FIXTURE, and two different RFP inputs give two
 *    different outputs; the old fixed fake requirement (REQ-SEC-01) is gone;
 *  - a missing RFP fails visibly with SOURCE_UNAVAILABLE and invents nothing;
 *  - V260 migrated on H2;
 *  - the ADM-only definition endpoint.
 */
@SpringBootTest(properties = "dealstudio.jobs.enabled=false")
@ActiveProfiles("local")
@Transactional
class AiUseCaseFrameworkTest {

    @Autowired UseCaseRegistry registry;
    @Autowired UseCaseQueryService query;
    @Autowired AiJobService jobs;
    @Autowired AiJobWorker worker;
    @Autowired AiJobDao jobDao;
    @Autowired UseCaseRunDao runDao;
    @Autowired RfpCandidateDao candidateDao;
    @Autowired CallerService callers;
    @Autowired JdbcClient jdbc;
    @Autowired ObjectMapper json;
    @Autowired UseCaseRunner runner;
    @Autowired UseCaseScopeResolver resolver;

    private Caller as(String login) {
        return callers.load(login);
    }

    private void drain() {
        while (worker.processNext()) { /* drain */ }
    }

    private Map<String, Object> runA07(String idem) {
        Map<String, Object> job = jobs.submitJob(as("sam.okafor"), Map.of(
                "jobType", "RFP_EXTRACTION", "scopeType", "OPPORTUNITY",
                "scopeRef", "OPP-2027-014", "oppRef", "OPP-2027-014"), idem);
        drain();
        return jobDao.findById(((Number) job.get("id")).longValue()).orElseThrow();
    }

    @Test
    void registryLoadsAllDefinitionsAndRefusesABadOne() {
        assertThat(registry.all()).isNotEmpty();
        assertThat(registry.find("A07")).isPresent();
        assertThat(registry.forJobType("RFP_EXTRACTION")).get().extracting(UseCaseDefinition::code).isEqualTo("A07");
        registry.all().forEach(d -> {
            assertThat(d.version()).isNotBlank();
            assertThat(d.specRef()).isNotBlank();
            assertThat(d.contextRecipe()).isNotEmpty();
            assertThat(d.outputSchema().path("type").asText()).isEqualTo("object");
        });

        ObjectNode bad = json.createObjectNode();
        bad.put("code", "A99");
        bad.put("version", "1");
        bad.put("jobType", "X");
        bad.putArray("contextRecipe").addObject().put("source", "NO_SUCH_SOURCE").put("limit", 1);
        assertThatThrownBy(() -> registry.parse(bad, "A99.json"))
                .isInstanceOf(UseCaseRegistry.InvalidDefinitionException.class)
                .hasMessageContaining("unknown context source 'NO_SUCH_SOURCE'")
                .hasMessageContaining("missing instructions")
                .hasMessageContaining("outputSchema")
                .hasMessageContaining("no OutputHandler bean for A99");
    }

    @Test
    void a07ClassifiesTheActualRowsWithProvenanceAndDifferentInputsGiveDifferentOutputs() {
        long firstImport = RfpImportFixture.insertImport(jdbc, "Danamon_RFP_v1.xlsx", "Requirements", List.of(
                new Row("SEC-01", "Security", "Must", "Users shall sign in through the bank's SSO and every change shall be written to an audit trail.", "12"),
                new Row("LEG-01", "Contract", "Must", "The supplier shall accept the bank's limitation of liability and governing law.", "13"),
                new Row(null, null, null, "Section 4: Notes to bidders", "14"),
                new Row("NFR-01", "Sizing", "Must", "End-of-day processing shall complete within 2 hours at peak volume.", "15,16")));

        Map<String, Object> job1 = runA07("uc-a07-first");
        assertThat(job1.get("status")).isEqualTo("COMPLETED");
        long job1Id = ((Number) job1.get("id")).longValue();

        List<Map<String, Object>> runs1 = runDao.runsForJob(job1Id);
        assertThat(runs1).hasSize(1);
        Map<String, Object> run1 = runs1.get(0);
        assertThat(run1.get("status")).isEqualTo("SUCCEEDED");
        assertThat(run1.get("executionMode")).isEqualTo("DETERMINISTIC_FIXTURE");
        assertThat(run1.get("providerCode")).isEqualTo("FIXTURE");
        long run1Id = ((Number) run1.get("id")).longValue();
        Map<String, Object> pack1 = runDao.packForRun(run1Id);
        assertThat((String) pack1.get("itemRefsJson")).contains("DS_BID_IMPORT_ROW:" + RfpImportFixture.importRowId(jdbc, firstImport, "SEC-01"));
        assertThat(((Number) pack1.get("tokenEstimate")).intValue()).isPositive();
        assertThat(runDao.reviewsForRun(run1Id)).anySatisfy(r -> assertThat(r.get("kind")).isEqualTo("RESULT_REVIEW"));

        List<Map<String, Object>> c1 = candidateDao.forRun(run1Id);
        assertThat(c1).hasSize(4);
        Map<String, Object> sec = byCode(c1, "SEC-01");
        assertThat(sec.get("importRowId")).isEqualTo(RfpImportFixture.importRowId(jdbc, firstImport, "SEC-01"));
        assertThat((String) sec.get("sourceLocator")).isEqualTo("Danamon_RFP_v1.xlsx / Requirements / row 12");
        assertThat(cats(sec, "categories")).contains("SECURITY", "REGULATORY"); // spec AI-19 SSO + audit
        assertThat(sec.get("compound")).isEqualTo(true);
        assertThat(sec.get("executionMode")).isEqualTo("DETERMINISTIC_FIXTURE");
        Map<String, Object> leg = byCode(c1, "LEG-01");
        assertThat(cats(leg, "categories")).contains("LEGAL");
        assertThat(leg.get("suggestedOwnerRole")).isEqualTo("LEG");
        Map<String, Object> nfr = byCode(c1, "NFR-01");
        assertThat(cats(nfr, "categories")).contains("NON_FUNCTIONAL");
        assertThat((String) nfr.get("sourceLocator")).endsWith("row 15,16");
        Map<String, Object> heading = c1.stream().filter(c -> c.get("requirementCode") == null).findFirst().orElseThrow();
        assertThat(heading.get("extractionStatus")).isEqualTo("NOT_A_REQUIREMENT");
        assertThat(heading.get("reviewStatus")).isEqualTo("TRIAGE");
        // Single product in scope (EMACH_WEALTH) is suggested; never an invented one.
        assertThat(cats(sec, "products")).containsExactly("EMACH_WEALTH");

        // The fixed fake requirement of the old A07 path is gone.
        Integer fake = jdbc.sql("SELECT COUNT(*) FROM DS_AI_RFP_FITMENT WHERE JOB_ID = :j")
                .param("j", job1Id).query(Integer.class).single();
        assertThat(fake).isZero();

        // A different RFP gives a different result.
        RfpImportFixture.insertImport(jdbc, "Danamon_RFP_v2.xlsx", "Commercial", List.of(
                new Row("COM-01", "Pricing", "Must", "Pricing shall be quoted as an annual licence fee in USD with payment terms.", "4"),
                new Row("API-01", "Integration", "Should", "The platform must expose REST APIs for integration with the core banking system.", "5")));
        Map<String, Object> job2 = runA07("uc-a07-second");
        assertThat(job2.get("status")).isEqualTo("COMPLETED");
        long run2Id = ((Number) runDao.runsForJob(((Number) job2.get("id")).longValue()).get(0).get("id")).longValue();
        List<Map<String, Object>> c2 = candidateDao.forRun(run2Id);
        assertThat(c2).hasSize(2);
        assertThat(cats(byCode(c2, "COM-01"), "categories")).contains("COMMERCIAL");
        assertThat(cats(byCode(c2, "API-01"), "categories")).contains("TECHNICAL");
        assertThat(c2.stream().map(c -> c.get("rawText")).toList())
                .doesNotContainAnyElementsOf(c1.stream().map(c -> c.get("rawText")).toList());
        assertThat(runDao.run(run2Id).get("resultJson")).isNotEqualTo(runDao.run(run1Id).get("resultJson"));
    }

    @Test
    void a07RerunOnTheSameImportSupersedesInsteadOfDuplicating() {
        RfpImportFixture.insertImport(jdbc, "Danamon_RFP_v1.xlsx", "Requirements", List.of(
                new Row("F-01", "Onboarding", "Must", "Advisers shall onboard a client portfolio in one workflow.", "3")));
        runA07("uc-a07-rerun-1");
        runA07("uc-a07-rerun-2");
        long bidId = RfpImportFixture.bidId(jdbc);
        assertThat(candidateDao.list(bidId, null, false)).hasSize(1);
        assertThat(candidateDao.list(bidId, null, true)).hasSize(2)
                .anySatisfy(c -> assertThat(c.get("reviewStatus")).isEqualTo("SUPERSEDED"));
    }

    @Test
    void a07WithoutAnImportedRfpFailsVisiblyAndInventsNothing() {
        // The demo bid ships a committed import (V160); retire it inside this rolled-back test.
        jdbc.sql("UPDATE DS_BID_IMPORT SET STATUS = 'REPLACED' WHERE BID_ID = :b").param("b", RfpImportFixture.bidId(jdbc)).update();
        Map<String, Object> job = runA07("uc-a07-missing");
        assertThat(job.get("status")).isEqualTo("FAILED");
        assertThat(job.get("errorCode")).isEqualTo("SOURCE_UNAVAILABLE");
        long jobId = ((Number) job.get("id")).longValue();
        Map<String, Object> run = runDao.runsForJob(jobId).get(0);
        assertThat(run.get("executionMode")).isEqualTo("NOT_SENT");
        assertThat(jdbc.sql("SELECT COUNT(*) FROM DS_AI_RFP_FITMENT WHERE JOB_ID = :j").param("j", jobId)
                .query(Integer.class).single()).isZero();
        assertThat(jdbc.sql("SELECT COUNT(*) FROM DS_AI_RFP_CANDIDATE WHERE JOB_ID = :j").param("j", jobId)
                .query(Integer.class).single()).isZero();
    }

    /**
     * 12-Dec-2026: budget.maxInputTokens is a hard cap. Rows that do not fit are not sent; the run is PARTIAL, says
     * how many were left out, and the review task carries that count (spec AI-18 "no silent omission", BR-07).
     */
    @Test
    void inputTokenBudgetLeavesRowsOutVisiblyAsAPartialRun() {
        String filler = " The platform shall record the full history of every adviser action for later review.".repeat(4);
        RfpImportFixture.insertImport(jdbc, "Danamon_RFP_budget.xlsx", "Requirements", List.of(
                new Row("B-01", "Reporting", "Must", "Advisers shall see a daily portfolio report." + filler, "2"),
                new Row("B-02", "Reporting", "Must", "Advisers shall export statements." + filler, "3"),
                new Row("B-03", "Reporting", "Must", "Advisers shall schedule reports." + filler, "4")));
        UseCaseDefinition a07 = registry.find("A07").orElseThrow();
        int reserve = com.intellect.dealstudio.ai.usecase.context.ContextAssembler.estimateTokens(a07.instructions())
                + com.intellect.dealstudio.ai.usecase.context.ContextAssembler.estimateTokens(a07.outputSchema().toString());
        UseCaseDefinition tight = a07.withBudget(new UseCaseDefinition.Budget(reserve + 260, 4000, 2));

        Map<String, Object> job = jobs.submitJob(as("sam.okafor"), Map.of(
                "jobType", "RFP_EXTRACTION", "scopeType", "OPPORTUNITY",
                "scopeRef", "OPP-2027-014", "oppRef", "OPP-2027-014"), "uc-a07-budget");
        UseCaseScope scope = resolver.fromJob(jobDao.findById(((Number) job.get("id")).longValue()).orElseThrow());
        UseCaseRunResult r = runner.run(tight, scope, "sam.okafor");

        assertThat(r.status()).isEqualTo("PARTIAL");
        assertThat(r.created()).isBetween(1, 2);
        assertThat(r.warnings()).anySatisfy(w -> assertThat(w).contains("were not sent").contains("RFP_ROWS"));
        Map<String, Object> pack = runDao.packForRun(r.runId());
        assertThat(((Number) pack.get("omittedCount")).intValue()).isEqualTo(3 - r.created());
        assertThat(runDao.reviewsForRun(r.runId())).anySatisfy(v -> assertThat((String) v.get("summary")).contains("not processed (budget)"));
    }

    @Test
    void v260MigratedOnH2() {
        Integer applied = jdbc.sql("SELECT COUNT(*) FROM \"flyway_schema_history\" WHERE \"version\" = '260' AND \"success\" = TRUE")
                .query(Integer.class).single();
        assertThat(applied).isEqualTo(1);
        for (String t : List.of("DS_AI_CONTEXT_PACK", "DS_AI_USECASE_RUN", "DS_AI_USECASE_REVIEW", "DS_AI_RFP_CANDIDATE")) {
            assertThat(jdbc.sql("SELECT COUNT(*) FROM " + t).query(Integer.class).single()).isNotNull();
        }
        // No column can hold a masking map (BR-08).
        Integer mapCols = jdbc.sql("""
                SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
                 WHERE TABLE_NAME IN ('DS_AI_CONTEXT_PACK','DS_AI_USECASE_RUN') AND COLUMN_NAME LIKE '%MAP%'""")
                .query(Integer.class).single();
        assertThat(mapCols).isZero();
    }

    @Test
    void definitionsEndpointIsAdminOnly() {
        Map<String, Object> list = query.listDefinitions(as("casey.morgan"));
        assertThat((List<?>) list.get("items")).isNotEmpty();
        assertThat(query.definition(as("casey.morgan"), "A07").get("executionMode")).isEqualTo("DETERMINISTIC_FIXTURE");
        assertThatThrownBy(() -> query.listDefinitions(as("sam.okafor"))).isInstanceOf(ApiException.class);
    }

    @SuppressWarnings("unchecked")
    private static List<String> cats(Map<String, Object> row, String field) {
        return (List<String>) row.get(field);
    }

    private static Map<String, Object> byCode(List<Map<String, Object>> rows, String code) {
        return rows.stream().filter(r -> code.equals(r.get("requirementCode"))).findFirst().orElseThrow();
    }
}
