package com.intellect.dealstudio.ai.usecase;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.ai.AiJobDao;
import com.intellect.dealstudio.ai.AiJobService;
import com.intellect.dealstudio.ai.AiJobWorker;
import com.intellect.dealstudio.ai.AiWorkflowArtifactsService;
import com.intellect.dealstudio.ai.usecase.context.ContextAssembler;
import com.intellect.dealstudio.ai.usecase.research.A04OutputHandler;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.CallerService;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * Research use cases A01-A06 and A10 on the AI use-case framework (research wave, 12-Dec-2026), fixture provider
 * (no AI key, no connectors). Requirement source: Digital Experts spec v0.2 DE-01 AI-01/03/04/05/06, DE-02 AI-10,
 * DE-03 AI-15/16. For every use case:
 *   - the registry serves the job type, and the definition's example passes its own output schema;
 *   - the job runs end to end, labelled DETERMINISTIC_FIXTURE, with a RESULT_REVIEW task (human review required);
 *   - the outbound (masked) prompt carries no client name or person name, and the stored output has them back (BR-08);
 *   - two different opportunities give two different outputs (fixtures are computed, never constant);
 *   - outputs land as proposals with provenance: SUGGESTED facts with evidence spans + PENDING review tasks
 *     (A01, A02, A04), or INTERNAL DRAFT artifacts with citations (A03, A05, A06, A10).
 * Plus the use-case-specific rules: A04 never confirms authority (even when an output claims it), A06 stays internal
 * and shows unsupported claims as unknown, A10 labels unevidenced themes as hypotheses, a missing required source
 * fails visibly, and a re-run supersedes instead of duplicating.
 */
@SpringBootTest(properties = "dealstudio.jobs.enabled=false")
@ActiveProfiles("local")
@Transactional
class AiResearchUseCasesTest {

    static final Map<String, String> JOB_TYPES = Map.of(
            "A01", "PROSPECT_RESEARCH", "A02", "STRATEGIC_PRIORITIES", "A03", "TECH_LANDSCAPE", "A04", "STAKEHOLDER_MAP",
            "A05", "REGULATORY_BRIEF", "A06", "COMPETITIVE_INTEL", "A10", "STRATEGY_BRIEF");
    static final List<String> FACT_UCS = List.of("A01", "A02", "A04");
    static final Map<String, String> ARTIFACT_KIND = Map.of(
            "A03", "TECH_LANDSCAPE", "A05", "REGULATORY_BRIEF", "A06", "COMPETITIVE_BATTLECARD", "A10", "WIN_STRATEGY");

    @Autowired UseCaseRegistry registry;
    @Autowired OutputSchemaValidator validator;
    @Autowired AiJobService jobs;
    @Autowired AiJobWorker worker;
    @Autowired AiJobDao jobDao;
    @Autowired UseCaseRunDao runDao;
    @Autowired UseCaseScopeResolver resolver;
    @Autowired ContextAssembler assembler;
    @Autowired A04OutputHandler a04Handler;
    @Autowired AiWorkflowArtifactsService workflow;
    @Autowired SpineDao spine;
    @Autowired CallerService callers;
    @Autowired JdbcClient jdbc;
    @Autowired ObjectMapper json;

    private Caller as(String login) {
        return callers.load(login);
    }

    private Map<String, Object> run(String code, String oppRef, String idem, Map<String, Object> extra) {
        Map<String, Object> body = new HashMap<>(Map.of("jobType", JOB_TYPES.get(code), "scopeType", "OPPORTUNITY",
                "scopeRef", oppRef, "oppRef", oppRef));
        body.putAll(extra);
        Map<String, Object> job = jobs.submitJob(as("sam.okafor"), body, idem);
        while (worker.processNext()) { /* drain */ }
        return jobDao.findById(((Number) job.get("id")).longValue()).orElseThrow();
    }

    private static long id(Map<String, Object> m) {
        return ((Number) m.get("id")).longValue();
    }

    private Map<String, Object> onlyRun(Map<String, Object> job) {
        List<Map<String, Object>> runs = runDao.runsForJob(id(job));
        assertThat(runs).hasSize(1);
        return runs.get(0);
    }

