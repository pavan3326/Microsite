package com.intellect.dealstudio.room;

import java.io.ByteArrayInputStream;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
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
import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.pursuit.PursuitDao;
import com.intellect.dealstudio.storage.DocumentObjectStorage;
import com.intellect.dealstudio.workflow.WorkflowStore;

/**
 * Deal Room workspace pages: capabilities, brand, hosting, documents, proposal and sandbox.
 * Who is calling, and what they may do on each page, comes from {@link RoomService#guestFor}, so these pages use
 * the same guest sign-in and the same screen policy as the rest of the room.
 *
 * <p>Persists each mutable area (brand, infrastructure, NDA, proposal, sandbox, fallback selection, and demo
 * documents) in its own relational table via {@link RoomWorkspaceDao} with per-record optimistic locking
 * ({@code VERSION_NO}), eliminating single-document concurrent edit conflicts across workspace pages.
 */
@Service
public class RoomWorkspaceService {
    private static final String DEMO_KEY = "ROOM-1001";
    private static final int BASE_WEEKS = 16;
    private static final Pattern COLOR = Pattern.compile("^#[0-9a-fA-F]{6}$");
    private static final Set<String> HOSTINGS = Set.of("saas", "dedicated-cloud", "private-vpc");
    private static final Set<String> REGIONS = Set.of("uk-london", "eu-frankfurt", "ch-zurich");
    private static final Set<String> DATABASES = Set.of("managed-ha", "dedicated-oracle", "multi-region");
    private static final Set<String> RESILIENCES = Set.of("standard-995", "high-999", "active-active-9999");
    private static final Set<String> ENVIRONMENTS = Set.of("prod-uat", "prod-uat-sit", "prod-uat-sit-dr");

    private static final long MAX_INLINE_JSON_BYTES = 2_000_000L;

    public record DocumentStream(String id, String title, String fileName, String mimeType, long sizeBytes,
                                 InputStream content) implements Closeable {
        @Override
        public void close() throws IOException {
            content.close();
        }
    }

    private final RoomWorkspaceDao dao;
    private final WorkflowStore store;
    private final RoomService rooms;
    private final RoomTelemetry telemetry;
    private final PursuitDao pursuit;
    private final DocumentObjectStorage objectStorage;
    private final Clock clock;
    private volatile Map<String, Object> cachedTemplate;

