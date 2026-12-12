package com.intellect.dealstudio.ai.usecase;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.BiFunction;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.ai.AiJobDao;
import com.intellect.dealstudio.ai.AiJobService;
import com.intellect.dealstudio.ai.AiJobWorker;
import com.intellect.dealstudio.ai.usecase.RfpImportFixture.Row;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.MaskingPolicy;
import com.intellect.dealstudio.ai.usecase.provider.UseCaseModelProvider;
import com.intellect.dealstudio.ai.usecase.rfp.A07FixtureStrategy;
import com.intellect.dealstudio.ai.usecase.rfp.RfpCandidateDao;
import com.intellect.dealstudio.iam.CallerService;

/**
 * AI use-case framework guardrails with a stub EXTERNAL provider (AI use-case framework, 11-Dec-2026).
 * A07 is routed to the stub by config ({@code dealstudio.ai.usecases.A07.provider=TEST_STUB}); the stub records
 * every request and never touches the network.
 *  - masking: the org name, contact name and contact e-mail never reach the provider (nor the stored pack) and
 *    are restored in the stored result (spec v0.2 BR-08);
 *  - schema-invalid output: one retry, then FAILED SCHEMA_INVALID with a FAILED_OUTPUT review and no writes;
 *    an invalid first answer followed by a valid one succeeds on the retry (spec 6.2);
 *  - NOT_ALLOWED never reaches the external provider (spec 6.4 Fallback / POLICY_BLOCK).
 */
@SpringBootTest(properties = {"dealstudio.jobs.enabled=false", "dealstudio.ai.usecases.A07.provider=TEST_STUB"})
@ActiveProfiles("local")
@Transactional
@Import(AiUseCaseProviderGuardrailsTest.StubConfig.class)
class AiUseCaseProviderGuardrailsTest {

    /** Programmable external provider: records requests; answers through {@link #responder}. */
    static class StubExternalProvider implements UseCaseModelProvider {
        final List<ProviderRequest> requests = new ArrayList<>();
        BiFunction<ProviderRequest, Integer, String> responder;

        @Override public String code() { return "TEST_STUB"; }
        @Override public boolean external() { return true; }
        @Override public Availability availability() { return Availability.AVAILABLE; }
        @Override public ExecutionMode mode() { return ExecutionMode.LIVE_MODEL; }

        @Override
        public ProviderResponse generate(ProviderRequest request) {
            requests.add(request);
            return new ProviderResponse(responder.apply(request, requests.size()), "stub-model", ExecutionMode.LIVE_MODEL, 100, 50);
        }
    }

    @TestConfiguration
    static class StubConfig {
        @Bean
        StubExternalProvider testStubProvider() {
            return new StubExternalProvider();
        }
    }

    @Autowired StubExternalProvider stub;
    @Autowired A07FixtureStrategy a07Rules;
    @Autowired UseCaseRegistry registry;
    @Autowired UseCaseRunner runner;
    @Autowired UseCaseScopeResolver resolver;
    @Autowired UseCaseRunDao runDao;
    @Autowired RfpCandidateDao candidateDao;
    @Autowired AiJobService jobs;
    @Autowired AiJobWorker worker;
    @Autowired AiJobDao jobDao;
    @Autowired CallerService callers;
    @Autowired JdbcClient jdbc;
    @Autowired ObjectMapper json;

    private static final String ORG = "Ashcombe & Hale Private Bank";
    private static final String EMAIL = "jonathan.reeve@ashcombehale.example";
    private static final String PERSON = "Jonathan Reeve";

