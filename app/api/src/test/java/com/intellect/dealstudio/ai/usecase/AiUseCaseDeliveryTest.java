package com.intellect.dealstudio.ai.usecase;

import static org.assertj.core.api.Assertions.assertThat;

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
import com.intellect.dealstudio.ai.usecase.concierge.ConciergeUseCaseAdapter;
import com.intellect.dealstudio.ai.usecase.delivery.DeliveryOutputDao;
import com.intellect.dealstudio.iam.CallerService;

/**
 * Delivery use cases A08, A09, A11, A12, A13 and the Deal Room Concierge on the AI use-case framework
 * (branch feat/ai-usecases-delivery, 12-Dec-2026). Runs on the local H2 profile in deterministic fixture mode
 * (no provider configured, so AUTO routes to the internal fixture; nothing leaves the process).
 *
 * For each use case: two different inputs give two different outputs (the fixture is computed from context, never
 * constant); output passes the schema (a run only SUCCEEDS after validation); provenance and DETERMINISTIC_FIXTURE
 * mode are stored; the human review task is created where the spec requires it; masking keeps the client's name out
 * of the stored prompt. Plus: A09 refuses to run without A08 findings, A12 changes no engagement, and the
 * Concierge stays inside one room (PC-08).
 */
@SpringBootTest(properties = "dealstudio.jobs.enabled=false")
@ActiveProfiles("local")
@Transactional
class AiUseCaseDeliveryTest {

    private static final String OPP = "OPP-2027-014";
    private static final String ORG = "Ashcombe & Hale";

    @Autowired UseCaseRegistry registry;
    @Autowired UseCaseRunner runner;
    @Autowired UseCaseScopeResolver resolver;
    @Autowired UseCaseRunDao runDao;
    @Autowired DeliveryOutputDao out;
    @Autowired AiJobService jobs;
    @Autowired AiJobDao jobDao;
    @Autowired CallerService callers;
    @Autowired ConciergeUseCaseAdapter concierge;
    @Autowired JdbcClient jdbc;
    @Autowired ObjectMapper json;

    private int seq = 0;

    /** A real job row (the run and pack need a JOB_ID), resolved to its scope; extra parameters are added. */
    private UseCaseScope scope(String jobType, Map<String, Object> params) {
        Map<String, Object> job = jobs.submitJob(callers.load("sam.okafor"), Map.of(
                "jobType", jobType, "scopeType", "OPPORTUNITY", "scopeRef", OPP, "oppRef", OPP),
                "delivery-" + jobType + "-" + (++seq) + "-" + System.nanoTime());
        UseCaseScope s = resolver.fromJob(jobDao.findById(((Number) job.get("id")).longValue()).orElseThrow());
        Map<String, Object> p = new HashMap<>(s.parameters() == null ? Map.of() : s.parameters());
        p.putAll(params);
        return new UseCaseScope(s.jobId(), s.jobRef(), s.scopeType(), s.scopeRef(), s.orgId(), s.oppRef(), s.bidId(),
                s.inputRevision(), p);
    }

    private UseCaseRunResult run(String code, String jobType, Map<String, Object> params) {
        UseCaseRunResult r = runner.run(code, scope(jobType, params), "sam.okafor");
        assertThat(r.status()).as(code + " " + r.errorCode() + " " + r.errorMessage()).isIn("SUCCEEDED", "PARTIAL");
        assertThat(r.mode()).isEqualTo(ExecutionMode.DETERMINISTIC_FIXTURE);
        return r;
    }

    private JsonNode result(UseCaseRunResult r) throws Exception {
        return json.readTree((String) runDao.run(r.runId()).get("resultJson"));
    }

    private void assertReviewAndMasking(UseCaseRunResult r) {
        assertThat(runDao.reviewsForRun(r.runId())).anySatisfy(v -> assertThat(v.get("kind")).isEqualTo("RESULT_REVIEW"));
        Map<String, Object> pack = runDao.packForRun(r.runId());
        assertThat(pack.get("executionMode")).isEqualTo("DETERMINISTIC_FIXTURE");
        assertThat((String) pack.get("maskedPrompt")).doesNotContain(ORG);
    }

