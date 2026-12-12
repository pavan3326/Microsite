package com.intellect.dealstudio.ai.usecase.research;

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
import com.intellect.dealstudio.ai.usecase.ExecutionMode;
import com.intellect.dealstudio.ai.usecase.OutputHandler.RunContext;
import com.intellect.dealstudio.ai.usecase.context.ContextItem;

/**
 * Writes a research brief as a versioned DRAFT DS_AI_DERIVED_ARTIFACT (A03, A05, A06, A10; research wave,
 * 12-Dec-2026). Same table, kinds and approval / publication gate (PUB-01) the templated AiWorkflowArtifactsService
 * used, so the existing artifact screens and the battlecard publish block keep working.
 *
 * Rules:
 *   - section 01 / BR-04: always INTERNAL + DRAFT. Approval and publication stay the existing human actions.
 *   - idempotent per input: earlier DRAFT versions of the same kind on the same opportunity become SUPERSEDED;
 *     approved or published versions are left alone (a re-run never undoes a human decision).
 *   - BR-03 provenance: CITATIONS_JSON lists every cited context item as {key, ref (TABLE:ID), locator}; it is kept
 *     inside the 2000-character column by dropping the tail and recording how many were dropped (never cut mid-JSON).
 *   - KN-02 staleness: a dependency link per cited Knowledge Book fact (FACT), the product scope (PRODUCT_SCOPE)
 *     and, when RFP rows were cited, the RFP import (RFP_REVISION, source id = DS_BID_IMPORT id), so the existing
 *     stale propagation marks the brief STALE when its inputs change.
 *   - The first line of the markdown labels the execution mode (simulated fixture vs live model) and the run.
 */
@Component
public class DerivedArtifactWriter {

    private final AiWorkflowArtifactsDao artifacts;
    private final ResearchContextDao dao;
    private final ObjectMapper json;

    public DerivedArtifactWriter(AiWorkflowArtifactsDao artifacts, ResearchContextDao dao, ObjectMapper json) {
        this.artifacts = artifacts;
        this.dao = dao;
        this.json = json;
    }

    /** Result of one write. */
    public record Written(long artifactId, int version, int superseded, int citations) {}

    public Written write(RunContext ctx, String kind, String title, String bodyMd, Set<String> citedKeys) {
        String oppRef = ctx.scope().oppRef();
        if (oppRef == null) {
            throw new IllegalStateException(ctx.definition().code() + ": derived artifacts need an opportunity in scope.");
        }
        int superseded = dao.supersedeDraftArtifacts(oppRef, kind);
        int version = artifacts.nextArtifactVersion(oppRef, kind);

        List<ContextItem> cited = new ArrayList<>();
        for (String k : citedKeys) ctx.pack().byKey(k).ifPresent(cited::add);

        String md = header(ctx) + "\n\n" + bodyMd + "\n\n" + sourcesSection(cited);
        long id = artifacts.insertArtifact("ART-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT),
                ctx.scope().jobId(), ctx.definition().code(), oppRef, kind, title, version, md, citationsJson(ctx, cited),
                ctx.actor());

        Set<String> deps = new LinkedHashSet<>();
        for (ContextItem i : cited) {
            if ("DS_KNW_FACT".equals(i.table()) && deps.add("FACT:" + i.id())) {
                artifacts.insertDependency(oppRef, "FACT", i.id(), "DERIVED_ARTIFACT", id);
            }
            Object importId = i.data().get("importId");
            if ("DS_BID_IMPORT_ROW".equals(i.table()) && importId != null && deps.add("RFP:" + importId)) {
                artifacts.insertDependency(oppRef, "RFP_REVISION", String.valueOf(importId), "DERIVED_ARTIFACT", id);
            }
        }
        artifacts.insertDependency(oppRef, "PRODUCT_SCOPE", oppRef, "DERIVED_ARTIFACT", id);
        return new Written(id, version, superseded, cited.size());
    }

    private static String header(RunContext ctx) {
        String label = ctx.mode() == ExecutionMode.LIVE_MODEL ? "AI draft (live model)" : "Simulated AI draft (deterministic fixture, no model called)";
        return "> " + label + " · " + ctx.definition().code() + " v" + ctx.definition().version() + " · run " + ctx.runRef()
                + "\n> Internal draft. It needs human review before any use (BR-04).";
    }

    private static String sourcesSection(List<ContextItem> cited) {
        if (cited.isEmpty()) return "### Sources\n\n- None. Every statement above is marked unknown or hypothesis.";
        StringBuilder sb = new StringBuilder("### Sources\n");
        for (ContextItem i : cited) {
            sb.append("\n- `").append(i.key()).append("` ").append(i.locator()).append(" (").append(i.ref()).append(')');
        }
        return sb.toString();
    }

    private String citationsJson(RunContext ctx, List<ContextItem> cited) {
        List<Map<String, Object>> list = new ArrayList<>();
        for (ContextItem i : cited) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("key", i.key());
            m.put("ref", i.ref());
            m.put("locator", ResearchText.clip(i.locator(), 80));
            list.add(m);
        }
        Map<String, Object> root = new LinkedHashMap<>();
        root.put("runRef", ctx.runRef());
        root.put("mode", ctx.mode().name());
        root.put("items", list);
        try {
            String s = json.writeValueAsString(root);
            int dropped = 0;
            while (s.length() > 1950 && !list.isEmpty()) {
                list.remove(list.size() - 1);
                dropped++;
                root.put("omitted", dropped);
                s = json.writeValueAsString(root);
            }
            return s;
        } catch (Exception e) {
            return "{\"runRef\":\"" + ctx.runRef() + "\"}";
        }
    }
}