    /** Gives OPP-2027-019 (Meridian, CH) a stakeholder and a verified fact so every use case has input there too. */
    private void enrichMeridian() {
        long orgId = spine.opportunitySummary("OPP-2027-019").map(o -> ((Number) o.get("orgId")).longValue()).orElseThrow();
        // The fact below calls the firm by its short name, as real notes do. Short names are masked only when they are
        // recorded as organisation aliases (BR-08 dictionary), so the test records it the way an account team would.
        jdbc.sql("UPDATE DS_ORG_ORGANISATION SET ALIASES_JSON = '[\"Meridian\"]' WHERE ORG_ID = :o").param("o", orgId).update();
        Map<String, Object> c = spine.insertContact("CON-MW-T01", orgId, "Lukas Weber", "Chief Executive Officer", null,
                "lukas.weber@meridianwealth.example", null, "en-GB", "test");
        spine.insertStakeholder("OPP-2027-019", id(c), "DECISION_MAKER", "PROPOSED", null, null, null, null, "SALES", null, "test");
        jdbc.sql("""
                INSERT INTO DS_KNW_FACT (FACT_REF, ORG_ID, OPP_REF, CATEGORY, STATEMENT, FACT_KIND, SOURCE_REF, SOURCE_LOCATOR,
                                         STATUS, VISIBILITY, VERIFIED_BY, VERIFIED_AT, CREATED_BY)
                VALUES ('FCT-MW-T01', :o, 'OPP-2027-019', 'ARCHITECTURE',
                        'Meridian runs its existing core banking on Temenos T24 and plans a FINMA draft consultation response.',
                        'OBSERVED', 'Meridian IT strategy 2026', 'p. 4', 'VERIFIED', 'INTERNAL', 'asha.rao', SYSTIMESTAMP, 'test')""")
                .param("o", orgId).update();
    }

    // ------------------------------------------------------------------ registry and definitions

    @Test
    void registryServesEveryResearchJobTypeAndEachExampleMatchesItsSchema() {
        JOB_TYPES.forEach((code, jobType) -> {
            UseCaseDefinition d = registry.find(code).orElseThrow();
            assertThat(registry.forJobType(jobType)).get().extracting(UseCaseDefinition::code).isEqualTo(code);
            assertThat(d.specRef()).startsWith("Digital Experts spec v0.2");
            assertThat(d.maskingPolicy()).isEqualTo(UseCaseDefinition.MaskingPolicy.MASK);
            assertThat(d.reviewPolicy().humanReviewRequired()).isTrue();
            assertThat(d.budget().maxCallsPerJob()).isEqualTo(2);
            assertThat(d.examples()).isNotEmpty();
            d.examples().forEach(e -> assertThat(validator.validate(d.outputSchema(), e)).as(code + " example").isEmpty());
            assertThat(d.instructions()).doesNotContain("Ashcombe").doesNotContain("Meridian");
        });
    }

    // ------------------------------------------------------------------ end to end, masking, different inputs

