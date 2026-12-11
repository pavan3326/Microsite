package com.intellect.dealstudio.engagement;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.ai.AiJobService;
import com.intellect.dealstudio.ai.AiResearchAgentEngine;
import com.intellect.dealstudio.ai.SourceConnector;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.jobs.OutboxService;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * Companion 04: Engagement & Relationship Intelligence service.
 *
 * Implements capture-once canonical engagements (pre-opportunity, single-opportunity, and
 * multi-opportunity), immutable rescheduling history, derived multi-perspective timelines
 * (Pursuit Journey, Feed, Swimlanes, Planned vs Actual, Stakeholder, Customer Relationship),
 * non-blocking AI transcript analysis, contextual Meeting/Demo Preparation, and strict
 * Deal Room publication filtering.
 */
@Service
public class EngagementIntelService {

    private static final Set<String> VALID_STATUSES = Set.of("DRAFT", "PLANNED", "SCHEDULED", "COMPLETED", "RESCHEDULED", "CANCELLED");
    private static final Set<String> VALID_TEAMS = Set.of("SALES", "PRESALES", "PRODUCT", "TECHNOLOGY", "COMMERCIAL", "CUSTOMER", "AI");
    private static final Set<String> VALID_CONF = Set.of("INTERNAL", "RESTRICTED", "CLIENT_SHAREABLE");
    private static final Set<String> VALID_OUTCOMES = Set.of("DECISION", "COMMITMENT", "ACTION", "RISK", "QUESTION");
    private static final Set<String> WRITE_ROLES = Set.of("SEL", "FNL", "TCH", "BMG", "FAP", "ADM", "SOP", "PLA", "CED", "COM", "LEG", "BUH");
    private static final List<String> ALLOWED_SCREENS = List.of(
            "DS-STU-01", "DS-SEL-04", "DS-SEL-05", "DS-SEL-08", "DS-SEL-09", "DS-LDR-01", "DS-BID-01", "DS-MTG-01");

    private final EngagementIntelDao dao;
    private final SpineDao spineDao;
    private final AiJobService aiJobs;
    private final AiResearchAgentEngine agentEngine;
    private final FieldPolicyService policy;
    private final OutboxService outbox;

    public EngagementIntelService(
            EngagementIntelDao dao,
            SpineDao spineDao,
            AiJobService aiJobs,
            AiResearchAgentEngine agentEngine,
            FieldPolicyService policy,
            OutboxService outbox) {
        this.dao = dao;
        this.spineDao = spineDao;
        this.aiJobs = aiJobs;
        this.agentEngine = agentEngine;
        this.policy = policy;
        this.outbox = outbox;
    }

    public List<Map<String, Object>> listTypes(Caller c) {
        requireRead(c);
        return dao.listTypes();
    }