    public RoomWorkspaceService(RoomWorkspaceDao dao, WorkflowStore store, RoomService rooms, RoomTelemetry telemetry,
                                PursuitDao pursuit, DocumentObjectStorage objectStorage, Clock clock) {
        this.dao = dao;
        this.store = store;
        this.rooms = rooms;
        this.telemetry = telemetry;
        this.pursuit = pursuit;
        this.objectStorage = objectStorage;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getCapabilities(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-03", false);
        seen(guest, "section_visit", "Capability map");
        Map<String, Object> tpl = template();
        Set<String> refs = sharedRefs(tpl);
        List<Map<String, Object>> domains = records(tpl.get("capabilityDomains")).stream().map(domain -> {
            Map<String, Object> out = copy(domain);
            out.put("capabilities", records(domain.get("capabilities")).stream().map(cap -> {
                Map<String, Object> c = copy(cap);
                c.put("requirements", values(cap.get("requirements")).stream().filter(r -> refs.contains(text(r))).toList());
                return c;
            }).toList());
            return out;
        }).toList();
        return map("snapshot", tpl.get("snapshot"), "domains", domains);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getBrand(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-06", false);
        return brandView(brand(roomId), guest);
    }

    @Transactional
    public Map<String, Object> updateBrand(String roomId, String authorization, String match, Map<String, Object> body) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-06", true);
        String key = workspaceKey(roomId);
        Map<String, Object> old = dao.lockOrSeedBrand(key, seedBrand(roomId));
        int expectedVersion = number(old.get("version"), 1);
        checkVersion(match, expectedVersion, null);
        String primary = text(body.get("primaryColor")).trim();
        String accent = text(body.get("accentColor")).trim();
        String logo = text(body.get("logoText")).trim();
        String palette = text(body.get("paletteId")).trim();
        if (!COLOR.matcher(primary).matches()) throw fault("VAL-RANGE", "Choose a valid primary hex colour.", "primaryColor");
        if (!COLOR.matcher(accent).matches()) throw fault("VAL-RANGE", "Choose a valid accent hex colour.", "accentColor");
        if (logo.isEmpty() || logo.length() > 60) throw fault("VAL-LEN", "Enter a short display name under 60 characters.", "logoText");
        if (palette.isEmpty()) palette = "custom";
        Map<String, Object> next = map("version", expectedVersion + 1, "bankName", old.get("bankName"),
                "primaryColor", primary, "accentColor", accent, "paletteId", palette, "logoText", logo,
                "updatedBy", guest.get("name"), "updatedAt", clock.instant().toString());
        Object logoData = body.get("logoDataUrl");
        if (logoData instanceof String data && data.startsWith("data:image/") && data.length() <= 350_000) {
            next.put("logoDataUrl", data);
        }
        if (!dao.updateBrand(key, next, expectedVersion)) throw stale();
        recordGuestAction(guest, "room.brand.updated", Map.of("paletteId", palette));
        return brandView(next, guest);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getInfrastructure(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-07", false);
        seen(guest, "section_visit", "Security & hosting");
        return infrastructureView(infrastructure(roomId), selection(roomId), guest);
    }

    @Transactional
    public Map<String, Object> updateInfrastructure(String roomId, String authorization, String match, Map<String, Object> body) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-07", true);
        String key = workspaceKey(roomId);
        Map<String, Object> old = dao.lockOrSeedInfrastructure(key, seedInfrastructure());
        int expectedVersion = number(old.get("version"), 1);
        checkVersion(match, expectedVersion, null);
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
        Map<String, Object> next = map("version", expectedVersion + 1, "choices", choices,
                "updatedBy", guest.get("name"), "updatedAt", clock.instant().toString());
        if (!dao.updateInfrastructure(key, next, expectedVersion)) throw stale();
        recordGuestAction(guest, "room.infrastructure.updated", Map.of("hosting", hosting, "region", region));
        seen(guest, "click", "Updated hosting profile (" + hosting + ", " + region + ")");
        return infrastructureView(next, selection(roomId), guest);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getDocuments(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-08", false);
        seen(guest, "section_visit", "Documents");
        return documentsView(roomId, nda(roomId), guest);
    }

    @Transactional
    public Map<String, Object> acceptNda(String roomId, String authorization, String match, Map<String, Object> body) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-08", true);
        String key = workspaceKey(roomId);
        Map<String, Object> nda = dao.lockOrSeedNda(key, seedNda());
        int expectedVersion = number(nda.get("version"), 1);
        checkVersion(match, expectedVersion, null);
        if (bool(nda.get("accepted"))) throw fault("ROOM-NDA-STATE", "The confidentiality agreement is already signed.");
        String signer = text(body.get("signerName")).trim();
        if (signer.length() < 2 || signer.length() > 120) throw fault("VAL-REQ", "Enter your full name to sign.", "signerName");
        nda.put("version", expectedVersion + 1);
        nda.put("accepted", true);
        nda.put("acceptedBy", signer);
        nda.put("acceptedAt", clock.instant().toString());
        if (!dao.updateNda(key, nda, expectedVersion)) throw stale();
        recordGuestAction(guest, "room.nda.accepted", Map.of("signerName", signer));
        seen(guest, "click", "Signed mutual confidentiality agreement");
        return documentsView(roomId, nda, guest);
    }

    @Transactional
    public DocumentStream openDocumentDownload(String roomId, String docId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-08", false);
        String pursuitRoomId = telemetry.pursuitRoomFor(roomId);
        boolean roomRequiresNda = pursuit.roomNdaPolicy(pursuitRoomId).map(PursuitDao.RoomNdaPolicy::required).orElse(true);
        boolean ndaAccepted = bool(nda(roomId).get("accepted"));
        Map<String, Object> stored = pursuit.roomDocument(pursuitRoomId, docId).orElse(null);
        if (stored != null) {
            if (roomRequiresNda && bool(stored.get("requiresNda")) && !ndaAccepted) {
                throw fault("ROOM-NDA-REQUIRED", "Accept the confidentiality agreement before downloading this document.");
            }
            String storageKey = text(stored.get("storageKey"));
            if (storageKey.isBlank()) {
                throw fault("NOT-FOUND", "The stored file for this document is unavailable.");
            }
            DocumentObjectStorage.StoredStream stream = objectStorage.open(storageKey)
                    .orElseThrow(() -> fault("NOT-FOUND", "The stored file for this document could not be found."));
            Instant now = clock.instant();
            pursuit.recordDocumentDownload(pursuitRoomId, docId, now);
            seen(guest, "download", "Downloaded " + text(stored.get("title")));
            String mimeType = text(stored.get("mimeType"));
            if (mimeType.isBlank()) mimeType = "application/octet-stream";
            return new DocumentStream(docId, text(stored.get("title")), text(stored.get("fileName")),
                    mimeType, stream.sizeBytes(), stream.content());
        }
        String key = workspaceKey(roomId);
        List<Map<String, Object>> seedDocs = telemetry.isDemoRoom(roomId) ? templateDocuments() : List.of();
        Map<String, Object> doc = dao.lockOrSeedDocument(key, docId, seedDocs)
                .orElseThrow(() -> fault("NOT-FOUND", "That document is not in this room."));
        if (roomRequiresNda && bool(doc.get("requiresNda")) && !ndaAccepted) {
            throw fault("ROOM-NDA-REQUIRED", "Accept the confidentiality agreement before downloading the security pack.");
        }
        Instant now = clock.instant();
        String at = now.toString();
        int expectedVersion = number(doc.get("version"), 1);
        if (!dao.recordDocumentDownload(key, docId, expectedVersion, now)) throw stale();
        recordGuestAction(guest, "room.document.downloaded", Map.of("documentId", docId));
        seen(guest, "download", "Downloaded " + text(doc.get("title")));
        String summaryText = text(doc.get("title")) + "\nPrepared for " + bankName(roomId) + "\n\n"
                + text(doc.get("summary")) + "\nDownloaded: " + at + "\n";
        byte[] bytes = summaryText.getBytes(StandardCharsets.UTF_8);
        return new DocumentStream(docId, text(doc.get("title")), text(doc.get("fileName")),
                "text/plain;charset=UTF-8", bytes.length, new ByteArrayInputStream(bytes));
    }

    @Transactional
    public Map<String, Object> downloadDocument(String roomId, String docId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-08", false);
        String pursuitRoomId = telemetry.pursuitRoomFor(roomId);
        boolean roomRequiresNda = pursuit.roomNdaPolicy(pursuitRoomId).map(PursuitDao.RoomNdaPolicy::required).orElse(true);
        boolean ndaAccepted = bool(nda(roomId).get("accepted"));
        Map<String, Object> stored = pursuit.roomDocument(pursuitRoomId, docId).orElse(null);
        if (stored != null) {
            if (roomRequiresNda && bool(stored.get("requiresNda")) && !ndaAccepted) {
                throw fault("ROOM-NDA-REQUIRED", "Accept the confidentiality agreement before downloading this document.");
            }
            Instant now = clock.instant();
            String at = now.toString();
            pursuit.recordDocumentDownload(pursuitRoomId, docId, now);
            seen(guest, "download", "Downloaded " + text(stored.get("title")));
            Map<String, Object> out = map("id", docId, "title", stored.get("title"), "fileName", stored.get("fileName"),
                    "mimeType", stored.get("mimeType"),
                    "sizeBytes", stored.get("sizeBytes"),
                    "downloadUrl", WebConfig.API + "/rooms/" + roomId + "/documents/" + docId + "/content",
                    "contentSummary", text(stored.get("title")) + "\nPrepared for " + bankName(roomId) + "\n\n"
                            + text(stored.get("summary")) + "\nDownloaded: " + at + "\n",
                    "downloadedAt", at);
            String storageKey = text(stored.get("storageKey"));
            long sizeBytes = stored.get("sizeBytes") instanceof Number n ? n.longValue() : 0L;
            if (!storageKey.isBlank() && sizeBytes <= MAX_INLINE_JSON_BYTES) {
                objectStorage.open(storageKey).ifPresent(stream -> {
                    try (stream) {
                        out.put("contentBase64", Base64.getEncoder().encodeToString(stream.content().readAllBytes()));
                    } catch (IOException e) {
                        throw new ApiException(ErrorCode.UNEXPECTED, "The stored document could not be read. Try again.");
                    }
                });
            }
            return out;
        }
        String key = workspaceKey(roomId);
        List<Map<String, Object>> seedDocs = telemetry.isDemoRoom(roomId) ? templateDocuments() : List.of();
        Map<String, Object> doc = dao.lockOrSeedDocument(key, docId, seedDocs)
                .orElseThrow(() -> fault("NOT-FOUND", "That document is not in this room."));
        if (roomRequiresNda && bool(doc.get("requiresNda")) && !ndaAccepted) {
            throw fault("ROOM-NDA-REQUIRED", "Accept the confidentiality agreement before downloading the security pack.");
        }
        Instant now = clock.instant();
        String at = now.toString();
        int expectedVersion = number(doc.get("version"), 1);
        if (!dao.recordDocumentDownload(key, docId, expectedVersion, now)) throw stale();
        recordGuestAction(guest, "room.document.downloaded", Map.of("documentId", docId));
        seen(guest, "download", "Downloaded " + text(doc.get("title")));
        return map("id", docId, "title", doc.get("title"), "fileName", doc.get("fileName"),
                "downloadUrl", WebConfig.API + "/rooms/" + roomId + "/documents/" + docId + "/content",
                "contentSummary", text(doc.get("title")) + "\nPrepared for " + bankName(roomId) + "\n\n"
                        + text(doc.get("summary")) + "\nDownloaded: " + at + "\n", "downloadedAt", at);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getProposal(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-11", false);
        seen(guest, "section_visit", "Commercial proposal");
        return proposalView(roomId, proposal(roomId), guest);
    }

    @Transactional
    public Map<String, Object> requestProposalChange(String roomId, String authorization, String match, Map<String, Object> body) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-11", true);
        String key = workspaceKey(roomId);
        Map<String, Object> proposal = dao.lockOrSeedProposal(key, seedProposal());
        int expectedVersion = number(proposal.get("version"), 2);
        checkVersion(match, expectedVersion, null);
        if ("accepted".equals(proposal.get("status"))) throw fault("ROOM-PROPOSAL-STATE", "This proposal is already accepted.");
        String note = text(body.get("note")).trim();
        if (note.isEmpty() || note.length() > 1500) throw fault("VAL-REQ", "Write the change you would like us to make.", "note");
        proposal.put("version", expectedVersion + 1);
        proposal.put("status", "change_requested");
        proposal.put("changeRequest", map("note", note, "by", guest.get("name"), "at", clock.instant().toString()));
        if (!dao.updateProposal(key, proposal, expectedVersion)) throw stale();
        recordGuestAction(guest, "room.proposal.change_requested", Map.of());
        seen(guest, "click", "Requested a proposal revision");
        return proposalView(roomId, proposal, guest);
    }

    @Transactional
    public Map<String, Object> acceptProposal(String roomId, String authorization, String match, Map<String, Object> body) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-11", true);
        String key = workspaceKey(roomId);
        Map<String, Object> proposal = dao.lockOrSeedProposal(key, seedProposal());
        int expectedVersion = number(proposal.get("version"), 2);
        checkVersion(match, expectedVersion, null);
        if ("accepted".equals(proposal.get("status"))) throw fault("ROOM-PROPOSAL-STATE", "This proposal is already accepted.");
        String note = text(body.get("note")).trim();
        if (note.length() > 500) throw fault("VAL-LEN", "Keep your note under 500 characters.", "note");
        proposal.put("version", expectedVersion + 1);
        proposal.put("status", "accepted");
        Map<String, Object> accepted = map("by", guest.get("name"), "at", clock.instant().toString());
        if (!note.isBlank()) accepted.put("note", note);
        proposal.put("accepted", accepted);
        if (!dao.updateProposal(key, proposal, expectedVersion)) throw stale();
        recordGuestAction(guest, "room.proposal.accepted", Map.of());
        seen(guest, "click", "Accepted commercial proposal");
        return proposalView(roomId, proposal, guest);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getSandbox(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-12", false);
        seen(guest, "click", "Viewed sandbox readiness");
        return sandboxView(roomId, sandbox(roomId), guest);
    }

    @Transactional
    public Map<String, Object> launchSandbox(String roomId, String authorization, Map<String, Object> body) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-13", true);
        String roleId = text(body.get("roleId"));
        Map<String, Object> tplSandbox = map(template().get("sandbox"));
        Map<String, Object> role = records(tplSandbox.get("roles")).stream()
                .filter(r -> roleId.equals(r.get("id"))).findFirst()
                .orElseThrow(() -> fault("VAL-UNKNOWN", "Choose one of the evaluation roles.", "roleId"));
        String key = workspaceKey(roomId);
        Map<String, Object> sandbox = dao.lockOrSeedSandbox(key, seedSandbox());
        int expectedVersion = number(sandbox.get("version"), 1);
        sandbox.put("version", expectedVersion + 1);
        sandbox.put("lastLaunch", map("roleId", roleId, "roleTitle", role.get("title"),
                "by", guest.get("name"), "at", clock.instant().toString()));
        if (!dao.updateSandbox(key, sandbox, expectedVersion)) throw stale();
        recordGuestAction(guest, "room.sandbox.launched", Map.of("roleId", roleId));
        seen(guest, "click", "Launched evaluation sandbox as " + text(role.get("title")));
        return sandboxView(roomId, sandbox, guest);
    }