    @Test
    void everyResearchUseCaseRunsEndToEndMaskedReviewedAndInputDependent() throws Exception {
        enrichMeridian();
        for (String code : JOB_TYPES.keySet()) {
            Map<String, Object> jobA = run(code, "OPP-2027-014", "res-" + code + "-a", Map.of());
            Map<String, Object> jobB = run(code, "OPP-2027-019", "res-" + code + "-b", Map.of());
            for (Map<String, Object> job : List.of(jobA, jobB)) {
                assertThat(job.get("status")).as(code + " job " + job.get("errorMessage")).isEqualTo("COMPLETED");
                Map<String, Object> r = onlyRun(job);
                assertThat(r.get("status")).as(code).isEqualTo("SUCCEEDED");
                assertThat(r.get("executionMode")).isEqualTo("DETERMINISTIC_FIXTURE");
                assertThat(runDao.reviewsForRun(id(r))).as(code).anySatisfy(v -> assertThat(v.get("kind")).isEqualTo("RESULT_REVIEW"));
                JsonNode out = json.readTree((String) r.get("resultJson"));
                assertThat(validator.validate(registry.find(code).orElseThrow().outputSchema(), out)).as(code).isEmpty();
            }
            Map<String, Object> runA = onlyRun(jobA);
            Map<String, Object> runB = onlyRun(jobB);
            // Computed from the context, never constant.
            assertThat(runA.get("resultJson")).as(code + " differs by input").isNotEqualTo(runB.get("resultJson"));

            // BR-08: client and person names never in the outbound prompt; pseudonyms used instead.
            String promptA = (String) runDao.packForRun(id(runA)).get("maskedPrompt");
            assertThat(promptA).as(code).doesNotContain("Ashcombe").doesNotContain("Jonathan Reeve").doesNotContain("Harriet Cole")
                    .doesNotContain("ashcombehale").contains("[[");
            String promptB = (String) runDao.packForRun(id(runB)).get("maskedPrompt");
            assertThat(promptB).as(code).doesNotContain("Meridian").doesNotContain("Lukas Weber");
            assertThat(((Number) runDao.packForRun(id(runA)).get("pseudonymCount")).intValue()).isPositive();

            if (FACT_UCS.contains(code)) {
                List<Map<String, Object>> facts = factsForJob(id(jobA));
                assertThat(facts).as(code + " facts").isNotEmpty().allSatisfy(f -> {
                    assertThat(f.get("STATUS")).isEqualTo("SUGGESTED");
                    assertThat(f.get("VISIBILITY")).isEqualTo("INTERNAL");
                    assertThat((String) f.get("SOURCE_REF")).startsWith("AI-UC:" + code + ":").endsWith(":DETERMINISTIC_FIXTURE");
                    assertThat(((Number) f.get("EVIDENCE")).intValue()).isPositive();
                    assertThat(f.get("TASK_STATUS")).isEqualTo("PENDING");
                });
                assertThat(((Number) jobA.get("reviewCount")).intValue()).isEqualTo(facts.size());
            } else {
                Map<String, Object> art = artifactForJob(id(jobA));
                assertThat(art.get("ARTIFACT_KIND")).isEqualTo(ARTIFACT_KIND.get(code));
                assertThat(art.get("APPROVAL_STATUS")).isEqualTo("DRAFT");
                assertThat(art.get("VISIBILITY")).isEqualTo("INTERNAL");
                assertThat((String) art.get("CONTENT_MD")).contains("Simulated AI draft").contains("### Unknown")
                        .contains("### Sources");
                assertThat((String) art.get("CITATIONS_JSON")).contains("\"mode\":\"DETERMINISTIC_FIXTURE\"");
                assertThat((String) artifactForJob(id(jobB)).get("CONTENT_MD")).isNotEqualTo(art.get("CONTENT_MD"));
            }
        }
    }

    // ------------------------------------------------------------------ use-case specific rules

    @Test
    void a01ProposesFindingsAndHypothesesFromTheRecordsAndNamesTheUnknowns() throws Exception {
        Map<String, Object> job = run("A01", "OPP-2027-014", "a01-content", Map.of());
        JsonNode out = json.readTree((String) onlyRun(job).get("resultJson"));
        assertThat(out.path("entity").path("legal_name").asText()).isEqualTo("Ashcombe & Hale Private Bank Ltd");
        assertThat(out.path("entity").path("identity_status").asText()).isEqualTo("INTERNAL_RECORD_ONLY");
        JsonNode h = out.path("opportunity_hypotheses").get(0);
        assertThat(h.path("product_ids").get(0).asText()).isEqualTo("EMACH_WEALTH");
        assertThat(h.path("priority").asText()).isEqualTo("HIGH");
        assertThat(out.path("unknowns").toString()).contains("Financials").contains("Official identity");
        assertThat(factsForJob(id(job))).anySatisfy(f -> assertThat(f.get("CATEGORY")).isEqualTo("OPPORTUNITY_HYPOTHESIS"));
        // The old templated sentence is gone.
        assertThat(factsForJob(id(job))).noneSatisfy(f -> assertThat((String) f.get("STATEMENT")).contains("Pursuit baseline verified"));
    }

