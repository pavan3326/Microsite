package com.intellect.dealstudio.ai.usecase;

import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.ai.usecase.context.UseCaseContextDao;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * Resolves a durable AI job into a {@link UseCaseScope} (AI use-case framework, 11-Dec-2026).
 *
 * Spec v0.2 section 02 "Never trust tenant or role supplied by a browser": organisation, opportunity and bid are
 * resolved from the job's scope and the canonical spine, not from free fields in the job input.
 *   - OPPORTUNITY: oppRef = scopeRef (or job oppRef); orgId from DS_PUR_OPPORTUNITY; bid via the spine link.
 *   - BID: bid = BID_REF scopeRef; oppRef / orgId from the bid's spine links.
 *   - ORGANISATION: orgId from the job (numeric scopeRef accepted); no opportunity or bid.
 *   - ROOM: oppRef from the job only (room snapshot sources resolve the room themselves).
 */
@Component
public class UseCaseScopeResolver {

    private final SpineDao spine;
    private final UseCaseContextDao dao;
    private final ObjectMapper json;

    public UseCaseScopeResolver(SpineDao spine, UseCaseContextDao dao, ObjectMapper json) {
        this.spine = spine;
        this.dao = dao;
        this.json = json;
    }

    public UseCaseScope fromJob(Map<String, Object> job) {
        long jobId = ((Number) job.get("id")).longValue();
        String jobRef = String.valueOf(job.get("ref"));
        String scopeType = String.valueOf(job.get("scopeType"));
        String scopeRef = String.valueOf(job.get("scopeRef"));
        String oppRef = blank((String) job.get("oppRef"));
        Long orgId = job.get("orgId") instanceof Number n ? n.longValue() : null;
        int rev = job.get("inputRevision") instanceof Number n ? n.intValue() : 1;
        Long bidId = null;

        switch (scopeType) {
            case "OPPORTUNITY" -> {
                if (oppRef == null) oppRef = scopeRef;
            }
            case "BID" -> {
                bidId = dao.bidIdByRef(scopeRef).orElse(null);
                if (bidId != null) {
                    Map<String, Object> links = dao.bidLinks(bidId).orElse(Map.of());
                    if (oppRef == null) oppRef = blank((String) links.get("oppRef"));
                    if (orgId == null && links.get("orgId") instanceof Number n) orgId = n.longValue();
                }
            }
            case "ORGANISATION" -> {
                if (orgId == null && scopeRef.matches("\\d{1,18}")) orgId = Long.parseLong(scopeRef);
            }
            default -> { /* ROOM: keep job oppRef */ }
        }
        if (oppRef != null) {
            if (orgId == null) {
                orgId = spine.opportunitySummary(oppRef)
                        .map(o -> o.get("orgId") instanceof Number n ? n.longValue() : null)
                        .orElse(null);
            }
            if (bidId == null) bidId = dao.bidIdForOpportunity(oppRef).orElse(null);
        }
        return new UseCaseScope(jobId, jobRef, scopeType, scopeRef, orgId, oppRef, bidId, rev, parameters(job));
    }

    private Map<String, Object> parameters(Map<String, Object> job) {
        Object raw = job.get("inputJson");
        if (!(raw instanceof String s) || s.isBlank()) return Map.of();
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> m = json.readValue(s, Map.class);
            return new LinkedHashMap<>(m);
        } catch (Exception e) {
            return Map.of();
        }
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