    /** Quick & Detailed Engagement Capture — supports pre-opportunity (orgId only) and multi-opportunity linking. */
    @Transactional
    public Map<String, Object> createEngagement(Caller c, Map<String, Object> body) {
        requireWrite(c);
        String typeCode = required(body, "typeCode", "Choose an engagement type.").toUpperCase(Locale.ROOT);
        Map<String, Object> typeCfg = dao.findType(typeCode)
                .orElseThrow(() -> new ApiException(ErrorCode.VAL_RANGE, "Unknown engagement type: " + typeCode, "typeCode"));
        String title = required(body, "title", "Provide an engagement title.");

        List<String> oppRefs = extractStringList(body.get("oppRefs"));
        String singleOpp = blankNull(body.get("oppRef"));
        if (singleOpp != null && !oppRefs.contains(singleOpp)) {
            oppRefs.add(0, singleOpp);
        }

        Long orgId = resolveOrgId(body, oppRefs, c.login());
        if (orgId == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Provide either orgId or an oppRef linked to an organisation.", "orgId");
        }

        String status = Optional.ofNullable(blankNull(body.get("status")))
                .map(s -> s.toUpperCase(Locale.ROOT)).orElse("COMPLETED");
        if (!VALID_STATUSES.contains(status)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Unsupported engagement status: " + status, "status");
        }

        String team = Optional.ofNullable(blankNull(body.get("ownerTeam")))
                .map(s -> s.toUpperCase(Locale.ROOT))
                .orElse(String.valueOf(typeCfg.get("defaultTeam")));
        if (!VALID_TEAMS.contains(team)) team = "SALES";

        String conf = Optional.ofNullable(blankNull(body.get("confidentiality")))
                .map(s -> s.toUpperCase(Locale.ROOT)).orElse("INTERNAL");
        if (!VALID_CONF.contains(conf)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Unsupported confidentiality level: " + conf, "confidentiality");
        }

        Instant plannedAt = parseInstant(body.get("plannedAt"));
        Instant actualAt = parseInstant(body.get("actualAt"));
        if ("COMPLETED".equals(status) && actualAt == null) {
            actualAt = plannedAt != null ? plannedAt : Instant.now();
        }
        if (("PLANNED".equals(status) || "SCHEDULED".equals(status)) && plannedAt == null) {
            plannedAt = Instant.now().plus(Duration.ofDays(3));
        }
        Instant completedAt = "COMPLETED".equals(status) ? (actualAt != null ? actualAt : Instant.now()) : null;

        String ref = "ENG-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        String ownerLogin = Optional.ofNullable(blankNull(body.get("ownerLogin"))).orElse(c.login());
        String channel = Optional.ofNullable(blankNull(body.get("channel"))).orElse("VIDEO_CALL");
        String sourceType = Optional.ofNullable(blankNull(body.get("sourceType"))).orElse("MANUAL_CAPTURE");

        long engId = dao.insertEngagement(
                ref, orgId, typeCode, title,
                blankNull(body.get("description")),
                blankNull(body.get("objective")),
                blankNull(body.get("agenda")),
                status, team, ownerLogin,
                plannedAt, plannedAt, actualAt, completedAt,
                channel, conf, sourceType, blankNull(body.get("externalSourceId")),
                blankNull(body.get("notesOrTranscript")),
                blankNull(body.get("demoModules")),
                blankNull(body.get("customerFeedback")),
                c.login());

        for (String opp : oppRefs) {
            dao.linkOpportunity(engId, opp, conf);
        }

        // Link products (explicit list, or auto-inherit mapped products from primary oppRef)
        List<Map<String, Object>> products = extractMapList(body.get("products"));
        if (products.isEmpty() && !oppRefs.isEmpty()) {
            for (Map<String, Object> p : spineDao.opportunityProducts(oppRefs.get(0))) {
                dao.linkProduct(engId, String.valueOf(p.get("productCode")), String.valueOf(p.get("productName")), blankNull(body.get("demoModules")));
            }
        } else {
            for (Map<String, Object> p : products) {
                String code = blankNull(p.get("productCode"));
                if (code != null) {
                    String name = Optional.ofNullable(blankNull(p.get("productName"))).orElse(code);
                    dao.linkProduct(engId, code, name, blankNull(p.get("moduleNotes")));
                }
            }
        }

        for (Long contactId : extractLongList(body.get("contactIds"))) {
            dao.linkStakeholder(engId, contactId, "PARTICIPANT", "COMPLETED".equals(status));
        }

        for (Map<String, Object> oc : extractMapList(body.get("outcomes"))) {
            String kind = Optional.ofNullable(blankNull(oc.get("kind"))).map(s -> s.toUpperCase(Locale.ROOT)).orElse("ACTION");
            String sum = blankNull(oc.get("summary"));
            if (sum != null && VALID_OUTCOMES.contains(kind)) {
                String vis = Optional.ofNullable(blankNull(oc.get("visibility"))).map(s -> s.toUpperCase(Locale.ROOT)).orElse("INTERNAL");
                if (!Set.of("INTERNAL", "CLIENT_SHAREABLE").contains(vis)) vis = "INTERNAL";
                dao.insertOutcome(engId, kind, sum, blankNull(oc.get("ownerLogin")), parseInstant(oc.get("dueAt")), vis, null, c.login());
            }
        }

        outbox.publish("EngagementRecorded", "ORGANISATION", String.valueOf(orgId),
                Map.of("engId", engId, "engRef", ref, "typeCode", typeCode, "status", status, "actor", c.login()));

        // Optional non-blocking AI transcript analysis trigger — never blocks engagement save!
        if (Boolean.TRUE.equals(body.get("runAiAnalysis")) && blankNull(body.get("notesOrTranscript")) != null) {
            triggerAiAnalysisInternal(c, engId, ref, orgId, oppRefs.isEmpty() ? null : oppRefs.get(0));
        }

        return enrich(dao.findById(engId).orElseThrow());
    }