    // ------------------------------------------------------------------ Views

    private Map<String, Object> open(String authorization, String roomId, String screen, boolean write) {
        return rooms.guestFor(authorization, roomId, screen, write);
    }

    private Map<String, Object> board(Map<String, Object> selection, Map<String, Object> guest) {
        Map<String, Object> tpl = template();
        Set<String> refs = sharedRefs(tpl);
        List<Map<String, Object>> items = records(tpl.get("features")).stream().map(f -> {
            Map<String, Object> out = copy(f);
            out.put("covers", values(f.get("covers")).stream().filter(r -> refs.contains(text(r))).toList());
            return out;
        }).toList();
        return map("snapshot", tpl.get("snapshot"), "groups", tpl.get("featureGroups"), "items", items,
                "selection", selection, "scope", scope(selection), "access",
                map("selection", "PBE".equals(guest.get("persona")) ? "edit" : "read"));
    }

    private Map<String, Object> brandView(Map<String, Object> brand, Map<String, Object> guest) {
        Map<String, Object> out = copy(brand);
        out.put("palettes", template().get("brandPalettes"));
        out.put("access", map("brand", "PBE".equals(guest.get("persona")) ? "edit" : "read"));
        return out;
    }

    private Map<String, Object> infrastructureView(Map<String, Object> infra, Map<String, Object> selection, Map<String, Object> guest) {
        List<String> pickedIds = values(selection.get("featureIds")).stream().map(RoomWorkspaceService::text).toList();
        return map("version", infra.get("version"), "choices", infra.get("choices"),
                "pickedFeatureIds", selection.get("featureIds"),
                "updatedBy", infra.get("updatedBy"), "updatedAt", infra.get("updatedAt"),
                "estimate", estimate(map(infra.get("choices")), pickedIds),
                "access", map("infrastructure", "PIT".equals(guest.get("persona")) ? "edit" : "read"));
    }