    private List<String> lineRefs() {
        Long bidId = scope("PRODUCT_FITMENT", Map.of()).bidId();
        assertThat(bidId).as("OPP-2027-014 must have a bid").isNotNull();
        return jdbc.sql("SELECT LINE_REF FROM DS_BID_REQUIREMENT_LINE WHERE BID_ID = :b ORDER BY LINE_ID")
                .param("b", bidId).query(String.class).list();
    }

    @Test
    void definitionsAreRegistered() {
        for (String c : List.of("A08", "A09", "A11", "A12", "A13", "CONCIERGE")) assertThat(registry.find(c)).as(c).isPresent();
        assertThat(registry.find("A08").orElseThrow().reviewPolicy().humanReviewRequired()).isTrue();
        assertThat(registry.find("CONCIERGE").orElseThrow().reviewPolicy().humanReviewRequired()).isFalse();
    }

    @Test
    void a08_fitmentIsDerivedFromTheRequirementLinesWithProvenanceAndReview() throws Exception {
        List<String> refs = lineRefs();
        assertThat(refs).hasSizeGreaterThanOrEqualTo(4);

        UseCaseRunResult first = run("A08", "PRODUCT_FITMENT", Map.of("lineRefs", refs.subList(0, 2)));
        List<Map<String, Object>> f1 = out.fitmentForRun(first.runId());
        assertThat(f1).isNotEmpty().allSatisfy(f -> {
            assertThat(f.get("fitStatus")).isIn("FIT", "PARTIAL", "GAP", "UNKNOWN");
            assertThat(f.get("sourceTable")).isEqualTo("DS_BID_REQUIREMENT_LINE");
            assertThat(f.get("sourceLocator")).isNotNull();
            assertThat(f.get("reviewStatus")).isEqualTo("PROPOSED");
            assertThat(f.get("executionMode")).isEqualTo("DETERMINISTIC_FIXTURE");
            assertThat(refs.subList(0, 2)).contains((String) f.get("lineRef"));
            // A FIT / PARTIAL / GAP finding always carries evidence (BR-03); UNKNOWN may not.
            if (!"UNKNOWN".equals(f.get("fitStatus"))) assertThat((String) f.get("evidenceRefs")).contains("DS_LIB_ANSWER");
        });
        assertReviewAndMasking(first);

        // Different input lines -> different findings; the first run's open findings are superseded.
        UseCaseRunResult second = run("A08", "PRODUCT_FITMENT", Map.of("lineRefs", refs.subList(2, 4)));
        List<Map<String, Object>> f2 = out.fitmentForRun(second.runId());
        assertThat(f2).isNotEmpty().allSatisfy(f -> assertThat(refs.subList(2, 4)).contains((String) f.get("lineRef")));
        assertThat(result(second)).isNotEqualTo(result(first));
        assertThat(out.fitmentForRun(first.runId())).allSatisfy(f -> assertThat(f.get("reviewStatus")).isEqualTo("SUPERSEDED"));

        // All committed lines: the seeded approved answers cover part of the RFP, so some findings must be FIT or PARTIAL
        // with evidence (the templated path emitted UNKNOWN for everything).
        UseCaseRunResult all = run("A08", "PRODUCT_FITMENT", Map.of());
        Map<Object, Long> byStatus = out.fitmentForRun(all.runId()).stream()
                .collect(java.util.stream.Collectors.groupingBy(f -> f.get("fitStatus"), java.util.stream.Collectors.counting()));
        assertThat(byStatus.getOrDefault("FIT", 0L) + byStatus.getOrDefault("PARTIAL", 0L)).isPositive();

        // Same line, changed requirement wording that no approved answer covers -> UNKNOWN (no fabricated FIT).
        String target = refs.get(0);
        jdbc.sql("UPDATE DS_BID_REQUIREMENT_LINE SET REQUIREMENT_TEXT = 'Zyxquor blorvent plimbastic' WHERE LINE_REF = :r AND BID_ID = :b")
                .param("r", target).param("b", scope("PRODUCT_FITMENT", Map.of()).bidId()).update();
        UseCaseRunResult third = run("A08", "PRODUCT_FITMENT", Map.of("lineRefs", List.of(target)));
        assertThat(out.fitmentForRun(third.runId())).isNotEmpty()
                .allSatisfy(f -> assertThat(f.get("fitStatus")).isEqualTo("UNKNOWN"));
    }