    @BeforeEach
    void reset() {
        stub.requests.clear();
        // Default: behave like a well-formed model by applying the A07 rules to the masked context it was sent.
        stub.responder = (req, n) -> {
            try {
                var out = (com.fasterxml.jackson.databind.node.ObjectNode) a07Rules.generate(req.definition(), req.maskedContext());
                // Echo a pseudonym from the prompt in a rationale, as a model would, to prove unmasking.
                var m = java.util.regex.Pattern.compile("\\[\\[ORG_\\d+]]").matcher(req.userPrompt());
                if (m.find()) {
                    var first = (com.fasterxml.jackson.databind.node.ObjectNode) out.get("candidates").get(0);
                    first.put("rationale", first.get("rationale").asText() + " Client: " + m.group() + ".");
                }
                return json.writeValueAsString(out);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        };
        RfpImportFixture.insertImport(jdbc, "Ashcombe & Hale Private Bank RFP.xlsx", "Requirements", List.of(
                new Row("SEC-01", "Security", "Must",
                        "Ashcombe & Hale Private Bank requires SSO; escalations go to " + PERSON + " (" + EMAIL + ", +44 20 7946 0958).", "7")));
    }

    private UseCaseScope newScope(String idem) {
        Map<String, Object> job = jobs.submitJob(callers.load("sam.okafor"), Map.of(
                "jobType", "RFP_EXTRACTION", "scopeType", "OPPORTUNITY",
                "scopeRef", "OPP-2027-014", "oppRef", "OPP-2027-014"), idem);
        return resolver.fromJob(jobDao.findById(((Number) job.get("id")).longValue()).orElseThrow());
    }

    @Test
    void maskingKeepsIdentityOutOfTheOutboundPromptAndRestoresItInTheStoredResult() {
        UseCaseRunResult r = runner.run("A07", newScope("guard-mask"), "sam.okafor");

        assertThat(r.status()).isEqualTo("SUCCEEDED");
        assertThat(r.mode()).isEqualTo(ExecutionMode.LIVE_MODEL);
        assertThat(r.providerCode()).isEqualTo("TEST_STUB");
        assertThat(stub.requests).hasSize(1);
        String outbound = stub.requests.get(0).userPrompt() + stub.requests.get(0).maskedContext();
        assertThat(outbound).doesNotContain(ORG).doesNotContain(EMAIL).doesNotContain(PERSON)
                .doesNotContain("ashcombehale").doesNotContain("7946")
                .contains("[[ORG_").contains("[[EMAIL_").contains("[[PERSON_").contains("[[PHONE_");

        Map<String, Object> pack = runDao.packForRun(r.runId());
        assertThat((String) pack.get("maskedPrompt")).doesNotContain(ORG).doesNotContain(EMAIL).doesNotContain(PERSON);
        assertThat(((Number) pack.get("pseudonymCount")).intValue()).isPositive();

        String stored = (String) runDao.run(r.runId()).get("resultJson");
        assertThat(stored).contains(ORG).contains(EMAIL).contains(PERSON).doesNotContain("[[ORG_").doesNotContain("[[EMAIL_");
        Map<String, Object> cand = candidateDao.forRun(r.runId()).get(0);
        assertThat((String) cand.get("rawText")).contains(ORG).contains(EMAIL);
        assertThat((String) cand.get("rationale")).contains("Client: " + ORG.substring(0, 8)).doesNotContain("[[");
        assertThat(cand.get("executionMode")).isEqualTo("LIVE_MODEL");
    }

    @Test
    void schemaInvalidOutputIsRetriedOnceThenFailsWithAReviewTaskAndNoWrites() {
        stub.responder = (req, n) -> "{\"candidates\":\"not-an-array\"}";
        UseCaseScope scope = newScope("guard-invalid");
        UseCaseRunResult r = runner.run("A07", scope, "sam.okafor");

        assertThat(r.status()).isEqualTo("FAILED");
        assertThat(r.errorCode()).isEqualTo("SCHEMA_INVALID");
        assertThat(r.attempts()).isEqualTo(2);
        assertThat(stub.requests).hasSize(2);
        assertThat(stub.requests.get(1).previousErrors()).contains("$.candidates");
        assertThat(candidateDao.forRun(r.runId())).isEmpty();
        assertThat(runDao.reviewsForRun(r.runId())).singleElement()
                .satisfies(v -> assertThat(v.get("kind")).isEqualTo("FAILED_OUTPUT"));
        assertThat(runDao.run(r.runId()).get("status")).isEqualTo("FAILED");
    }

    @Test
    void invalidFirstAnswerThenValidRetrySucceeds() {
        var valid = stub.responder;
        stub.responder = (req, n) -> n == 1 ? "not json at all" : valid.apply(req, n);
        UseCaseRunResult r = runner.run("A07", newScope("guard-retry"), "sam.okafor");
        assertThat(r.status()).isEqualTo("SUCCEEDED");
        assertThat(r.attempts()).isEqualTo(2);
        assertThat(candidateDao.forRun(r.runId())).hasSize(1);
    }

    @Test
    void sourceRefsMustExistInThePack() {
        stub.responder = (req, n) -> "{\"candidates\":[{\"source_ref\":\"RFP_ROWS#999\",\"requirement_code\":null,"
                + "\"raw_text\":\"x\",\"extraction_status\":\"EXTRACTED\",\"category_ids\":[\"FUNCTIONAL\"],"
                + "\"product_ids\":[],\"suggested_owner_role\":\"FNL\",\"is_compound\":false,\"rationale\":\"r\","
                + "\"review_status\":\"PROPOSED\"}],\"warnings\":[]}";
        UseCaseRunResult r = runner.run("A07", newScope("guard-ref"), "sam.okafor");
        assertThat(r.status()).isEqualTo("FAILED");
        assertThat(r.errorMessage()).contains("unknown context item 'RFP_ROWS#999'");
    }

    @Test
    void notAllowedNeverReachesTheExternalProvider() {
        UseCaseDefinition restricted = registry.find("A07").orElseThrow().withMaskingPolicy(MaskingPolicy.NOT_ALLOWED);
        UseCaseRunResult r = runner.run(restricted, newScope("guard-notallowed"), "sam.okafor");

        assertThat(stub.requests).isEmpty();
        assertThat(r.status()).isEqualTo("SUCCEEDED");
        assertThat(r.providerCode()).isEqualTo("FIXTURE");
        assertThat(r.mode()).isEqualTo(ExecutionMode.DETERMINISTIC_FIXTURE);
        assertThat(r.routeReason()).startsWith("POLICY_BLOCK");
        assertThat((String) runDao.packForRun(r.runId()).get("routeReason")).startsWith("POLICY_BLOCK");
    }

    @Test
    void jobThroughTheWorkerUsesTheConfiguredProvider() {
        Map<String, Object> job = jobs.submitJob(callers.load("sam.okafor"), Map.of(
                "jobType", "RFP_EXTRACTION", "scopeType", "OPPORTUNITY",
                "scopeRef", "OPP-2027-014", "oppRef", "OPP-2027-014"), "guard-worker");
        while (worker.processNext()) { /* drain */ }
        Map<String, Object> done = jobDao.findById(((Number) job.get("id")).longValue()).orElseThrow();
        assertThat(done.get("status")).isEqualTo("COMPLETED");
        assertThat(stub.requests).hasSize(1);
    }
}