    private Map<String, Object> documentsView(String roomId, Map<String, Object> ndaRecord, Map<String, Object> guest) {
        Map<String, Object> tpl = template();
        String pursuitRoomId = telemetry.pursuitRoomFor(roomId);
        PursuitDao.RoomNdaPolicy ndaPolicy = pursuit.roomNdaPolicy(pursuitRoomId).orElse(null);
        boolean roomRequiresNda = ndaPolicy == null || ndaPolicy.required();
        Map<String, Object> nda = copy(ndaRecord);
        nda.put("terms", map(tpl.get("nda")).get("terms"));
        nda.put("required", roomRequiresNda);
        if (ndaPolicy != null && ndaPolicy.summary() != null && !ndaPolicy.summary().isBlank()) {
            nda.put("summary", ndaPolicy.summary());
        }
        if (!roomRequiresNda) {
            nda.put("accepted", true);
            nda.put("canAccept", false);
        } else {
            nda.put("canAccept", "PIT".equals(guest.get("persona")) && !bool(nda.get("accepted")));
        }
        List<Map<String, Object>> realDocs = pursuit.roomDocuments(pursuitRoomId);
        List<Map<String, Object>> items;
        if (!realDocs.isEmpty()) {
            items = realDocs;
        } else if (telemetry.isDemoRoom(roomId)) {
            items = demoDocuments(roomId);
        } else {
            items = List.of();
        }
        return map("snapshot", tpl.get("snapshot"), "nda", nda, "items", items);
    }

