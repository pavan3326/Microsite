package com.intellect.dealstudio.ai.usecase.delivery;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.ai.AiWorkflowArtifactsDao;
import com.intellect.dealstudio.ai.usecase.OutputHandler.RunContext;
import com.intellect.dealstudio.ai.usecase.context.ContextItem;

/**
 * Writes one versioned DRAFT into DS_AI_DERIVED_ARTIFACT for the narrative use cases A09, A11, A12 and A13
 * (branch feat/ai-usecases-delivery, 12-Dec-2026), replacing the fixed markdown the templated Wave 4/5 branches in
 * AiWorkflowArtifactsService wrote.
 *
 *  - Spec v0.2 section 02 "evidence[] (source_id, version, locator ...)": every cited pack key is resolved to its
 *    TABLE:ID and human locator and stored in EVIDENCE_REFS_JSON (full) and CITATIONS_JSON (the existing column, kept
 *    within its 2000-character limit and always valid JSON).
 *  - BR-04 / PUB-01: the row is INTERNAL + DRAFT; approve and publish stay the existing human actions.
 *  - Re-run: the opportunity's open DRAFT of the same kind is SUPERSEDED (approved drafts are left alone).
 *  - KN-02: dependency links on the opportunity's product scope and on every cited Knowledge Book fact, so an
 *    upstream change marks the draft stale like before.
 */
@Component
public class DerivedArtifactWriter {

    private final DeliveryOutputDao dao;
    private final AiWorkflowArtifactsDao links;
    private final ObjectMapper json;

    public DerivedArtifactWriter(DeliveryOutputDao dao, AiWorkflowArtifactsDao links, ObjectMapper json) {
        this.dao = dao;
        this.links = links;
        this.json = json;
    }

    /** @return the new artifact id */
    public long write(RunContext ctx, String agentCode, String kind, String title, String markdown, Set<String> citedKeys) {
        String oppRef = ctx.scope().oppRef() != null ? ctx.scope().oppRef() : ctx.scope().scopeRef();
        Map<String, ContextItem> byKey = ctx.pack().byKey();
        List<Map<String, Object>> evidence = new ArrayList<>();
        Set<String> factIds = new LinkedHashSet<>();
        for (String k : citedKeys) {
            ContextItem i = byKey.get(k);
            if (i == null) continue;
            Map<String, Object> e = new LinkedHashMap<>();
            e.put("key", i.key());
            e.put("ref", i.ref());
            e.put("locator", i.locator());
            evidence.add(e);
            if ("DS_KNW_FACT".equals(i.table())) factIds.add(i.id());
        }
        dao.supersedeDraftArtifacts(oppRef, kind);
        long id = dao.insertArtifact(new DeliveryOutputDao.NewArtifact(
                "ART-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT),
                ctx.scope().jobId(), ctx.runId(), agentCode, oppRef, kind, title, markdown,
                citations(evidence), write(evidence), ctx.actor(), ctx.mode().name()));
        links.insertDependency(oppRef, "PRODUCT_SCOPE", oppRef, "DERIVED_ARTIFACT", id);
        for (String f : factIds) links.insertDependency(oppRef, "FACT", f, "DERIVED_ARTIFACT", id);
        return id;
    }

    /** CITATIONS_JSON is VARCHAR2(2000): keep whole entries only, so the column always holds valid JSON. */
    private String citations(List<Map<String, Object>> evidence) {
        List<Map<String, Object>> kept = new ArrayList<>();
        for (Map<String, Object> e : evidence) {
            Map<String, Object> c = new LinkedHashMap<>();
            c.put("ref", e.get("ref"));
            kept.add(c);
            if (write(kept).length() > 1900) {
                kept.remove(kept.size() - 1);
                Map<String, Object> more = new LinkedHashMap<>();
                more.put("more", evidence.size() - kept.size());
                more.put("see", "EVIDENCE_REFS_JSON");
                kept.add(more);
                break;
            }
        }
        return write(kept);
    }

    private String write(Object o) {
        try {
            return json.writeValueAsString(o);
        } catch (Exception e) {
            return "[]";
        }
    }
}
