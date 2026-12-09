package com.intellect.dealstudio.room;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.workflow.WorkflowStore;

/** Prospect-facing Deal Room API. Every operation resolves a current invitation-backed guest session first. */
@Service
public class RoomService {
    private static final String DOC = "room";
    private static final String TELEMETRY_DOC = "room_telemetry";
    private static final String PURSUIT_DOC = "pursuit";
    private static final String DEFAULT_PUBLIC_ROOM_ID = "ROOM-1001";
    private static final String DEFAULT_PURSUIT_ROOM_ID = "RM-AH-2027";
    private static final String BUSINESS_DATE = "2027-01-11";
    private static final int BASE_WEEKS = 16;
    private static final int MAX_QUESTION = 2000;
    private static final Pattern COLOR = Pattern.compile("^#[0-9a-fA-F]{6}$");
    private static final Set<String> HOSTINGS = Set.of("saas", "dedicated-cloud", "private-vpc");
    private static final Set<String> REGIONS = Set.of("uk-london", "eu-frankfurt", "ch-zurich");
    private static final Set<String> DATABASES = Set.of("managed-ha", "dedicated-oracle", "multi-region");
    private static final Set<String> RESILIENCES = Set.of("standard-995", "high-999", "active-active-9999");
    private static final Set<String> ENVIRONMENTS = Set.of("prod-uat", "prod-uat-sit", "prod-uat-sit-dr");
    private static final Set<String> TOPICS = Set.of("product", "technical", "commercial", "plan");

    private final WorkflowStore store;
    private final RoomSessionService sessions;
    private final Clock clock;

    public RoomService(WorkflowStore store, RoomSessionService sessions, Clock clock) {
        this.store = store;
        this.sessions = sessions;
        this.clock = clock;
    }

    @Transactional
    public Map<String, Object> getRoom(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-01", false);
        Map<String, Object> d = db(roomId);
        recordTelemetry(guest, "section_visit", "Executive overview");
        Map<String, Object> out = copy(map(d.get("home")));
        out.put("snapshot", d.get("snapshot"));
        List<Map<String, Object>> steps = records(map(d.get("plan")).get("steps"));
        steps.stream().filter(s -> !bool(s.get("done"))).findFirst().ifPresent(s ->
                out.put("nextStep", project(s, "id", "title", "due", "side", "owner")));
        return out;
    }