    @Test
    void a02TurnsRecordedPainPointsIntoUndatedInferredPriorities() throws Exception {
        Map<String, Object> job = run("A02", "OPP-2027-014", "a02-content", Map.of());
        JsonNode out = json.readTree((String) onlyRun(job).get("resultJson"));
        String all = out.path("priorities").toString();
        assertThat(all).contains("suitability").contains("REGULATORY_COMPLIANCE").contains("PURSUIT_PROFILE#1");
        out.path("priorities").forEach(p -> {
            assertThat(p.path("observed_at").isNull()).isTrue();
            assertThat(p.path("claim_status").asText()).isNotEqualTo("CONFIRMED");
        });
        // isNotEmpty first: allSatisfy on an empty list passes vacuously and once hid a failed handler.
        assertThat(factsForJob(id(job))).isNotEmpty().allSatisfy(f -> {
            assertThat(f.get("CATEGORY")).isEqualTo("STRATEGY");
            assertThat(f.get("TASK_KIND")).isEqualTo("PRIORITY_INSIGHT");
        });
    }

    @Test
    void a04NeverConfirmsAuthorityAndLeavesStakeholderRecordsUntouched() throws Exception {
        enrichMeridian();
        Map<String, Object> before = spine.stakeholders("OPP-2027-019").get(0);
        Map<String, Object> job = run("A04", "OPP-2027-019", "a04-auth", Map.of());
        JsonNode m = json.readTree((String) onlyRun(job).get("resultJson")).path("members").get(0);
        // Recorded DECISION_MAKER is carried as a suggestion, but authority is only PROPOSED: unconfirmed.
        assertThat(m.path("suggested_roles").toString()).contains("DECISION_MAKER");
        assertThat(m.path("confirmation_state").asText()).isEqualTo("UNCONFIRMED");
        assertThat(m.path("missing_information").toString()).contains("purchase or budget authority");
        Map<String, Object> after = spine.stakeholders("OPP-2027-019").get(0);
        assertThat(after.get("authorityStatus")).isEqualTo(before.get("authorityStatus")).isEqualTo("PROPOSED");
        assertThat(after.get("version")).isEqualTo(before.get("version"));
        assertThat(after.get("pursuitRole")).isEqualTo("DECISION_MAKER");
        assertThat(factsForJob(id(job))).isNotEmpty().allSatisfy(f -> assertThat(f.get("TASK_KIND")).isEqualTo("STAKEHOLDER_CANDIDATE"))
                .anySatisfy(f -> assertThat((String) f.get("STATEMENT")).contains("Lukas Weber").contains("authority unconfirmed"));

        // A provider that over-claims (USER_CONFIRMED on an unconfirmed person) is overruled by the handler.
        Map<String, Object> j2 = jobs.submitJob(as("sam.okafor"), Map.of("jobType", "STAKEHOLDER_MAP",
                "scopeType", "OPPORTUNITY", "scopeRef", "OPP-2027-019", "oppRef", "OPP-2027-019"), "a04-overclaim");
        UseCaseScope scope = resolver.fromJob(jobDao.findById(id(j2)).orElseThrow());
        UseCaseDefinition def = registry.find("A04").orElseThrow();
        var pack = assembler.assemble(def, scope);
        JsonNode bad = json.readTree("""
                {"members":[{"source_ref":"STAKEHOLDERS#1","suggested_roles":["DECISION_MAKER"],"rationale":"CEO, so decides.",
                  "evidence_refs":["STAKEHOLDERS#1"],"confirmation_state":"USER_CONFIRMED","missing_information":[]}],
                 "coverage_gaps":[],"unknowns":[],"warnings":[]}""");
        OutputHandler.Result res = a04Handler.apply(new OutputHandler.RunContext(def, scope, pack, 0L, "UCR-TEST",
                ExecutionMode.LIVE_MODEL, "sam.okafor"), bad);
        assertThat(res.warnings()).anySatisfy(w -> assertThat(w).contains("kept UNCONFIRMED"));
        assertThat(res.summary()).contains("no authority was confirmed by AI");
        assertThat(spine.stakeholders("OPP-2027-019").get(0).get("authorityStatus")).isEqualTo("PROPOSED");
    }