    public Map<String, Object> getEngagement(Caller c, long engId) {
        requireRead(c);
        return enrich(dao.findById(engId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Engagement not found.")));
    }

    /** Preserves originalPlannedAt and writes immutable DS_ENG_SCHEDULE_HIST entry. */
    @Transactional
    public Map<String, Object> rescheduleEngagement(Caller c, long engId, Map<String, Object> body) {
        requireWrite(c);
        Map<String, Object> existing = dao.findById(engId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Engagement not found."));
        if (!(body.get("expectedVersion") instanceof Number ev)) {
            throw new ApiException(ErrorCode.VAL_REQ, "Provide expectedVersion.", "expectedVersion");
        }
        Instant newPlannedAt = parseInstant(body.get("newPlannedAt"));
        if (newPlannedAt == null) {
            throw new ApiException(ErrorCode.VAL_REQ, "Provide newPlannedAt ISO timestamp.", "newPlannedAt");
        }
        String reason = Optional.ofNullable(blankNull(body.get("reason"))).orElse("Rescheduled by pursuit team.");
        Instant prev = parseInstant(existing.get("currentPlannedAt"));

        int updated = dao.reschedule(engId, ev.longValue(), newPlannedAt, c.login());
        if (updated == 0) {
            throw new ApiException(ErrorCode.VERSION_STALE, "This engagement was modified concurrently. Refresh and retry.");
        }
        dao.insertScheduleHistory(engId, prev, newPlannedAt, "RESCHEDULED", reason, c.login());
        outbox.publish("EngagementRescheduled", "ENGAGEMENT", String.valueOf(existing.get("ref")),
                Map.of("engId", engId, "newPlannedAt", newPlannedAt.toString(), "reason", reason));
        return enrich(dao.findById(engId).orElseThrow());
    }

    @Transactional
    public Map<String, Object> addOutcome(Caller c, long engId, Map<String, Object> body) {
        requireWrite(c);
        dao.findById(engId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Engagement not found."));
        String kind = required(body, "kind", "Choose an outcome kind (DECISION, COMMITMENT, ACTION, RISK, QUESTION).")
                .toUpperCase(Locale.ROOT);
        if (!VALID_OUTCOMES.contains(kind)) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Unsupported outcome kind: " + kind, "kind");
        }
        String summary = required(body, "summary", "Provide an outcome summary.");
        String vis = Optional.ofNullable(blankNull(body.get("visibility"))).map(s -> s.toUpperCase(Locale.ROOT)).orElse("INTERNAL");
        if (!Set.of("INTERNAL", "CLIENT_SHAREABLE").contains(vis)) vis = "INTERNAL";
        dao.insertOutcome(engId, kind, summary, blankNull(body.get("ownerLogin")), parseInstant(body.get("dueAt")), vis, null, c.login());
        return enrich(dao.findById(engId).orElseThrow());
    }

    /** Triggers non-blocking async AI transcript/notes analysis via the existing Durable AI Job Runtime. */
    @Transactional
    public Map<String, Object> triggerAiAnalysis(Caller c, long engId) {
        requireWrite(c);
        Map<String, Object> eng = dao.findById(engId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Engagement not found."));
        List<String> opps = dao.linkedOpportunities(engId);
        Map<String, Object> job = triggerAiAnalysisInternal(
                c, engId, String.valueOf(eng.get("ref")),
                ((Number) eng.get("orgId")).longValue(),
                opps.isEmpty() ? null : opps.get(0));
        return Map.of("engagement", enrich(dao.findById(engId).orElseThrow()), "aiJob", job);
    }

    /** Invoked asynchronously by AiJobWorker for jobType = ENGAGEMENT_ANALYSIS. */
    @Transactional
    public int runAsyncTranscriptAnalysis(long jobId, String jobRef, long engId, String actor) {
        Optional<Map<String, Object>> opt = dao.findById(engId);
        if (opt.isEmpty()) return 0;
        Map<String, Object> eng = opt.get();
        long orgId = ((Number) eng.get("orgId")).longValue();
        List<String> opps = dao.linkedOpportunities(engId);
        String primaryOpp = opps.stream()
                .filter(ref -> spineDao.opportunitySummary(ref).isPresent())
                .findFirst().orElse(null);
        String engRef = String.valueOf(eng.get("ref"));
        String title = String.valueOf(eng.get("title"));
        String rawNotes = Optional.ofNullable((String) eng.get("notesOrTranscript"))
                .filter(s -> !s.isBlank())
                .orElse(String.valueOf(eng.getOrDefault("description", title)));

        // Duplicate detection: skip if this engagement was already extracted into DS_KNW_FACT
        String sourceTag = "AI-SRC:ENG:" + engRef;
        boolean already = spineDao.factsForOpportunity(orgId, primaryOpp).stream()
                .anyMatch(f -> sourceTag.equals(f.get("sourceRef")));
        if (already) {
            dao.updateAiStatus(engId, "COMPLETED", jobId);
            return 0;
        }

        SourceConnector.SourceDocument doc = new SourceConnector.SourceDocument(
                "SPINE_INTERNAL", "ENGAGEMENT_TRANSCRIPT",
                "Engagement Notes — " + title + " (" + engRef + ")",
                "engagement://" + engRef, "INTERNAL_CANONICAL",
                engRef + " (" + eng.get("typeLabel") + ")", rawNotes);

        String candidateStmt = "Engagement insight (" + engRef + " · " + title + "): "
                + (rawNotes.length() > 220 ? rawNotes.substring(0, 220) + "..." : rawNotes);

        agentEngine.ingestUntrustedSourceCandidate(
                jobId, jobRef, "A12", orgId, primaryOpp,
                "ENGAGEMENT", "FACT_REVIEW", candidateStmt, doc, actor);

        dao.updateAiStatus(engId, "COMPLETED", jobId);
        return 1;
    }

    /** Multi-perspective derived timeline: Feed, Swimlanes, Planned vs Actual, and Operational Analytics. */
    public Map<String, Object> timeline(
            Caller c, String oppRef, Long orgId, Long contactId,
            String typeCode, String team, String status, String search) {
        requireRead(c);
        List<Map<String, Object>> raw = dao.listFiltered(
                blankNull(oppRef), orgId, contactId,
                blankNull(typeCode) == null ? null : typeCode.trim().toUpperCase(Locale.ROOT),
                blankNull(team) == null ? null : team.trim().toUpperCase(Locale.ROOT),
                blankNull(status) == null ? null : status.trim().toUpperCase(Locale.ROOT),
                blankNull(search));
        List<Map<String, Object>> items = raw.stream().map(this::enrich).toList();

        // Derived Swimlanes by Owner Team
        Map<String, List<Map<String, Object>>> swimlanes = new LinkedHashMap<>();
        for (String lane : List.of("SALES", "PRESALES", "PRODUCT", "TECHNOLOGY", "COMMERCIAL", "CUSTOMER", "AI")) {
            swimlanes.put(lane, new ArrayList<>());
        }
        for (Map<String, Object> item : items) {
            String lane = String.valueOf(item.getOrDefault("ownerTeam", "SALES"));
            swimlanes.computeIfAbsent(lane, k -> new ArrayList<>()).add(item);
        }

        // Derived Planned vs Actual schedule variance
        List<Map<String, Object>> plannedVsActual = new ArrayList<>();
        long completedCount = 0;
        long plannedCount = 0;
        long demoCount = 0;
        long workshopCount = 0;
        long openOutcomes = 0;
        Instant latestCompletedAt = null;
        Set<Long> engagedContacts = new LinkedHashSet<>();

        for (Map<String, Object> item : items) {
            String st = String.valueOf(item.get("status"));
            String cat = String.valueOf(item.get("typeCategory"));
            if ("COMPLETED".equals(st)) {
                completedCount++;
                Instant act = parseInstant(item.get("actualAt"));
                if (act != null && (latestCompletedAt == null || act.isAfter(latestCompletedAt))) {
                    latestCompletedAt = act;
                }
            } else if ("PLANNED".equals(st) || "SCHEDULED".equals(st) || "RESCHEDULED".equals(st)) {
                plannedCount++;
            }
            if ("Demonstration".equals(cat)) demoCount++;
            if ("Workshop".equals(cat)) workshopCount++;

            @SuppressWarnings("unchecked")
            List<Map<String, Object>> outs = (List<Map<String, Object>>) item.get("outcomes");
            if (outs != null) {
                openOutcomes += outs.stream().filter(o -> "OPEN".equals(o.get("status")) || "OVERDUE".equals(o.get("status"))).count();
            }
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> stks = (List<Map<String, Object>>) item.get("stakeholders");
            if (stks != null) {
                for (Map<String, Object> s : stks) {
                    engagedContacts.add(((Number) s.get("contactId")).longValue());
                }
            }

            Instant orig = parseInstant(item.get("originalPlannedAt"));
            Instant curr = parseInstant(item.get("currentPlannedAt"));
            Instant actual = parseInstant(item.get("actualAt"));
            Long varianceDays = null;
            if (orig != null && (actual != null || curr != null)) {
                varianceDays = Duration.between(orig, actual != null ? actual : curr).toDays();
            }
            Map<String, Object> pva = new LinkedHashMap<>();
            pva.put("id", item.get("id"));
            pva.put("ref", item.get("ref"));
            pva.put("title", item.get("title"));
            pva.put("status", st);
            pva.put("originalPlannedAt", item.get("originalPlannedAt"));
            pva.put("currentPlannedAt", item.get("currentPlannedAt"));
            pva.put("actualAt", item.get("actualAt"));
            pva.put("varianceDays", varianceDays);
            pva.put("scheduleHistory", item.get("scheduleHistory"));
            plannedVsActual.add(pva);
        }

        Long daysSinceLast = latestCompletedAt == null ? null : Math.max(0L, Duration.between(latestCompletedAt, Instant.now()).toDays());
        Map<String, Object> analytics = new LinkedHashMap<>();
        analytics.put("totalMeaningfulEngagements", items.size());
        analytics.put("completedCount", completedCount);
        analytics.put("plannedCount", plannedCount);
        analytics.put("demonstrationCount", demoCount);
        analytics.put("workshopCount", workshopCount);
        analytics.put("openOutcomesCount", openOutcomes);
        analytics.put("engagedStakeholderCount", engagedContacts.size());
        analytics.put("daysSinceLastEngagement", daysSinceLast);

        return Map.of(
                "items", items,
                "swimlanes", swimlanes,
                "plannedVsActual", plannedVsActual,
                "analytics", analytics);
    }

    /** Contextual Meeting & Demonstration Preparation Brief derived from authorised history. */
    public Map<String, Object> meetingPrep(Caller c, String oppRef, Long orgId) {
        requireRead(c);
        List<Map<String, Object>> history = dao.listFiltered(blankNull(oppRef), orgId, null, null, null, null, null)
                .stream().map(this::enrich).toList();

        Set<String> alreadyDemonstrated = new LinkedHashSet<>();
        List<String> openQuestions = new ArrayList<>();
        List<String> pendingActions = new ArrayList<>();
        List<String> recentFeedback = new ArrayList<>();
        Map<String, Object> nextScheduled = null;

        for (Map<String, Object> e : history) {
            String st = String.valueOf(e.get("status"));
            if (("SCHEDULED".equals(st) || "PLANNED".equals(st) || "RESCHEDULED".equals(st)) && nextScheduled == null) {
                nextScheduled = e;
            }
            if ("COMPLETED".equals(st)) {
                String mods = blankNull(e.get("demoModules"));
                if (mods != null) alreadyDemonstrated.add(mods);
                String fb = blankNull(e.get("customerFeedback"));
                if (fb != null) recentFeedback.add(e.get("ref") + ": " + fb);
            }
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> outs = (List<Map<String, Object>>) e.get("outcomes");
            if (outs != null) {
                for (Map<String, Object> o : outs) {
                    if ("OPEN".equals(o.get("status"))) {
                        if ("QUESTION".equals(o.get("kind"))) openQuestions.add(String.valueOf(o.get("summary")));
                        if ("ACTION".equals(o.get("kind")) || "COMMITMENT".equals(o.get("kind"))) {
                            pendingActions.add(String.valueOf(o.get("summary")));
                        }
                    }
                }
            }
        }

        List<String> nextBestActions = new ArrayList<>();
        if (!openQuestions.isEmpty()) {
            nextBestActions.add("Address " + openQuestions.size() + " open customer question(s) from prior sessions before presenting new modules.");
        }
        if (!pendingActions.isEmpty()) {
            nextBestActions.add("Close " + pendingActions.size() + " pending action(s)/commitment(s) ahead of the next customer session.");
        }
        if (alreadyDemonstrated.isEmpty()) {
            nextBestActions.add("Schedule tailored discovery & product overview demonstration anchored to mapped Intellect products.");
        } else {
            nextBestActions.add("Build on prior demonstrations (" + String.join("; ", alreadyDemonstrated) + ") rather than repeating generic overview slides.");
        }

        Map<String, Object> brief = new LinkedHashMap<>();
        brief.put("oppRef", oppRef);
        brief.put("orgId", orgId);
        brief.put("completedEngagementsCount", history.stream().filter(h -> "COMPLETED".equals(h.get("status"))).count());
        brief.put("nextScheduled", nextScheduled);
        brief.put("alreadyDemonstrated", List.copyOf(alreadyDemonstrated));
        brief.put("openQuestions", openQuestions);
        brief.put("pendingActions", pendingActions);
        brief.put("recentFeedback", recentFeedback);
        brief.put("recommendedNextActions", nextBestActions);
        brief.put("advisoryNote", "Derived from authorised engagement history. AI recommendations require human confirmation before client communication.");
        return brief;
    }

    /** Strict Deal Room publication boundary: returns ONLY CLIENT_SHAREABLE engagements and outcomes. */
    public List<Map<String, Object>> clientShareableMilestones(String oppRef) {
        return dao.listClientShareable(oppRef).stream().map(e -> {
            long id = ((Number) e.get("id")).longValue();
            Map<String, Object> safe = new LinkedHashMap<>();
            safe.put("ref", e.get("ref"));
            safe.put("title", e.get("title"));
            safe.put("typeLabel", e.get("typeLabel"));
            safe.put("status", e.get("status"));
            safe.put("plannedAt", e.get("currentPlannedAt"));
            safe.put("actualAt", e.get("actualAt"));
            safe.put("outcomes", dao.outcomes(id, true));
            return safe;
        }).toList();
    }

    private Map<String, Object> triggerAiAnalysisInternal(Caller c, long engId, String engRef, long orgId, String oppRef) {
        Map<String, Object> jobReq = new LinkedHashMap<>();
        jobReq.put("jobType", "ENGAGEMENT_ANALYSIS");
        jobReq.put("scopeType", oppRef != null ? "OPPORTUNITY" : "ORGANISATION");
        jobReq.put("scopeRef", oppRef != null ? oppRef : "ORG-" + orgId);
        jobReq.put("orgId", orgId);
        if (oppRef != null) jobReq.put("oppRef", oppRef);
        jobReq.put("engagementId", engId);
        jobReq.put("title", "Engagement transcript analysis — " + engRef);

        Map<String, Object> job = aiJobs.submitJob(c, jobReq, "eng-analyze-" + engId + "-" + System.currentTimeMillis());
        dao.updateAiStatus(engId, "QUEUED", ((Number) job.get("id")).longValue());
        return job;
    }

    private Map<String, Object> enrich(Map<String, Object> row) {
        long id = ((Number) row.get("id")).longValue();
        Map<String, Object> out = new LinkedHashMap<>(row);
        out.put("opportunities", dao.linkedOpportunities(id));
        out.put("products", dao.linkedProducts(id));
        out.put("stakeholders", dao.linkedStakeholders(id));
        out.put("outcomes", dao.outcomes(id, false));
        out.put("scheduleHistory", dao.scheduleHistory(id));
        return out;
    }

    private Long resolveOrgId(Map<String, Object> body, List<String> oppRefs, String actor) {
        if (body.get("orgId") instanceof Number n) return n.longValue();
        if (!oppRefs.isEmpty()) {
            Optional<Map<String, Object>> oppOpt = spineDao.opportunitySummary(oppRefs.get(0));
            if (oppOpt.isPresent()) {
                Map<String, Object> opp = oppOpt.get();
                if (opp.get("orgId") instanceof Number n) return n.longValue();
                String acct = String.valueOf(opp.getOrDefault("accountName", oppRefs.get(0)));
                List<Map<String, Object>> dup = spineDao.duplicateOrganisations(acct, null, null);
                long orgId = !dup.isEmpty()
                        ? ((Number) dup.get(0).get("id")).longValue()
                        : ((Number) spineDao.insertOrganisation("ORG-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT),
                                acct, acct, null, null, null, null, null, null, actor).get("id")).longValue();
                spineDao.linkOpportunityOrg(oppRefs.get(0), orgId);
                return orgId;
            }
        }
        return null;
    }

    private void requireRead(Caller c) {
        if (c == null || c.roles().isEmpty()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Sign in with an authorised Deal Studio role.");
        }
        policy.requireAnyScreen(ALLOWED_SCREENS, c.roles());
    }

    private void requireWrite(Caller c) {
        requireRead(c);
        boolean allowed = c.roles().stream().anyMatch(WRITE_ROLES::contains);
        if (!allowed) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Your role has read-only access to engagement records.");
        }
    }

    private static Instant parseInstant(Object v) {
        String s = blankNull(v);
        if (s == null) return null;
        try {
            return Instant.parse(s);
        } catch (Exception e) {
            return null;
        }
    }

    private static List<String> extractStringList(Object v) {
        List<String> out = new ArrayList<>();
        if (v instanceof List<?> list) {
            for (Object item : list) {
                String s = blankNull(item);
                if (s != null) out.add(s);
            }
        }
        return out;
    }

    private static List<Long> extractLongList(Object v) {
        List<Long> out = new ArrayList<>();
        if (v instanceof List<?> list) {
            for (Object item : list) {
                if (item instanceof Number n) out.add(n.longValue());
            }
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> extractMapList(Object v) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (v instanceof List<?> list) {
            for (Object item : list) {
                if (item instanceof Map<?, ?> m) out.add((Map<String, Object>) m);
            }
        }
        return out;
    }

    private static String required(Map<String, Object> body, String field, String detail) {
        String v = body == null ? null : blankNull(body.get(field));
        if (v == null) throw new ApiException(ErrorCode.VAL_REQ, detail, field);
        return v;
    }

    private static String blankNull(Object v) {
        if (v == null) return null;
        String s = String.valueOf(v).trim();
        return s.isEmpty() ? null : s;
    }
}