    private Map<String, Object> proposalView(String roomId, Map<String, Object> proposal, Map<String, Object> guest) {
        Map<String, Object> tpl = template();
        Map<String, Object> tplProposal = map(tpl.get("proposal"));
        Map<String, Object> infra = infrastructure(roomId);
        Map<String, Object> choices = map(infra.get("choices"));
        Map<String, Object> selection = selection(roomId);
        List<String> pickedIds = values(selection.get("featureIds")).stream().map(RoomWorkspaceService::text).toList();
        Map<String, Object> estimate = estimate(choices, pickedIds);
        Map<String, Object> scope = scope(selection);
        List<String> picked = pickedIds.stream().map(id -> text(feature(tpl, id).get("name"))).toList();
        String host = Map.of("saas", "Managed SaaS", "dedicated-cloud", "Dedicated UK cloud", "private-vpc", "Private VPC in your cloud").get(text(choices.get("hosting")));
        String region = Map.of("uk-london", "UK London", "eu-frankfurt", "EU Frankfurt", "ch-zurich", "Switzerland Zurich").get(text(choices.get("region")));
        String db = Map.of("managed-ha", "Managed high-availability database", "dedicated-oracle", "Dedicated Oracle cluster", "multi-region", "Multi-region replicated database").get(text(choices.get("database")));
        Map<String, Object> current = map("featuresInScope", scope.get("features"), "optionalPicked", picked,
                "weeksToGoLive", scope.get("weeks"), "infrastructureSummary", host + " in " + region + ", " + db + ", "
                        + choices.get("advisers") + " advisers", "monthlyHosting", estimate.get("monthlyHosting"),
                "annualPlatform", estimate.get("annualPlatform"), "implementationOnce", estimate.get("implementationOnce"),
                "yearOneTotal", estimate.get("yearOneTotal"), "phases", tplProposal.get("phases"), "assumptions", tplProposal.get("assumptions"));
        List<Map<String, Object>> versions = records(tplProposal.get("versions")).stream().map(v -> {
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

    private Map<String, Object> sandboxView(String roomId, Map<String, Object> sandbox, Map<String, Object> guest) {
        Map<String, Object> tpl = template();
        Map<String, Object> tplSandbox = map(tpl.get("sandbox"));
        Map<String, Object> choices = map(infrastructure(roomId).get("choices"));
        Map<String, Object> brand = brand(roomId);
        List<?> selectedIds = values(selection(roomId).get("featureIds"));
        String region = Map.of("uk-london", "UK London", "eu-frankfurt", "EU Frankfurt", "ch-zurich", "Switzerland Zurich").get(text(choices.get("region")));
        List<String> included = records(tpl.get("features")).stream()
                .filter(f -> "platform".equals(f.get("kind")) || selectedIds.contains(f.get("id")))
                .map(f -> text(f.get("name"))).toList();
        Map<String, Object> out = map("version", sandbox.get("version"), "status", "ready", "progressPct", 100,
                "targetDate", "2027-01-20", "environmentUrl", "https://ashcombe-eval.sandbox.emach.example",
                "region", region, "brandApplied", map("bankName", brand.get("logoText"),
                        "primaryColor", brand.get("primaryColor"), "accentColor", brand.get("accentColor")),
                "includedFeatures", included, "stages", tplSandbox.get("stages"),
                "dataPack", map("households", 120, "portfolios", 340, "accounts", 510, "instruments", 480),
                "roles", tplSandbox.get("roles"), "access", map("launch", Set.of("PBE", "PIT").contains(guest.get("persona")) ? "edit" : "read"));
        if (sandbox.containsKey("lastLaunch")) out.put("lastLaunch", sandbox.get("lastLaunch"));
        return out;
    }

    private Map<String, Object> scope(Map<String, Object> selection) {
        Map<String, Object> tpl = template();
        List<Map<String, Object>> features = records(tpl.get("features"));
        List<String> selected = values(selection.get("featureIds")).stream().map(RoomWorkspaceService::text).toList();
        List<Map<String, Object>> included = features.stream().filter(f -> "platform".equals(f.get("kind")) || selected.contains(f.get("id"))).toList();
        Set<String> covered = new HashSet<>();
        Set<String> refs = sharedRefs(tpl);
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

    private Set<String> sharedRefs(Map<String, Object> tpl) {
        Set<String> refs = new LinkedHashSet<>();
        records(tpl.get("requirements")).forEach(r -> refs.add(text(r.get("ref"))));
        return refs;
    }

    private static Map<String, Object> feature(Map<String, Object> tpl, String id) {
        return records(tpl.get("features")).stream().filter(f -> id.equals(f.get("id")))
                .findFirst().orElseThrow(() -> fault("VAL-UNKNOWN", "One of the features is not in this room.", "featureIds"));
    }

    // ------------------------------------------------------------------ Studio views

    /** A room's live scope for staff: Proposal Builder, Sandbox Request and Assisted Mode read it. */
    @Transactional(readOnly = true)
    public Map<String, Object> staffScope(String roomId) {
        Map<String, Object> tpl = template();
        Map<String, Object> home = homeFor(roomId);
        home.put("id", roomId);
        home.put("snapshot", tpl.get("snapshot"));
        Map<String, Object> readOnly = map("persona", "PSP");
        Map<String, Object> selection = selection(roomId);
        return map("room", home, "board", board(selection, readOnly),
                "infrastructure", infrastructureView(infrastructure(roomId), selection, readOnly));
    }

    /**
     * Assisted Mode (DS-SEL-03): a sales lead updates a room's features and hosting on the buying team's behalf. The
     * caller's right is checked by the commercial service first. Features of a database room go through
     * {@link RoomService#assistSelect}, so the guest sees the change on their features page.
     */
    @Transactional
    public Map<String, Object> assistedUpdate(Caller caller, String roomId, Map<String, Object> body) {
        String key = workspaceKey(roomId);
        Map<String, Object> tpl = template();
        if (body.get("featureIds") instanceof List<?> ids) {
            String ref = telemetry.databaseRoomFor(roomId);
            if (rooms.selection(ref) != null) {
                rooms.assistSelect(caller, ref, ids);
            } else {
                LinkedHashSet<String> optional = new LinkedHashSet<>();
                for (Object id : ids) {
                    if (!(id instanceof String s)) throw new ApiException(ErrorCode.VAL_RANGE, "One of the features is not in this room.");
                    Map<String, Object> f = records(tpl.get("features")).stream().filter(x -> s.equals(x.get("id"))).findFirst()
                            .orElseThrow(() -> new ApiException(ErrorCode.VAL_RANGE, "One of the features is not in this room."));
                    if ("optional".equals(f.get("kind"))) optional.add(s);
                }
                for (String id : optional) {
                    for (Object need : values(feature(tpl, id).get("requires"))) {
                        Map<String, Object> req = feature(tpl, text(need));
                        if ("optional".equals(req.get("kind")) && !optional.contains(text(need))) {
                            throw new ApiException(ErrorCode.VAL_RANGE, text(feature(tpl, id).get("name")) + " needs " + text(req.get("name")) + ". Add both.");
                        }
                    }
                }
                Map<String, Object> old = dao.lockOrSeedSelection(key, seedSelection());
                int expectedVersion = number(old.get("version"), 1);
                Map<String, Object> next = map("featureIds", new ArrayList<>(optional), "version", expectedVersion + 1,
                        "updatedBy", caller.displayName() + " (assisted)", "updatedAt", clock.instant().toString());
                if (!dao.updateSelection(key, next, expectedVersion)) {
                    throw new ApiException(ErrorCode.VERSION_STALE, "A colleague changed this a moment ago. We have loaded the latest.");
                }
            }
        }
        if (body.get("infrastructure") instanceof Map<?, ?> raw) {
            @SuppressWarnings("unchecked")
            Map<String, Object> in = (Map<String, Object>) raw;
            Map<String, Object> old = dao.lockOrSeedInfrastructure(key, seedInfrastructure());
            int expectedVersion = number(old.get("version"), 1);
            Map<String, Object> current = copy(map(old.get("choices")));
            String hosting = text(in.getOrDefault("hosting", current.get("hosting")));
            String region = text(in.getOrDefault("region", current.get("region")));
            String database = text(in.getOrDefault("database", current.get("database")));
            String resilience = text(in.getOrDefault("resilience", current.get("resilience")));
            String environments = text(in.getOrDefault("environments", current.get("environments")));
            if (!HOSTINGS.contains(hosting)) throw new ApiException(ErrorCode.VAL_RANGE, "Choose a hosting option.");
            if (!REGIONS.contains(region)) throw new ApiException(ErrorCode.VAL_RANGE, "Choose a region.");
            if (!DATABASES.contains(database)) throw new ApiException(ErrorCode.VAL_RANGE, "Choose a database option.");
            if (!RESILIENCES.contains(resilience)) throw new ApiException(ErrorCode.VAL_RANGE, "Choose a resilience level.");
            if (!ENVIRONMENTS.contains(environments)) throw new ApiException(ErrorCode.VAL_RANGE, "Choose an environment set.");
            int advisers = staffInteger(in.getOrDefault("advisers", current.get("advisers")), "advisers", 25, 1000);
            int clients = staffInteger(in.getOrDefault("clients", current.get("clients")), "clients", 5000, 250000);
            Map<String, Object> choices = map("hosting", hosting, "region", region, "database", database,
                    "advisers", advisers, "clients", clients, "resilience", resilience, "environments", environments);
            Map<String, Object> next = map("version", expectedVersion + 1, "choices", choices,
                    "updatedBy", caller.displayName() + " (assisted)", "updatedAt", clock.instant().toString());
            if (!dao.updateInfrastructure(key, next, expectedVersion)) {
                throw new ApiException(ErrorCode.VERSION_STALE, "A colleague changed this a moment ago. We have loaded the latest.");
            }
        }
        store.changed(caller, "room.assisted.updated", "DEAL_ROOM", roomId, Map.of("note", text(body.get("note"))));
        return staffScope(roomId);
    }

    private static int staffInteger(Object value, String field, int min, int max) {
        if (!(value instanceof Number n)) throw new ApiException(ErrorCode.VAL_RANGE, "Choose a valid " + field + ".");
        int result = n.intValue();
        if (n.doubleValue() != result || result < min || result > max) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Choose between " + min + " and " + max + " " + field + ".");
        }
        return result;
    }

    private void seen(Map<String, Object> guest, String kind, String label) {
        telemetry.record(text(guest.get("roomId")), text(guest.get("name")), text(guest.get("email")), kind, label);
    }

    // ------------------------------------------------------------------ Relational workspace loaders & seeds

    /** The demo room (and its pursuit id) share one canonical workspace key; any other room gets its own. */
    private String workspaceKey(String roomId) {
        if (roomId == null || roomId.isBlank() || telemetry.isDemoRoom(roomId)) {
            return DEMO_KEY;
        }
        return roomId.trim();
    }

    private Map<String, Object> template() {
        Map<String, Object> t = cachedTemplate;
        if (t == null) {
            t = store.fixture("room");
            cachedTemplate = t;
        }
        return t;
    }

    private Map<String, Object> brand(String roomId) {
        return dao.findBrand(workspaceKey(roomId)).orElseGet(() -> seedBrand(roomId));
    }

    private Map<String, Object> infrastructure(String roomId) {
        return dao.findInfrastructure(workspaceKey(roomId)).orElseGet(this::seedInfrastructure);
    }

    private Map<String, Object> nda(String roomId) {
        return dao.findNda(workspaceKey(roomId)).orElseGet(this::seedNda);
    }

    private Map<String, Object> proposal(String roomId) {
        return dao.findProposal(workspaceKey(roomId)).orElseGet(this::seedProposal);
    }

    private Map<String, Object> sandbox(String roomId) {
        return dao.findSandbox(workspaceKey(roomId)).orElseGet(this::seedSandbox);
    }

    /**
     * Live feature selection: database rooms use {@link RoomService#selection}; non-database rooms fall back to
     * {@code DS_ROOM_WS_SELECTION}.
     */
    private Map<String, Object> selection(String roomId) {
        RoomService.Selection live = rooms.selection(telemetry.databaseRoomFor(roomId));
        if (live != null) {
            Map<String, Object> sel = map("featureIds", new ArrayList<>(live.featureIds()), "version", live.version());
            if (live.updatedBy() != null) sel.put("updatedBy", live.updatedBy());
            if (live.updatedAt() != null) sel.put("updatedAt", live.updatedAt());
            return sel;
        }
        return dao.findSelection(workspaceKey(roomId)).orElseGet(this::seedSelection);
    }

    private List<Map<String, Object>> demoDocuments(String roomId) {
        List<Map<String, Object>> persisted = dao.findDocuments(workspaceKey(roomId));
        return persisted.isEmpty() ? templateDocuments() : persisted;
    }

    private List<Map<String, Object>> templateDocuments() {
        return records(template().get("documents")).stream().map(RoomWorkspaceService::copy).toList();
    }

    private Map<String, Object> homeFor(String roomId) {
        Map<String, Object> home = copy(map(template().get("home")));
        if (!DEMO_KEY.equals(workspaceKey(roomId))) {
            PursuitDao.RoomBrand match = pursuit.roomBrand(roomId).orElse(null);
            if (match != null) {
                String bank = text(match.accountName());
                String productLine = text(match.productLine());
                home.put("id", roomId);
                home.put("bank", bank);
                home.put("title", bank + ", " + (productLine.isBlank() ? "digital platform evaluation" : productLine));
            }
        }
        return home;
    }

    private String bankName(String roomId) {
        return text(homeFor(roomId).get("bank"));
    }

    private Map<String, Object> seedBrand(String roomId) {
        Map<String, Object> brand = copy(map(template().get("brand")));
        if (!DEMO_KEY.equals(workspaceKey(roomId))) {
            PursuitDao.RoomBrand match = pursuit.roomBrand(roomId).orElse(null);
            if (match != null) {
                String bank = text(match.accountName());
                brand.put("bankName", bank);
                brand.put("logoText", bank);
                if (match.primaryColor() != null) brand.put("primaryColor", match.primaryColor());
                if (match.accentColor() != null) brand.put("accentColor", match.accentColor());
            }
        }
        return brand;
    }

    private Map<String, Object> seedInfrastructure() {
        Map<String, Object> infra = copy(map(template().get("infrastructure")));
        infra.put("choices", copy(map(infra.get("choices"))));
        return infra;
    }

    private Map<String, Object> seedNda() {
        Map<String, Object> src = map(template().get("nda"));
        return map("version", number(src.get("version"), 1), "accepted", bool(src.get("accepted")),
                "summary", src.get("summary"));
    }

    private Map<String, Object> seedProposal() {
        Map<String, Object> src = map(template().get("proposal"));
        return map("version", number(src.get("version"), 2), "ref", src.get("ref"), "status", src.get("status"),
                "validUntil", src.get("validUntil"), "currency", src.get("currency"), "summary", src.get("summary"));
    }

    private Map<String, Object> seedSandbox() {
        Map<String, Object> src = map(template().get("sandbox"));
        return map("version", number(src.get("version"), 1));
    }

    private Map<String, Object> seedSelection() {
        Map<String, Object> src = copy(map(template().get("selection")));
        src.put("featureIds", new ArrayList<>(values(src.get("featureIds"))));
        return src;
    }

    private void recordGuestAction(Map<String, Object> guest, String action, Map<String, ?> detail) {
        Map<String, Object> auditDetail = new LinkedHashMap<>();
        auditDetail.putAll(detail);
        auditDetail.put("guestId", guest.get("guestId"));
        auditDetail.put("guestName", guest.get("name"));
        auditDetail.put("persona", guest.get("persona"));
        // This is explicitly a service actor; the real guest is in the event detail, never misrepresented as a staff Caller.
        Caller system = new Caller(0L, "system:deal-room-guest", "Deal Room guest API", "Guest action", List.of());
        store.changed(system, action, "DEAL_ROOM", text(guest.get("roomId")), auditDetail);
    }

    private static void checkVersion(String header, Object current, Object bodyVersion) {
        String expected = header == null ? "" : header.replace("\"", "").trim();
        if (expected.isBlank() && bodyVersion instanceof Number n) expected = Integer.toString(n.intValue());
        if (expected.isBlank() || !expected.equals(Objects.toString(current))) {
            throw stale();
        }
    }

    private static RoomRefusal stale() {
        return fault("VERSION-STALE", "A colleague changed this a moment ago. We have loaded the latest.");
    }

    private static int integer(Object value, String field, int min, int max) {
        if (!(value instanceof Number n)) throw fault("VAL-RANGE", "Choose a valid " + field + ".", field);
        int result = n.intValue();
        if (n.doubleValue() != result || result < min || result > max) {
            throw fault("VAL-RANGE", "Choose between " + min + " and " + max + " " + field + ".", field);
        }
        return result;
    }

    private static RoomRefusal fault(String code, String detail) { return new RoomRefusal(code, detail); }
    private static RoomRefusal fault(String code, String detail, String field) { return new RoomRefusal(code, detail, field); }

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
}