    @Transactional
    public Map<String, Object> listRequirements(String roomId, String authorization, String area, String code, String query) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-04", false);
        Map<String, Object> d = db(roomId);
        recordTelemetry(guest, "section_visit", "Requirements fit");
        String persona = text(guest.get("persona"));
        if (area != null && !Set.of("business", "technical").contains(area)) throw fault("VAL-RANGE", "Choose business or technical.", "area");
        List<Map<String, Object>> mine = records(d.get("requirements")).stream()
                .filter(r -> !"PIT".equals(persona) || "technical".equals(r.get("area"))).toList();
        List<Map<String, Object>> scale = records(d.get("scale"));
        if (code != null && scale.stream().noneMatch(c -> code.equals(c.get("code")))) throw fault("VAL-RANGE", "That code is not on your scale.", "code");
        String q = query == null ? "" : query.trim().toLowerCase();
        List<Map<String, Object>> items = mine.stream().filter(r -> (area == null || area.equals(r.get("area")))
                        && (code == null || code.equals(r.get("code")))
                        && (q.isBlank() || (text(r.get("ref")) + " " + text(map(r.get("section")).get("name")) + " "
                        + text(r.get("requirement")) + " " + text(r.get("answer"))).toLowerCase().contains(q)))
                .toList();
        List<Map<String, Object>> byCode = scale.stream().map(c -> {
            Map<String, Object> item = copy(c);
            item.put("count", (int) mine.stream().filter(r -> Objects.equals(r.get("code"), c.get("code"))).count());
            return item;
        }).toList();
        return map("snapshot", d.get("snapshot"), "scale", scale,
                "summary", map("total", mine.size(), "byCode", byCode),
                "areas", "PIT".equals(persona) ? List.of("technical") : List.of("business", "technical"),
                "items", items, "total", items.size());
    }

    @Transactional
    public Map<String, Object> listJourneys(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-02", false);
        Map<String, Object> d = db(roomId);
        recordTelemetry(guest, "section_visit", "How it works");
        Set<String> refs = sharedRefs(d);
        List<Map<String, Object>> journeys = records(d.get("journeys")).stream().map(j -> {
            Map<String, Object> out = copy(j);
            out.put("requirements", values(j.get("requirements")).stream().filter(r -> refs.contains(text(r))).toList());
            return out;
        }).toList();
        return map("snapshot", d.get("snapshot"), "opportunity", d.get("opportunity"), "items", journeys);
    }

    @Transactional
    public Map<String, Object> getFeatures(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-05", false);
        recordTelemetry(guest, "click", "Reviewed feature selection");
        return board(db(roomId), guest);
    }

    @Transactional
    public Map<String, Object> updateSelection(String roomId, String authorization, String match, Map<String, Object> body) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-05", true);
        Map<String, Object> d = db(roomId);
        Map<String, Object> old = map(d.get("selection"));
        checkVersion(match, old.get("version"), body.get("version"));
        Object raw = body.get("featureIds");
        if (!(raw instanceof List<?> ids)) throw fault("VAL-REQ", "Send the features you picked.", "featureIds");
        if (ids.size() > 100) throw fault("VAL-LEN", "That is more features than the catalogue holds.", "featureIds");
        List<Map<String, Object>> features = records(d.get("features"));
        Set<String> known = new HashSet<>();
        features.forEach(f -> known.add(text(f.get("id"))));
        LinkedHashSet<String> optional = new LinkedHashSet<>();
        for (Object id : ids) {
            if (!(id instanceof String s) || !known.contains(s)) throw fault("VAL-UNKNOWN", "One of the features is not in this room.", "featureIds");
            Map<String, Object> f = feature(d, s);
            if ("optional".equals(f.get("kind"))) optional.add(s);
        }
        for (String id : optional) {
            for (Object requirement : values(feature(d, id).get("requires"))) {
                String need = text(requirement);
                Map<String, Object> required = feature(d, need);
                if ("optional".equals(required.get("kind")) && !optional.contains(need)) {
                    throw new RoomFault("ROOM-REQUIRES", text(feature(d, id).get("name")) + " needs " + text(required.get("name")) + ". Add both.",
                            "featureIds", Map.of("feature", text(feature(d, id).get("name")), "needs", text(required.get("name"))));
                }
            }
        }
        Map<String, Object> next = map("featureIds", new ArrayList<>(optional), "version", number(old.get("version"), 1) + 1,
                "updatedBy", guest.get("name"), "updatedAt", clock.instant().toString());
        d.put("selection", next);
        save(roomId, d, guest, "room.selection.updated", Map.of("features", optional.size()));
        recordTelemetry(guest, "click", "Updated scope to " + optional.size() + " optional features");
        return board(d, guest);
    }

    @Transactional
    public Map<String, Object> listQuestions(String roomId, String authorization) {
        Map<String, Object> d = openDb(authorization, roomId, "DR-ROOM-09", false);
        List<Map<String, Object>> questions = records(d.get("questions")).stream()
                .sorted(Comparator.comparing((Map<String, Object> q) -> text(q.get("askedAt"))).thenComparing(q -> number(q.get("id"), 0)).reversed())
                .map(RoomService::questionView).toList();
        return map("items", questions, "total", questions.size());
    }

    @Transactional
    public Map<String, Object> askQuestion(String roomId, String authorization, String key, Map<String, Object> body) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-09", true);
        if (key == null || key.isBlank()) throw fault("VAL-REQ", "Send an Idempotency-Key.", "Idempotency-Key");
        if (key.length() > 200) throw fault("VAL-LEN", "The request key is too long.", "Idempotency-Key");
        String text = body.get("text") instanceof String s ? s.trim() : "";
        if (text.isEmpty()) throw fault("VAL-REQ", "Write your question.", "text");
        if (text.length() > MAX_QUESTION) throw fault("VAL-LEN", "Keep your question under 2000 characters.", "text");
        String topic = text(body.get("topic"));
        if (!TOPICS.contains(topic)) throw fault("VAL-RANGE", "Choose what your question is about.", "topic");
        Map<String, Object> d = db(roomId);
        String fingerprint = hash(text + "\n" + topic);
        Map<String, Object> idempotency = map(d.get("questionIdempotency"));
        Object previous = idempotency.get(text(guest.get("guestId")) + ":" + key);
        if (previous instanceof Map<?, ?> record) {
            if (!fingerprint.equals(record.get("fingerprint"))) throw fault("VAL-RANGE", "This request key was used for different input.", "Idempotency-Key");
            long existingId = number(record.get("id"), -1);
            return records(d.get("questions")).stream().filter(q -> number(q.get("id"), 0) == existingId)
                    .map(RoomService::questionView).findFirst().orElseThrow(() -> fault("VAL-RANGE", "This request key cannot be replayed.", "Idempotency-Key"));
        }
        List<Map<String, Object>> questions = records(d.get("questions"));
        long nextId = questions.stream().mapToLong(q -> number(q.get("id"), 0)).max().orElse(0) + 1;
        Map<String, Object> question = map("id", nextId, "topic", topic, "text", text,
                "askedBy", map("name", guest.get("name"), "role", guest.get("roleTitle")),
                "askedAt", clock.instant().toString());
        questions.add(question);
        idempotency.put(text(guest.get("guestId")) + ":" + key, map("fingerprint", fingerprint, "id", nextId));
        d.put("questions", questions);
        d.put("questionIdempotency", idempotency);
        save(roomId, d, guest, "room.question.asked", Map.of("questionId", nextId, "topic", topic));
        recordTelemetry(guest, "click", "Asked a " + topic + " question");
        return questionView(question);
    }

    @Transactional
    public Map<String, Object> getPlan(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-10", false);
        recordTelemetry(guest, "click", "Opened the delivery plan");
        return planView(db(roomId), guest);
    }

    @Transactional
    public Map<String, Object> tickStep(String roomId, String stepId, String authorization, String match, boolean done) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-10", true);
        Map<String, Object> d = db(roomId);
        Map<String, Object> plan = map(d.get("plan"));
        checkVersion(match, plan.get("version"), null);
        List<Map<String, Object>> steps = records(plan.get("steps"));
        Map<String, Object> step = steps.stream().filter(s -> stepId.equals(s.get("id"))).findFirst()
                .orElseThrow(() -> fault("NOT-FOUND", "That step is not in your plan."));
        if (!"bank".equals(step.get("side"))) throw fault("ROOM-STEP-OWNER", "We tick our own steps. Ask us if one looks stuck.");
        if (bool(step.get("done")) == done) throw fault("ROOM-STEP-STATE", done ? "This step is already done." : "This step is still open.");
        if (done) {
            step.put("done", true);
            step.put("doneBy", guest.get("name"));
            step.put("doneAt", clock.instant().toString());
        } else {
            step.keySet().removeIf(k -> Set.of("doneBy", "doneAt").contains(k));
            step.put("done", false);
        }
        plan.put("version", number(plan.get("version"), 1) + 1);
        d.put("plan", plan);
        save(roomId, d, guest, done ? "room.plan.step.completed" : "room.plan.step.reopened", Map.of("stepId", stepId));
        recordTelemetry(guest, "click", (done ? "Completed plan step: " : "Reopened plan step: ") + text(step.get("title")));
        return planView(d, guest);
    }

    @Transactional
    public Map<String, Object> getCapabilities(String roomId, String authorization) {
        Map<String, Object> d = openDb(authorization, roomId, "DR-ROOM-03", false);
        Set<String> refs = sharedRefs(d);
        List<Map<String, Object>> domains = records(d.get("capabilityDomains")).stream().map(domain -> {
            Map<String, Object> out = copy(domain);
            out.put("capabilities", records(domain.get("capabilities")).stream().map(cap -> {
                Map<String, Object> c = copy(cap);
                c.put("requirements", values(cap.get("requirements")).stream().filter(r -> refs.contains(text(r))).toList());
                return c;
            }).toList());
            return out;
        }).toList();
        return map("snapshot", d.get("snapshot"), "domains", domains);
    }

    @Transactional
    public Map<String, Object> getBrand(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-06", false);
        Map<String, Object> d = db(roomId);
        return brandView(d, guest);
    }

    @Transactional
    public Map<String, Object> updateBrand(String roomId, String authorization, String match, Map<String, Object> body) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-06", true);
        Map<String, Object> d = db(roomId);
        Map<String, Object> old = map(d.get("brand"));
        checkVersion(match, old.get("version"), null);
        String primary = text(body.get("primaryColor")).trim();
        String accent = text(body.get("accentColor")).trim();
        String logo = text(body.get("logoText")).trim();
        String palette = text(body.get("paletteId")).trim();
        if (!COLOR.matcher(primary).matches()) throw fault("VAL-RANGE", "Choose a valid primary hex colour.", "primaryColor");
        if (!COLOR.matcher(accent).matches()) throw fault("VAL-RANGE", "Choose a valid accent hex colour.", "accentColor");
        if (logo.isEmpty() || logo.length() > 60) throw fault("VAL-LEN", "Enter a short display name under 60 characters.", "logoText");
        if (palette.isEmpty()) palette = "custom";
        Map<String, Object> next = map("version", number(old.get("version"), 1) + 1, "bankName", old.get("bankName"),
                "primaryColor", primary, "accentColor", accent, "paletteId", palette, "logoText", logo,
                "updatedBy", guest.get("name"), "updatedAt", clock.instant().toString());
        Object logoData = body.get("logoDataUrl");
        if (logoData instanceof String data && data.startsWith("data:image/") && data.length() <= 350_000) next.put("logoDataUrl", data);
        d.put("brand", next);
        save(roomId, d, guest, "room.brand.updated", Map.of("paletteId", palette));
        return brandView(d, guest);
    }

    @Transactional
    public Map<String, Object> getInfrastructure(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-07", false);
        recordTelemetry(guest, "section_visit", "Security & hosting");
        return infrastructureView(db(roomId), guest);
    }

    @Transactional
    public Map<String, Object> updateInfrastructure(String roomId, String authorization, String match, Map<String, Object> body) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-07", true);
        Map<String, Object> d = db(roomId);
        Map<String, Object> old = map(d.get("infrastructure"));
        checkVersion(match, old.get("version"), null);
        String hosting = text(body.get("hosting")), region = text(body.get("region")), database = text(body.get("database"));
        String resilience = text(body.get("resilience")), environments = text(body.get("environments"));
        if (!HOSTINGS.contains(hosting)) throw fault("VAL-RANGE", "Choose a hosting option.", "hosting");
        if (!REGIONS.contains(region)) throw fault("VAL-RANGE", "Choose a region.", "region");
        if (!DATABASES.contains(database)) throw fault("VAL-RANGE", "Choose a database option.", "database");
        if (!RESILIENCES.contains(resilience)) throw fault("VAL-RANGE", "Choose a resilience level.", "resilience");
        if (!ENVIRONMENTS.contains(environments)) throw fault("VAL-RANGE", "Choose an environment set.", "environments");
        int advisers = integer(body.get("advisers"), "advisers", 25, 1000);
        int clients = integer(body.get("clients"), "clients", 5000, 250000);
        Map<String, Object> choices = map("hosting", hosting, "region", region, "database", database,
                "advisers", advisers, "clients", clients, "resilience", resilience, "environments", environments);
        Map<String, Object> next = map("version", number(old.get("version"), 1) + 1, "choices", choices,
                "updatedBy", guest.get("name"), "updatedAt", clock.instant().toString());
        d.put("infrastructure", next);
        save(roomId, d, guest, "room.infrastructure.updated", Map.of("hosting", hosting, "region", region));
        recordTelemetry(guest, "click", "Updated hosting profile (" + hosting + " · " + region + ")");
        return infrastructureView(d, guest);
    }

    @Transactional
    public Map<String, Object> getDocuments(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-08", false);
        recordTelemetry(guest, "section_visit", "Security & hosting");
        return documentsView(db(roomId), guest);
    }

    @Transactional
    public Map<String, Object> acceptNda(String roomId, String authorization, String match, Map<String, Object> body) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-08", true);
        Map<String, Object> d = db(roomId);
        Map<String, Object> nda = map(d.get("nda"));
        checkVersion(match, nda.get("version"), null);
        if (bool(nda.get("accepted"))) throw fault("ROOM-NDA-STATE", "The confidentiality agreement is already signed.");
        String signer = text(body.get("signerName")).trim();
        if (signer.length() < 2 || signer.length() > 120) throw fault("VAL-REQ", "Enter your full name to sign.", "signerName");
        nda.put("version", number(nda.get("version"), 1) + 1);
        nda.put("accepted", true);
        nda.put("acceptedBy", signer);
        nda.put("acceptedAt", clock.instant().toString());
        d.put("nda", nda);
        save(roomId, d, guest, "room.nda.accepted", Map.of("signerName", signer));
        recordTelemetry(guest, "click", "Signed mutual confidentiality agreement");
        return documentsView(d, guest);
    }

    @Transactional
    public Map<String, Object> downloadDocument(String roomId, String docId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-08", false);
        Map<String, Object> d = db(roomId);
        List<Map<String, Object>> documents = records(d.get("documents"));
        Map<String, Object> doc = documents.stream().filter(x -> docId.equals(x.get("id"))).findFirst()
                .orElseThrow(() -> fault("NOT-FOUND", "That document is not in this room."));
        if (bool(doc.get("requiresNda")) && !bool(map(d.get("nda")).get("accepted"))) {
            throw fault("ROOM-NDA-REQUIRED", "Accept the confidentiality agreement before downloading the security pack.");
        }
        String at = clock.instant().toString();
        doc.put("downloads", number(doc.get("downloads"), 0) + 1);
        doc.put("lastDownloadedAt", at);
        save(roomId, d, guest, "room.document.downloaded", Map.of("documentId", docId));
        recordTelemetry(guest, "download", "Downloaded " + text(doc.get("title")));
        return map("id", docId, "title", doc.get("title"), "fileName", doc.get("fileName"),
                "contentSummary", text(doc.get("title")) + "\nPrepared for " + text(map(d.get("home")).get("bank")) + "\n\n"
                        + text(doc.get("summary")) + "\nDownloaded: " + at + "\n", "downloadedAt", at);
    }

    @Transactional
    public Map<String, Object> getProposal(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-11", false);
        recordTelemetry(guest, "section_visit", "Commercial proposal");
        return proposalView(db(roomId), guest);
    }

    @Transactional
    public Map<String, Object> requestProposalChange(String roomId, String authorization, String match, Map<String, Object> body) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-11", true);
        Map<String, Object> d = db(roomId);
        Map<String, Object> proposal = map(d.get("proposal"));
        checkVersion(match, proposal.get("version"), null);
        if ("accepted".equals(proposal.get("status"))) throw fault("ROOM-PROPOSAL-STATE", "This proposal is already accepted.");
        String note = text(body.get("note")).trim();
        if (note.isEmpty() || note.length() > 1500) throw fault("VAL-REQ", "Write the change you would like us to make.", "note");
        proposal.put("version", number(proposal.get("version"), 1) + 1);
        proposal.put("status", "change_requested");
        proposal.put("changeRequest", map("note", note, "by", guest.get("name"), "at", clock.instant().toString()));
        d.put("proposal", proposal);
        save(roomId, d, guest, "room.proposal.change_requested", Map.of());
        recordTelemetry(guest, "click", "Requested a proposal revision");
        return proposalView(d, guest);
    }

    @Transactional
    public Map<String, Object> acceptProposal(String roomId, String authorization, String match, Map<String, Object> body) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-11", true);
        Map<String, Object> d = db(roomId);
        Map<String, Object> proposal = map(d.get("proposal"));
        checkVersion(match, proposal.get("version"), null);
        if ("accepted".equals(proposal.get("status"))) throw fault("ROOM-PROPOSAL-STATE", "This proposal is already accepted.");
        String note = text(body.get("note")).trim();
        if (note.length() > 500) throw fault("VAL-LEN", "Keep your note under 500 characters.", "note");
        proposal.put("version", number(proposal.get("version"), 1) + 1);
        proposal.put("status", "accepted");
        Map<String, Object> accepted = map("by", guest.get("name"), "at", clock.instant().toString());
        if (!note.isBlank()) accepted.put("note", note);
        proposal.put("accepted", accepted);
        d.put("proposal", proposal);
        save(roomId, d, guest, "room.proposal.accepted", Map.of());
        recordTelemetry(guest, "click", "Accepted commercial proposal");
        return proposalView(d, guest);
    }

    @Transactional
    public Map<String, Object> getSandbox(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-12", false);
        recordTelemetry(guest, "click", "Viewed sandbox readiness");
        return sandboxView(db(roomId), guest);
    }

    @Transactional
    public Map<String, Object> launchSandbox(String roomId, String authorization, Map<String, Object> body) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-13", true);
        Map<String, Object> d = db(roomId);
        String roleId = text(body.get("roleId"));
        Map<String, Object> role = records(map(d.get("sandbox")).get("roles")).stream()
                .filter(r -> roleId.equals(r.get("id"))).findFirst().orElseThrow(() -> fault("VAL-UNKNOWN", "Choose one of the evaluation roles.", "roleId"));
        Map<String, Object> sandbox = map(d.get("sandbox"));
        sandbox.put("version", number(sandbox.get("version"), 1) + 1);
        sandbox.put("lastLaunch", map("roleId", roleId, "roleTitle", role.get("title"), "by", guest.get("name"), "at", clock.instant().toString()));
        d.put("sandbox", sandbox);
        save(roomId, d, guest, "room.sandbox.launched", Map.of("roleId", roleId));
        recordTelemetry(guest, "click", "Launched evaluation sandbox as " + text(role.get("title")));
        return sandboxView(d, guest);
    }

    private Map<String, Object> openDb(String authorization, String roomId, String screen, boolean write) {
        open(authorization, roomId, screen, write);
        return db(roomId);
    }

    private Map<String, Object> open(String authorization, String roomId, String screen, boolean write) {
        Map<String, Object> guest = sessions.require(authorization, roomId);
        String mode = mode(screen, text(guest.get("persona")));
        if (mode == null) throw fault("ACCESS-SCREEN", "This page is not part of your invitation.");
        if (write && !"work".equals(mode)) throw fault("ROOM-READ-ONLY", "You can read this page, but changes are made by a colleague.");
        return guest;
    }

    private Map<String, Object> board(Map<String, Object> d, Map<String, Object> guest) {
        List<Map<String, Object>> items = records(d.get("features")).stream().map(f -> {
            Map<String, Object> out = copy(f);
            out.put("covers", values(f.get("covers")).stream().filter(r -> sharedRefs(d).contains(text(r))).toList());
            return out;
        }).toList();
        return map("snapshot", d.get("snapshot"), "groups", d.get("featureGroups"), "items", items,
                "selection", d.get("selection"), "scope", scope(d), "access",
                map("selection", "PBE".equals(guest.get("persona")) ? "edit" : "read"));
    }

    private Map<String, Object> planView(Map<String, Object> d, Map<String, Object> guest) {
        boolean works = "PSP".equals(guest.get("persona"));
        List<Map<String, Object>> steps = records(map(d.get("plan")).get("steps")).stream().map(s -> {
            Map<String, Object> step = copy(s);
            step.put("canTick", works && "bank".equals(s.get("side")));
            return step;
        }).toList();
        return map("version", map(d.get("plan")).get("version"), "businessDate", BUSINESS_DATE, "steps", steps);
    }

    private Map<String, Object> brandView(Map<String, Object> d, Map<String, Object> guest) {
        Map<String, Object> out = copy(map(d.get("brand")));
        out.put("palettes", d.get("brandPalettes"));
        out.put("access", map("brand", "PBE".equals(guest.get("persona")) ? "edit" : "read"));
        return out;
    }

    private Map<String, Object> infrastructureView(Map<String, Object> d, Map<String, Object> guest) {
        Map<String, Object> infra = map(d.get("infrastructure"));
        return map("version", infra.get("version"), "choices", infra.get("choices"),
                "pickedFeatureIds", map(d.get("selection")).get("featureIds"),
                "updatedBy", infra.get("updatedBy"), "updatedAt", infra.get("updatedAt"),
                "estimate", estimate(map(infra.get("choices")), values(map(d.get("selection")).get("featureIds")).stream().map(RoomService::text).toList()),
                "access", map("infrastructure", "PIT".equals(guest.get("persona")) ? "edit" : "read"));
    }

    private Map<String, Object> documentsView(Map<String, Object> d, Map<String, Object> guest) {
        Map<String, Object> nda = copy(map(d.get("nda")));
        nda.put("canAccept", "PIT".equals(guest.get("persona")) && !bool(nda.get("accepted")));
        return map("snapshot", d.get("snapshot"), "nda", nda, "items", d.get("documents"));
    }

    private Map<String, Object> proposalView(Map<String, Object> d, Map<String, Object> guest) {
        Map<String, Object> proposal = map(d.get("proposal"));
        Map<String, Object> infra = map(d.get("infrastructure"));
        Map<String, Object> choices = map(infra.get("choices"));
        Map<String, Object> estimate = estimate(choices, values(map(d.get("selection")).get("featureIds")).stream().map(RoomService::text).toList());
        Map<String, Object> scope = scope(d);
        List<String> picked = values(map(d.get("selection")).get("featureIds")).stream().map(RoomService::text)
                .map(id -> text(feature(d, id).get("name"))).toList();
        String host = Map.of("saas", "Managed SaaS", "dedicated-cloud", "Dedicated UK cloud", "private-vpc", "Private VPC in your cloud").get(text(choices.get("hosting")));
        String region = Map.of("uk-london", "UK London", "eu-frankfurt", "EU Frankfurt", "ch-zurich", "Switzerland Zurich").get(text(choices.get("region")));
        String db = Map.of("managed-ha", "Managed high-availability database", "dedicated-oracle", "Dedicated Oracle cluster", "multi-region", "Multi-region replicated database").get(text(choices.get("database")));
        Map<String, Object> current = map("featuresInScope", scope.get("features"), "optionalPicked", picked,
                "weeksToGoLive", scope.get("weeks"), "infrastructureSummary", host + " in " + region + ", " + db + ", "
                        + choices.get("advisers") + " advisers", "monthlyHosting", estimate.get("monthlyHosting"),
                "annualPlatform", estimate.get("annualPlatform"), "implementationOnce", estimate.get("implementationOnce"),
                "yearOneTotal", estimate.get("yearOneTotal"), "phases", proposal.get("phases"), "assumptions", proposal.get("assumptions"));
        List<Map<String, Object>> versions = records(proposal.get("versions")).stream().map(v -> {
            Map<String, Object> out = copy(v);
            if (number(v.get("number"), 0) == 2) {
                out.put("yearOneTotal", estimate.get("yearOneTotal"));
                out.put("weeks", scope.get("weeks"));
            }
            return out;
        }).toList();
        Map<String, Object> out = map("version", proposal.get("version"), "ref", proposal.get("ref"), "status", proposal.get("status"),
                "validUntil", proposal.get("validUntil"), "currency", estimate.get("currency"), "summary", proposal.get("summary"),
                "versions", versions, "current", current,
                "access", map("decide", "PSP".equals(guest.get("persona")) ? "edit" : "read", "showCommercials", true));
        if (proposal.containsKey("changeRequest")) out.put("changeRequest", proposal.get("changeRequest"));
        if (proposal.containsKey("accepted")) out.put("accepted", proposal.get("accepted"));
        return out;
    }

    private Map<String, Object> sandboxView(Map<String, Object> d, Map<String, Object> guest) {
        Map<String, Object> sandbox = map(d.get("sandbox"));
        Map<String, Object> choices = map(map(d.get("infrastructure")).get("choices"));
        String region = Map.of("uk-london", "UK London", "eu-frankfurt", "EU Frankfurt", "ch-zurich", "Switzerland Zurich").get(text(choices.get("region")));
        List<String> included = records(d.get("features")).stream()
                .filter(f -> "platform".equals(f.get("kind")) || values(map(d.get("selection")).get("featureIds")).contains(f.get("id")))
                .map(f -> text(f.get("name"))).toList();
        Map<String, Object> out = map("version", sandbox.get("version"), "status", "ready", "progressPct", 100,
                "targetDate", "2027-01-20", "environmentUrl", "https://ashcombe-eval.sandbox.emach.example",
                "region", region, "brandApplied", map("bankName", map(d.get("brand")).get("logoText"),
                        "primaryColor", map(d.get("brand")).get("primaryColor"), "accentColor", map(d.get("brand")).get("accentColor")),
                "includedFeatures", included, "stages", sandbox.get("stages"),
                "dataPack", map("households", 120, "portfolios", 340, "accounts", 510, "instruments", 480),
                "roles", sandbox.get("roles"), "access", map("launch", "work"));
        if (sandbox.containsKey("lastLaunch")) out.put("lastLaunch", sandbox.get("lastLaunch"));
        return out;
    }

    private Map<String, Object> scope(Map<String, Object> d) {
        List<Map<String, Object>> features = records(d.get("features"));
        List<String> selected = values(map(d.get("selection")).get("featureIds")).stream().map(RoomService::text).toList();
        List<Map<String, Object>> included = features.stream().filter(f -> "platform".equals(f.get("kind")) || selected.contains(f.get("id"))).toList();
        Set<String> covered = new HashSet<>();
        Set<String> refs = sharedRefs(d);
        for (Map<String, Object> f : included) for (Object r : values(f.get("covers"))) if (refs.contains(text(r))) covered.add(text(r));
        int picked = (int) included.stream().filter(f -> "optional".equals(f.get("kind"))).count();
        int weeks = BASE_WEEKS + included.stream().mapToInt(f -> number(f.get("weeks"), 0)).sum();
        return map("features", included.size(), "picked", picked, "weeks", weeks, "covered", covered.size(), "shared", refs.size());
    }

    private Map<String, Object> estimate(Map<String, Object> choices, List<String> pickedFeatureIds) {
        String hosting = text(choices.get("hosting")), database = text(choices.get("database"));
        String resilience = text(choices.get("resilience")), environments = text(choices.get("environments"));
        int hostingBase = Map.of("saas", 4200, "dedicated-cloud", 6800, "private-vpc", 8400).get(hosting);
        int dbAdd = Map.of("managed-ha", 1200, "dedicated-oracle", 2900, "multi-region", 4100).get(database);
        int resAdd = Map.of("standard-995", 0, "high-999", 1400, "active-active-9999", 3600).get(resilience);
        int envAdd = Map.of("prod-uat", 0, "prod-uat-sit", 900, "prod-uat-sit-dr", 2200).get(environments);
        int advisers = number(choices.get("advisers"), 0), clients = number(choices.get("clients"), 0);
        int monthly = hostingBase + dbAdd + resAdd + envAdd + (int) Math.round(advisers * 14 + (clients / 1000.0) * 32);
        int annual = 180000 + pickedFeatureIds.size() * 18000 + advisers * 180;
        int once = 145000 + pickedFeatureIds.size() * 14000 + ("private-vpc".equals(hosting) ? 25000 : 0);
        String rto = Map.of("standard-995", "4 hours", "high-999", "30 mins", "active-active-9999", "Under 2 mins").get(resilience);
        String rpo = Map.of("standard-995", "1 hour", "high-999", "5 mins", "active-active-9999", "Zero data loss").get(resilience);
        boolean residency = "uk-london".equals(choices.get("region"));
        return map("currency", "GBP", "monthlyHosting", monthly, "annualPlatform", annual,
                "implementationOnce", once, "yearOneTotal", monthly * 12 + annual + once, "rto", rto, "rpo", rpo,
                "residencyOk", residency, "residencyNote", residency
                        ? "UK London satisfies your FCA and UK GDPR residency requirement."
                        : "Non-UK region selected. Switch to UK London to meet your UK data residency policy.");
    }

    private Set<String> sharedRefs(Map<String, Object> d) {
        Set<String> refs = new LinkedHashSet<>();
        records(d.get("requirements")).forEach(r -> refs.add(text(r.get("ref"))));
        return refs;
    }

    private static Map<String, Object> questionView(Map<String, Object> q) {
        Map<String, Object> out = copy(q);
        out.put("status", q.containsKey("answer") ? "answered" : "waiting");
        return out;
    }

    private static Map<String, Object> feature(Map<String, Object> d, String id) {
        return records(d.get("features")).stream().filter(f -> id.equals(f.get("id")))
                .findFirst().orElseThrow(() -> fault("VAL-UNKNOWN", "One of the features is not in this room.", "featureIds"));
    }

    /** Staff-authorized live room scope snapshot for Proposal Builder, Sandbox Request, and Assisted Mode. */
    @Transactional(readOnly = true)
    public Map<String, Object> staffScope(String roomId) {
        Map<String, Object> d = db(roomId);
        Map<String, Object> home = copy(map(d.get("home")));
        home.put("id", roomId);
        home.put("snapshot", d.get("snapshot"));
        Map<String, Object> readOnlyGuest = map("persona", "PSP");
        return map("room", home, "board", board(d, readOnlyGuest), "infrastructure", infrastructureView(d, readOnlyGuest));
    }

    /** Assisted Mode (DS-SEL-03): allows a sales lead to update a room's feature selection & infrastructure on the prospect's behalf. */
    @Transactional
    public Map<String, Object> assistedUpdate(Caller caller, String roomId, Map<String, Object> body) {
        Map<String, Object> d = db(roomId);
        if (body.get("featureIds") instanceof List<?> ids) {
            List<Map<String, Object>> features = records(d.get("features"));
            Set<String> known = new HashSet<>();
            features.forEach(f -> known.add(text(f.get("id"))));
            LinkedHashSet<String> optional = new LinkedHashSet<>();
            for (Object id : ids) {
                if (!(id instanceof String s) || !known.contains(s)) throw new ApiException(ErrorCode.VAL_RANGE, "One of the features is not in this room.");
                if ("optional".equals(feature(d, s).get("kind"))) optional.add(s);
            }
            for (String id : optional) {
                for (Object requirement : values(feature(d, id).get("requires"))) {
                    String need = text(requirement);
                    Map<String, Object> req = feature(d, need);
                    if ("optional".equals(req.get("kind")) && !optional.contains(need)) {
                        throw new ApiException(ErrorCode.VAL_RANGE, text(feature(d, id).get("name")) + " needs " + text(req.get("name")) + ". Add both.");
                    }
                }
            }
            Map<String, Object> oldSel = map(d.get("selection"));
            d.put("selection", map("featureIds", new ArrayList<>(optional), "version", number(oldSel.get("version"), 1) + 1,
                    "updatedBy", caller.displayName() + " (assisted)", "updatedAt", clock.instant().toString()));
        }
        if (body.get("infrastructure") instanceof Map<?, ?> rawInfra) {
            @SuppressWarnings("unchecked")
            Map<String, Object> infraBody = (Map<String, Object>) rawInfra;
            Map<String, Object> oldInfra = map(d.get("infrastructure"));
            Map<String, Object> currentChoices = copy(map(oldInfra.get("choices")));
            String hosting = text(infraBody.getOrDefault("hosting", currentChoices.get("hosting")));
            String region = text(infraBody.getOrDefault("region", currentChoices.get("region")));
            String database = text(infraBody.getOrDefault("database", currentChoices.get("database")));
            String resilience = text(infraBody.getOrDefault("resilience", currentChoices.get("resilience")));
            String environments = text(infraBody.getOrDefault("environments", currentChoices.get("environments")));
            if (!HOSTINGS.contains(hosting)) throw new ApiException(ErrorCode.VAL_RANGE, "Choose a hosting option.");
            if (!REGIONS.contains(region)) throw new ApiException(ErrorCode.VAL_RANGE, "Choose a region.");
            if (!DATABASES.contains(database)) throw new ApiException(ErrorCode.VAL_RANGE, "Choose a database option.");
            if (!RESILIENCES.contains(resilience)) throw new ApiException(ErrorCode.VAL_RANGE, "Choose a resilience level.");
            if (!ENVIRONMENTS.contains(environments)) throw new ApiException(ErrorCode.VAL_RANGE, "Choose an environment set.");
            int advisers = assistedInteger(infraBody.getOrDefault("advisers", currentChoices.get("advisers")), "advisers", 25, 1000);
            int clients = assistedInteger(infraBody.getOrDefault("clients", currentChoices.get("clients")), "clients", 5000, 250000);
            Map<String, Object> choices = map("hosting", hosting, "region", region, "database", database,
                    "advisers", advisers, "clients", clients, "resilience", resilience, "environments", environments);
            d.put("infrastructure", map("version", number(oldInfra.get("version"), 1) + 1, "choices", choices,
                    "updatedBy", caller.displayName() + " (assisted)", "updatedAt", clock.instant().toString()));
        }
        store.save(docKey(roomId), d);
        store.changed(caller, "room.assisted.updated", "DEAL_ROOM", roomId, Map.of("note", text(body.get("note"))));
        return staffScope(roomId);
    }

    private static int assistedInteger(Object value, String field, int min, int max) {
        if (!(value instanceof Number n)) throw new ApiException(ErrorCode.VAL_RANGE, "Choose a valid " + field + ".");
        int result = n.intValue();
        if (n.doubleValue() != result || result < min || result > max) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Choose between " + min + " and " + max + " " + field + ".");
        }
        return result;
    }

    private static String docKey(String roomId) {
        if (roomId == null || roomId.isBlank() || DEFAULT_PUBLIC_ROOM_ID.equals(roomId) || DEFAULT_PURSUIT_ROOM_ID.equals(roomId)) {
            return DOC;
        }
        return DOC + ":" + roomId;
    }

    private Map<String, Object> db(String roomId) {
        String key = docKey(roomId);
        return store.read(key, () -> seedRoomFor(roomId));
    }

    private Map<String, Object> seedRoomFor(String roomId) {
        Map<String, Object> base = store.fixture("room");
        if (DEFAULT_PUBLIC_ROOM_ID.equals(roomId) || DEFAULT_PURSUIT_ROOM_ID.equals(roomId)) return base;
        Map<String, Object> pursuit = store.read(PURSUIT_DOC, () -> store.fixture("pursuit"));
        Map<String, Object> match = records(pursuit.get("rooms")).stream()
                .filter(r -> roomId.equals(r.get("id"))).findFirst().orElse(null);
        if (match == null) return base;
        String bank = text(match.get("accountName"));
        String productLine = text(match.get("productLine"));
        base.put("roomId", roomId);
        base.put("pursuitRoomId", roomId);
        Map<String, Object> home = copy(map(base.get("home")));
        home.put("id", roomId);
        home.put("bank", bank);
        home.put("title", bank + " — " + (productLine.isBlank() ? "Digital Platform Evaluation" : productLine));
        base.put("home", home);
        Map<String, Object> brand = copy(map(base.get("brand")));
        brand.put("bankName", bank);
        brand.put("logoText", bank);
        if (match.get("primaryColor") != null) brand.put("primaryColor", match.get("primaryColor"));
        if (match.get("accentColor") != null) brand.put("accentColor", match.get("accentColor"));
        base.put("brand", brand);
        base.put("questions", new ArrayList<>());
        return base;
    }

    private void recordTelemetry(Map<String, Object> guest, String kind, String label) {
        String pursuitRoomId = text(guest.get("pursuitRoomId"));
        if (pursuitRoomId.isBlank()) pursuitRoomId = DEFAULT_PURSUIT_ROOM_ID;
        String at = clock.instant().toString();
        Map<String, Object> telemetry = store.read(TELEMETRY_DOC, () -> map("byRoom", new LinkedHashMap<>()));
        Map<String, Object> byRoom = map(telemetry.get("byRoom"));
        List<Map<String, Object>> list = new ArrayList<>(records(byRoom.get(pursuitRoomId)));
        list.add(0, map("id", "EV-LIVE-" + (list.size() + 1) + "-" + clock.millis(),
                "kind", kind, "label", label, "occurredAt", at, "person", text(guest.get("name"))));
        if (list.size() > 50) list = new ArrayList<>(list.subList(0, 50));
        byRoom.put(pursuitRoomId, list);
        telemetry.put("byRoom", byRoom);
        store.save(TELEMETRY_DOC, telemetry);

        // Also update the guest's lastVisitAt in pursuit so Studio's buying committee reflects live visits.
        String guestId = text(guest.get("guestId"));
        if (!guestId.isBlank()) {
            Map<String, Object> pursuit = store.read(PURSUIT_DOC, () -> store.fixture("pursuit"));
            String targetId = pursuitRoomId;
            boolean touched = false;
            for (Map<String, Object> room : records(pursuit.get("rooms"))) {
                if (!targetId.equals(room.get("id"))) continue;
                for (Map<String, Object> g : records(room.get("guests"))) {
                    if (guestId.equals(g.get("id"))) {
                        g.put("lastVisitAt", at);
                        touched = true;
                        break;
                    }
                }
            }
            if (touched) store.save(PURSUIT_DOC, pursuit);
        }
    }

    private void save(String roomId, Map<String, Object> d, Map<String, Object> guest, String action, Map<String, ?> detail) {
        store.save(docKey(roomId), d);
        Map<String, Object> auditDetail = new LinkedHashMap<>();
        auditDetail.putAll(detail);
        auditDetail.put("guestId", guest.get("guestId"));
        auditDetail.put("guestName", guest.get("name"));
        auditDetail.put("persona", guest.get("persona"));
        // This is explicitly a service actor; the real guest is in the event detail, never misrepresented as a staff Caller.
        Caller system = new Caller(0L, "system:deal-room-guest", "Deal Room guest API", "Guest action", List.of());
        store.changed(system, action, "DEAL_ROOM", text(guest.get("roomId")), auditDetail);
    }

    private static String mode(String screen, String persona) {
        return switch (screen) {
            case "DR-ROOM-01" -> Set.of("PBE", "PSP", "PIT", "PPR").contains(persona) ? "read" : null;
            case "DR-ROOM-02" -> Set.of("PBE", "PSP").contains(persona) ? "read" : null;
            case "DR-ROOM-03" -> "PBE".equals(persona) ? "read" : null;
            case "DR-ROOM-04" -> Set.of("PBE", "PIT", "PSP").contains(persona) ? "read" : null;
            case "DR-ROOM-05" -> "PBE".equals(persona) ? "work" : "PSP".equals(persona) ? "read" : null;
            case "DR-ROOM-06" -> "PBE".equals(persona) ? "work" : null;
            case "DR-ROOM-07" -> "PIT".equals(persona) ? "work" : "PSP".equals(persona) ? "read" : null;
            case "DR-ROOM-08" -> "PIT".equals(persona) ? "work" : "PPR".equals(persona) ? "read" : null;
            case "DR-ROOM-09" -> Set.of("PBE", "PIT", "PSP", "PPR").contains(persona) ? "work" : null;
            case "DR-ROOM-10" -> "PSP".equals(persona) ? "work" : "PBE".equals(persona) ? "read" : null;
            case "DR-ROOM-11" -> "PSP".equals(persona) ? "work" : Set.of("PPR", "PIT").contains(persona) ? "read" : null;
            case "DR-ROOM-12" -> Set.of("PBE", "PIT").contains(persona) ? "read" : null;
            case "DR-ROOM-13" -> Set.of("PBE", "PIT").contains(persona) ? "work" : null;
            default -> null;
        };
    }

    private static void checkVersion(String header, Object current, Object bodyVersion) {
        String expected = header == null ? "" : header.replace("\"", "").trim();
        if (expected.isBlank() && bodyVersion instanceof Number n) expected = Integer.toString(n.intValue());
        if (expected.isBlank() || !expected.equals(Objects.toString(current))) {
            throw fault("VERSION-STALE", "A colleague changed this a moment ago. We have loaded the latest.");
        }
    }

    private static int integer(Object value, String field, int min, int max) {
        if (!(value instanceof Number n)) throw fault("VAL-RANGE", "Choose a valid " + field + ".", field);
        int result = n.intValue();
        if (n.doubleValue() != result || result < min || result > max) throw fault("VAL-RANGE", "Choose between " + min + " and " + max + " " + field + ".", field);
        return result;
    }

    private static String hash(String value) {
        try { return java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8))); }
        catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    private static RoomFault fault(String code, String detail) { return new RoomFault(code, detail); }
    private static RoomFault fault(String code, String detail, String field) { return new RoomFault(code, detail, field); }

    private static boolean bool(Object value) { return Boolean.TRUE.equals(value); }
    private static int number(Object value, int fallback) { return value instanceof Number n ? n.intValue() : fallback; }
    private static String text(Object value) { return value == null ? "" : Objects.toString(value); }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object value) {
        return value instanceof Map<?, ?> m ? (Map<String, Object>) m : new LinkedHashMap<>();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> records(Object value) {
        if (!(value instanceof List<?> list)) return new ArrayList<>();
        return (List<Map<String, Object>>) list;
    }

    private static List<?> values(Object value) {
        return value instanceof List<?> list ? list : List.of();
    }

    private static Map<String, Object> map(Object... pairs) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) result.put((String) pairs[i], pairs[i + 1]);
        return result;
    }

    private static Map<String, Object> copy(Map<String, Object> value) { return new LinkedHashMap<>(value); }

    private static Map<String, Object> project(Map<String, Object> from, String... keys) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (String key : keys) if (from.containsKey(key)) out.put(key, from.get(key));
        return out;
    }
}