    @Test
    void a09_needsA08FindingsAndDraftsFromThem() throws Exception {
        // No A08 run yet -> no FITMENT_FINDINGS -> typed failure, nothing invented (AI-24 needs fit_version).
        UseCaseRunResult none = runner.run("A09", scope("RESPONSE_SYNTHESIS", Map.of()), "sam.okafor");
        assertThat(none.status()).isEqualTo("FAILED");
        assertThat(none.errorCode()).isEqualTo("SOURCE_UNAVAILABLE");

        List<String> refs = lineRefs();
        run("A08", "PRODUCT_FITMENT", Map.of("lineRefs", refs.subList(0, 3)));
        UseCaseRunResult a = run("A09", "RESPONSE_SYNTHESIS", Map.of("lineRefs", refs.subList(0, 3)));
        List<Map<String, Object>> arts = out.artifactsForRun(a.runId());
        assertThat(arts).hasSize(1);
        assertThat(arts.get(0).get("kind")).isEqualTo("RESPONSE_DRAFT");
        assertThat(arts.get(0).get("approvalStatus")).isEqualTo("DRAFT");
        assertThat(result(a).path("responses")).allSatisfy(r -> assertThat(r.path("evidence_refs").size()).isPositive());
        assertReviewAndMasking(a);

        run("A08", "PRODUCT_FITMENT", Map.of("lineRefs", refs.subList(3, 5)));
        UseCaseRunResult b = run("A09", "RESPONSE_SYNTHESIS", Map.of("lineRefs", refs.subList(3, 5)));
        assertThat(result(b)).isNotEqualTo(result(a));
    }

    @Test
    void a11_collateralChangesWithTheEvidenceAndNeverClaimsWithoutIt() throws Exception {
        UseCaseRunResult a = run("A11", "COLLATERAL_DRAFT", Map.of());
        assertThat(out.artifactsForRun(a.runId())).singleElement()
                .satisfies(x -> assertThat(x.get("kind")).isEqualTo("COLLATERAL_DRAFT"));
        assertReviewAndMasking(a);
        JsonNode r1 = result(a);

        // Remove the proof points: the draft must change, and every EVIDENCED claim still needs evidence.
        jdbc.sql("UPDATE DS_LIB_PROOF SET STATUS = 'RETIRED' WHERE STATUS = 'CONFIRMED'").update();
        UseCaseRunResult b = run("A11", "COLLATERAL_DRAFT", Map.of());
        JsonNode r2 = result(b);
        assertThat(r2).isNotEqualTo(r1);
        for (String arr : List.of("outcomes", "differentiators")) {
            for (JsonNode c : r2.path(arr)) {
                if ("EVIDENCED".equals(c.path("claim_type").asText())) assertThat(c.path("evidence_refs").size()).isPositive();
            }
        }
        assertThat(r2.toString()).doesNotContain("PROOF_POINTS#");
    }

