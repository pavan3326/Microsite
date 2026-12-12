package com.intellect.dealstudio.ai.usecase;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;

import com.intellect.dealstudio.ai.usecase.context.UseCaseContextDao;
import com.intellect.dealstudio.ai.usecase.provider.ProviderRouter;
import com.intellect.dealstudio.ai.usecase.rfp.RfpCandidateDao;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.iam.Caller;

/**
 * Read-only views over the AI use-case framework (AI use-case framework, 11-Dec-2026).
 *
 *  - Definitions (ADM only, brief: "a read-only admin endpoint to list definitions"): code, version, spec ref,
 *    recipe, masking policy, budget, review policy and the provider route that would be used now.
 *  - Runs of a job and A07 candidates of a bid: same screen gate as the existing AI endpoints
 *    (AiWorkflowArtifactsService.requireRead), so every result can be labelled LIVE_MODEL or
 *    DETERMINISTIC_FIXTURE in the UI (spec v0.2 7.2).
 * No write endpoints: review actions stay with the application services that own the target records (BR-04).
 */
@Service
public class UseCaseQueryService {

    private static final List<String> ALLOWED_SCREENS = List.of(
            "DS-STU-01", "DS-SEL-04", "DS-SEL-05", "DS-SEL-08", "DS-BID-01", "DS-BID-11", "DS-MTG-01");

    private final UseCaseRegistry registry;
    private final ProviderRouter router;
    private final UseCaseRunDao runs;
    private final RfpCandidateDao candidates;
    private final UseCaseContextDao contextDao;
    private final FieldPolicyService policy;

    public UseCaseQueryService(UseCaseRegistry registry, ProviderRouter router, UseCaseRunDao runs,
                               RfpCandidateDao candidates, UseCaseContextDao contextDao, FieldPolicyService policy) {
        this.registry = registry;
        this.router = router;
        this.runs = runs;
        this.candidates = candidates;
        this.contextDao = contextDao;
        this.policy = policy;
    }

    public Map<String, Object> listDefinitions(Caller c) {
        requireAdmin(c);
        return Map.of("items", registry.all().stream().map(d -> summary(d, false)).toList());
    }

    public Map<String, Object> definition(Caller c, String code) {
        requireAdmin(c);
        UseCaseDefinition d = registry.find(code)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "AI use case not found: " + code));
        return summary(d, true);
    }

    public Map<String, Object> runsForJob(Caller c, long jobId) {
        requireRead(c);
        boolean admin = c.roles().contains("ADM");
        List<Map<String, Object>> items = runs.runsForJob(jobId).stream().map(r -> {
            Map<String, Object> m = new LinkedHashMap<>(r);
            long runId = ((Number) r.get("id")).longValue();
            m.put("reviews", runs.reviewsForRun(runId));
            if (r.get("packId") != null) {
                Map<String, Object> pack = new LinkedHashMap<>(runs.packForRun(runId));
                // The masked prompt is safe by construction but bulky; only administrators see it.
                if (!admin) pack.remove("maskedPrompt");
                m.put("contextPack", pack);
            }
            return m;
        }).toList();
        return Map.of("items", items);
    }

    public Map<String, Object> rfpCandidates(Caller c, String bidRef, String oppRef, Long importId, boolean includeSuperseded) {
        requireRead(c);
        Long bidId = null;
        if (bidRef != null && !bidRef.isBlank()) bidId = contextDao.bidIdByRef(bidRef.trim()).orElse(null);
        if (bidId == null && oppRef != null && !oppRef.isBlank()) bidId = contextDao.bidIdForOpportunity(oppRef.trim()).orElse(null);
        if (bidId == null) throw new ApiException(ErrorCode.NOT_FOUND, "No bid found for the given bidRef / oppRef.");
        List<Map<String, Object>> items = candidates.list(bidId, importId, includeSuperseded);
        long triage = items.stream().filter(i -> "TRIAGE".equals(i.get("reviewStatus"))).count();
        return Map.of("bidId", bidId, "items", items, "triageCount", triage);
    }

    private Map<String, Object> summary(UseCaseDefinition d, boolean detail) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", d.code());
        m.put("version", d.version());
        m.put("jobType", d.jobType());
        m.put("title", d.title());
        m.put("specRef", d.specRef());
        m.put("purpose", d.purpose());
        m.put("modelTier", d.modelTier());
        m.put("maskingPolicy", d.maskingPolicy().name());
        m.put("budget", d.budget());
        m.put("reviewPolicy", d.reviewPolicy());
        m.put("contextRecipe", d.contextRecipe());
        ProviderRouter.Route route = router.route(d);
        m.put("providerConfigured", route.configured());
        m.put("providerEffective", route.provider().code());
        m.put("executionMode", route.provider().mode().name());
        m.put("routeReason", route.reason());
        if (detail) {
            m.put("instructions", d.instructions());
            m.put("outputSchema", d.outputSchema());
            m.put("examples", d.examples());
        }
        return m;
    }

    private void requireAdmin(Caller c) {
        if (c == null || !c.roles().contains("ADM")) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Only platform administrators can view AI use-case definitions.");
        }
    }

    private void requireRead(Caller c) {
        if (c == null || c.roles().isEmpty()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Sign in with an authorised Deal Studio role.");
        }
        policy.requireAnyScreen(ALLOWED_SCREENS, c.roles());
    }
}