    @Test
    void a06IsInternalOnlyShowsUnsupportedClaimsAsUnknownAndTakesUserNamedCompetitors() throws Exception {
        Map<String, Object> job = run("A06", "OPP-2027-014", "a06-internal", Map.of("competitors", List.of("Temenos", "Avaloq")));
        JsonNode out = json.readTree((String) onlyRun(job).get("resultJson"));
        assertThat(out.path("visibility").asText()).isEqualTo("INTERNAL_ONLY");
        // Avaloq comes from the pursuit record, Temenos from the user; Avaloq is not duplicated.
        assertThat(out.path("comparisons").findValuesAsText("competitor")).containsOnly("Avaloq", "Temenos");
        assertThat(out.path("comparisons")).allSatisfy(c -> {
            assertThat(c.path("verification_status").asText()).isEqualTo("UNKNOWN");
            assertThat(c.path("claim").asText()).startsWith("UNKNOWN:");
        });
        Map<String, Object> art = artifactForJob(id(job));
        assertThat((String) art.get("CONTENT_MD")).contains("INTERNAL ONLY").contains("not a competitor weakness");
        long artId = ((Number) art.get("ARTIFACT_ID")).longValue();
        Caller sel = as("sam.okafor");
        workflow.approveArtifact(sel, artId);
        assertThatThrownBy(() -> workflow.publishArtifact(sel, artId)).isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).code()).isEqualTo(ErrorCode.NO_PERMISSION);
    }

    @Test
    void a10LabelsUnevidencedThemesAsHypothesesAndNeverStatesAWinProbability() throws Exception {
        Map<String, Object> job = run("A10", "OPP-2027-014", "a10-themes", Map.of());
        JsonNode out = json.readTree((String) onlyRun(job).get("resultJson"));
        assertThat(out.path("themes")).isNotEmpty().allSatisfy(t -> {
            boolean evidenced = "EVIDENCED".equals(t.path("status").asText());
            assertThat(evidenced).isEqualTo(!t.path("priority_refs").isEmpty());
        });
        assertThat(out.path("themes").findValuesAsText("theme")).anySatisfy(t -> assertThat(t).contains("Avaloq"));
        assertThat(out.path("executive_brief").path("summary").asText()).doesNotContain("%").contains("No win probability");
        assertThat(out.path("executive_brief").path("confirmed_decision_makers").asInt()).isEqualTo(1);
        assertThat((String) artifactForJob(id(job)).get("CONTENT_MD")).contains("### Hypotheses").contains("Win themes backed by evidence");
    }

    @Test
    void a03AndA05SeparateConfirmedFromInferredAndFlagLegalReview() throws Exception {
        enrichMeridian();
        JsonNode a03 = json.readTree((String) onlyRun(run("A03", "OPP-2027-019", "a03-mw", Map.of())).get("resultJson"));
        JsonNode t24 = a03.path("systems").get(0);
        assertThat(t24.path("system_name").asText()).contains("Temenos");
        assertThat(t24.path("evidence_strength").asText()).isEqualTo("CONFIRMED");
        assertThat(t24.path("status").asText()).isEqualTo("CURRENT");
        assertThat(a03.path("integration_dependencies").get(0).path("product_id").asText()).isEqualTo("WEALTH_QUBE");

        JsonNode a05 = json.readTree((String) onlyRun(run("A05", "OPP-2027-019", "a05-mw", Map.of())).get("resultJson"));
        assertThat(a05.path("jurisdiction").path("country").asText()).isEqualTo("CH");
        JsonNode ob = a05.path("obligations").get(0);
        assertThat(ob.path("regulator").asText()).isEqualTo("FINMA");
        assertThat(ob.path("status").asText()).isEqualTo("PROPOSED"); // "draft consultation" is not an effective rule
        assertThat(ob.path("applicability").asText()).isEqualTo("UNRESOLVED");
        assertThat(ob.path("legal_review_required").asBoolean()).isTrue();

        JsonNode a05uk = json.readTree((String) onlyRun(run("A05", "OPP-2027-014", "a05-ah", Map.of())).get("resultJson"));
        assertThat(a05uk.path("obligations").toString()).contains("FCA COBS 6.1ZA").contains("\"status\":\"CURRENT\"");
    }

    // ------------------------------------------------------------------ failures and idempotency

    @Test
    void missingRequiredInputFailsVisiblyAndWritesNothing() {
        // OPP-2027-022 has no stakeholders and no named competitor (spec AI-10 contact_ids!, AI-15 competitor_ids!).
        for (String code : List.of("A04", "A06")) {
            Map<String, Object> job = run(code, "OPP-2027-022", "missing-" + code, Map.of());
            assertThat(job.get("status")).as(code).isEqualTo("FAILED");
            assertThat(job.get("errorCode")).as(code).isEqualTo("SOURCE_UNAVAILABLE");
            assertThat(onlyRun(job).get("executionMode")).isEqualTo("NOT_SENT");
            assertThat(factsForJob(id(job))).isEmpty();
            assertThat(jdbc.sql("SELECT COUNT(*) FROM DS_AI_DERIVED_ARTIFACT WHERE JOB_ID = :j").param("j", id(job))
                    .query(Integer.class).single()).isZero();
        }
    }

    @Test
    void reRunSupersedesOpenProposalsAndDraftsInsteadOfDuplicating() {
        Map<String, Object> first = run("A02", "OPP-2027-014", "rerun-a02-1", Map.of());
        int n = factsForJob(id(first)).size();
        assertThat(n).isPositive(); // a vacuous 0 == 0 would prove nothing
        Map<String, Object> second = run("A02", "OPP-2027-014", "rerun-a02-2", Map.of());
        assertThat(factsForJob(id(first))).hasSize(n).allSatisfy(f -> {
            assertThat(f.get("STATUS")).isEqualTo("SUPERSEDED");
            assertThat(f.get("TASK_STATUS")).isEqualTo("SUPERSEDED");
        });
        assertThat(factsForJob(id(second))).hasSize(n).allSatisfy(f -> assertThat(f.get("STATUS")).isEqualTo("SUGGESTED"));

        Map<String, Object> a1 = run("A03", "OPP-2027-014", "rerun-a03-1", Map.of());
        Map<String, Object> a2 = run("A03", "OPP-2027-014", "rerun-a03-2", Map.of());
        Map<String, Object> v1 = artifactForJob(id(a1));
        Map<String, Object> v2 = artifactForJob(id(a2));
        assertThat(v1.get("APPROVAL_STATUS")).isEqualTo("SUPERSEDED");
        assertThat(v2.get("APPROVAL_STATUS")).isEqualTo("DRAFT");
        assertThat(((Number) v2.get("VERSION_NO")).intValue()).isEqualTo(((Number) v1.get("VERSION_NO")).intValue() + 1);
    }

    // ------------------------------------------------------------------ helpers

    private List<Map<String, Object>> factsForJob(long jobId) {
        return jdbc.sql("""
                SELECT f.FACT_ID, f.CATEGORY, f.STATEMENT, f.STATUS, f.VISIBILITY, f.SOURCE_REF, f.FACT_KIND,
                       t.STATUS AS TASK_STATUS, t.TASK_KIND,
                       (SELECT COUNT(*) FROM DS_AI_CLAIM_EVIDENCE e WHERE e.FACT_ID = f.FACT_ID) AS EVIDENCE
                  FROM DS_AI_REVIEW_TASK t JOIN DS_KNW_FACT f ON f.FACT_ID = t.FACT_ID
                 WHERE t.JOB_ID = :j ORDER BY f.FACT_ID""").param("j", jobId).query().listOfRows();
    }

    private Map<String, Object> artifactForJob(long jobId) {
        return jdbc.sql("""
                SELECT ARTIFACT_ID, ARTIFACT_KIND, APPROVAL_STATUS, VISIBILITY, VERSION_NO, CONTENT_MD, CITATIONS_JSON
                  FROM DS_AI_DERIVED_ARTIFACT WHERE JOB_ID = :j""").param("j", jobId).query().singleRow();
    }
}