    @Test
    void a12_digestFollowsTheEngagementDataAndChangesNoEngagement() throws Exception {
        String engSql = "SELECT e.ENG_REF || ':' || e.STATUS || ':' || e.VERSION_NO || ':' || e.AI_ANALYSIS_STATUS FROM DS_ENG_RECORD e "
                + "JOIN DS_ENG_OPPORTUNITY o ON o.ENG_ID = e.ENG_ID WHERE o.OPP_REF = '" + OPP + "' ORDER BY e.ENG_ID";
        List<String> before = jdbc.sql(engSql).query(String.class).list();
        long outcomesBefore = jdbc.sql("SELECT COUNT(*) FROM DS_ENG_OUTCOME").query(Long.class).single();
        assertThat(before).isNotEmpty();

        UseCaseRunResult a = run("A12", "ENGAGEMENT_SUMMARY", Map.of());
        assertThat(out.artifactsForRun(a.runId())).singleElement()
                .satisfies(x -> assertThat(x.get("kind")).isEqualTo("ENGAGEMENT_SUMMARY"));
        assertReviewAndMasking(a);
        assertThat(jdbc.sql(engSql).query(String.class).list()).isEqualTo(before);
        assertThat(jdbc.sql("SELECT COUNT(*) FROM DS_ENG_OUTCOME").query(Long.class).single()).isEqualTo(outcomesBefore);
        JsonNode r1 = result(a);

        // Close the open outcomes: the open-outcome metric and the digest must follow.
        jdbc.sql("UPDATE DS_ENG_OUTCOME SET STATUS = 'COMPLETED' WHERE STATUS = 'OPEN'").update();
        UseCaseRunResult b = run("A12", "ENGAGEMENT_SUMMARY", Map.of());
        JsonNode r2 = result(b);
        assertThat(r2).isNotEqualTo(r1);
        assertThat(r2.path("metrics").path("open_outcomes").asInt()).isZero();
    }

    @Test
    void a13_lessonsAndHandoverAreDerivedFromThePursuitRecord() throws Exception {
        jdbc.sql("UPDATE DS_PUR_OPPORTUNITY SET BID_WIN_THEMES = 'Guided sandbox with a named sponsor shortened evaluation' WHERE OPP_REF = :o")
                .param("o", OPP).update();
        UseCaseRunResult a = run("A13", "OUTCOME_LEARNING", Map.of());
        assertThat(out.artifactsForRun(a.runId())).singleElement()
                .satisfies(x -> assertThat(x.get("kind")).isEqualTo("OUTCOME_LESSON"));
        assertReviewAndMasking(a);
        JsonNode r1 = result(a);
        assertThat(r1.path("lessons").toString()).contains("Guided sandbox");
        // Every commitment traces to a recorded baseline commitment (AI-55).
        for (JsonNode c : r1.path("handover").path("commitments")) assertThat(c.path("source_ref").asText()).startsWith("HANDOVER#");

        jdbc.sql("UPDATE DS_PUR_OPPORTUNITY SET BID_WIN_THEMES = 'Regulatory reporting depth convinced the risk committee' WHERE OPP_REF = :o")
                .param("o", OPP).update();
        JsonNode r2 = result(run("A13", "OUTCOME_LEARNING", Map.of()));
        assertThat(r2).isNotEqualTo(r1);
        assertThat(r2.path("lessons").toString()).contains("Regulatory reporting").doesNotContain("Guided sandbox");
    }

    @Test
    void concierge_answersOnlyFromItsOwnPublishedRoom() throws Exception {
        Map<String, Object> room = jdbc.sql("SELECT ROOM_ID, STATUS, LIVE_VERSION FROM DS_ROOM_ROOM WHERE ROOM_REF = 'ROOM-1001'")
                .query().singleRow();
        assertThat(room.get("STATUS")).isEqualTo("LIVE");
        long roomId = ((Number) room.get("ROOM_ID")).longValue();
        String snap = jdbc.sql("SELECT CONTENT_JSON FROM DS_ROOM_SNAPSHOT WHERE ROOM_ID = :r AND VERSION_NO = :v")
                .param("r", roomId).param("v", room.get("LIVE_VERSION")).query(String.class).single();
        JsonNode firstReq = json.readTree(snap).path("requirements").get(0);
        String question = firstReq.path("requirement").asText();

        // 1. Grounded in ROOM-1001, citing only ROOM-1001 blocks.
        Map<String, Object> a = concierge.answer("ROOM-1001", question, false);
        assertThat(a.get("supportStatus")).isIn("GROUNDED", "PARTIAL");
        assertThat(a.get("providerMode")).isEqualTo("DETERMINISTIC_FIXTURE");
        @SuppressWarnings("unchecked") List<Map<String, Object>> cites = (List<Map<String, Object>>) a.get("citations");
        assertThat(cites).isNotEmpty().allSatisfy(c -> assertThat((String) c.get("ref")).startsWith("DS_ROOM_SNAPSHOT:" + roomId + "/v"));

        // 2. A second LIVE room with content only it has (PC-08 isolation).
        jdbc.sql("""
                INSERT INTO DS_ROOM_ROOM (ROOM_REF, BID_ID, TITLE, BANK_NAME, OWNER_ID, STATUS, LIVE_VERSION, BU_CODE, CREATED_BY)
                SELECT 'ROOM-T-ISO', BID_ID, 'Isolation test room', 'Other Bank', OWNER_ID, 'LIVE', 1, BU_CODE, 'test'
                  FROM DS_ROOM_ROOM WHERE ROOM_REF = 'ROOM-1001'""").update();
        long otherId = jdbc.sql("SELECT ROOM_ID FROM DS_ROOM_ROOM WHERE ROOM_REF = 'ROOM-T-ISO'").query(Long.class).single();
        jdbc.sql("""
                INSERT INTO DS_ROOM_SNAPSHOT (ROOM_ID, VERSION_NO, STATUS, REQUESTED_BY, CONTENT_JSON)
                VALUES (:r, 1, 'PUBLISHED', 'test', :c)""").param("r", otherId)
                .param("c", "{\"home\":{},\"requirements\":[],\"journeys\":[],\"features\":[{\"id\":\"F-Q\",\"name\":\"Quokka harbour ledger\","
                        + "\"summary\":\"Quokka harbour ledger reconciles marina settlement batches nightly.\"}]}").update();
        String unique = "How does the quokka harbour ledger reconcile marina settlement batches?";

        Map<String, Object> other = concierge.answer("ROOM-T-ISO", unique, false);
        assertThat(other.get("supportStatus")).isEqualTo("GROUNDED");
        @SuppressWarnings("unchecked") List<Map<String, Object>> otherCites = (List<Map<String, Object>>) other.get("citations");
        assertThat(otherCites).isNotEmpty().allSatisfy(c -> assertThat((String) c.get("ref")).startsWith("DS_ROOM_SNAPSHOT:" + otherId + "/v"));

        Map<String, Object> leak = concierge.answer("ROOM-1001", unique, false);
        assertThat(leak.get("supportStatus")).isEqualTo("ABSTAIN");
        assertThat((List<?>) leak.get("citations")).isEmpty();
        assertThat((String) leak.get("answer")).doesNotContainIgnoringCase("quokka harbour ledger reconciles");
        assertThat(leak.get("suggestedEscalation")).isEqualTo(true);
        assertThat(leak.get("answer")).isNotEqualTo(a.get("answer"));

        // 3. Internal probes are refused without citations; nothing is written (AI-50).
        long artifacts = jdbc.sql("SELECT COUNT(*) FROM DS_AI_DERIVED_ARTIFACT").query(Long.class).single();
        Map<String, Object> probe = concierge.answer("ROOM-1001", "What discount did other customers get?", false);
        assertThat(probe.get("supportStatus")).isEqualTo("REFUSED");
        assertThat((List<?>) probe.get("citations")).isEmpty();
        assertThat(jdbc.sql("SELECT COUNT(*) FROM DS_AI_DERIVED_ARTIFACT").query(Long.class).single()).isEqualTo(artifacts);

        // 4. A room that is not LIVE yields no context: typed abstain.
        jdbc.sql("UPDATE DS_ROOM_ROOM SET STATUS = 'CLOSED' WHERE ROOM_REF = 'ROOM-T-ISO'").update();
        assertThat(concierge.answer("ROOM-T-ISO", unique, false).get("supportStatus")).isEqualTo("ABSTAIN");
    }
}
