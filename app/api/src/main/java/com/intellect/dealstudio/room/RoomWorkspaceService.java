package com.intellect.dealstudio.room;

import java.io.ByteArrayInputStream;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Base64;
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
import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.pursuit.PursuitDao;
import com.intellect.dealstudio.storage.DocumentObjectStorage;
import com.intellect.dealstudio.workflow.WorkflowStore;

/**
 * The deal room pages kept as a workflow document: capabilities, brand, hosting, documents, proposal and sandbox.
 * Who is calling, and what they may do on each page, comes from {@link RoomService#guestFor}, so these pages use
 * the same guest sign-in and the same screen policy as the rest of the room.
 *
 * <p>9-Dec-2026, second Replit merge (branch replit/all-69-screens):
 * <ul>
 *   <li>one document per room ({@code room} for the demo room, {@code room:<id>} for any other pursuit room, seeded
 *       from the pursuit's account name and brand colours), so every pursuit room has its own deal room;</li>
 *   <li>the feature selection is always the database one when the room is a database room (see {@link #db}), so
 *       hosting, proposal and sandbox price what the guest picked on the features page;</li>
 *   <li>guest activity goes to {@link RoomTelemetry} for the studio's engagement view;</li>
 *   <li>{@link #staffScope} and {@link #assistedUpdate} serve the studio's Proposal Builder, Sandbox Request and
 *       Assisted Mode pages.</li>
 * </ul>
 *
 * <p>9 Dec 2026: the pursuit room a new deal room is seeded from (its bank, product line and colours) is read from the
 * pursuit tables through PursuitDao; the "pursuit" JSON document is gone.
 */
@Service
public class RoomWorkspaceService {
    private static final String DOC = "room";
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

    private static final long MAX_INLINE_JSON_BYTES = 2_000_000L;

    public record DocumentStream(String id, String title, String fileName, String mimeType, long sizeBytes,
                                 InputStream content) implements Closeable {
        @Override
        public void close() throws IOException {
            content.close();
        }
    }

    private final WorkflowStore store;
    private final RoomService rooms;
    private final RoomTelemetry telemetry;
    private final PursuitDao pursuit;
    private final DocumentObjectStorage objectStorage;
    private final Clock clock;

    public RoomWorkspaceService(WorkflowStore store, RoomService rooms, RoomTelemetry telemetry, PursuitDao pursuit,
                                DocumentObjectStorage objectStorage, Clock clock) {
        this.store = store;
        this.rooms = rooms;
        this.telemetry = telemetry;
        this.pursuit = pursuit;
        this.objectStorage = objectStorage;
        this.clock = clock;
    }

    @Transactional
    public Map<String, Object> getCapabilities(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-03", false);
        seen(guest, "section_visit", "Capability map");
        Map<String, Object> d = db(roomId);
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
        seen(guest, "section_visit", "Security & hosting");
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
        seen(guest, "click", "Updated hosting profile (" + hosting + ", " + region + ")");
        return infrastructureView(d, guest);
    }

    @Transactional
    public Map<String, Object> getDocuments(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-08", false);
        seen(guest, "section_visit", "Documents");
        return documentsView(roomId, db(roomId), guest);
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
        seen(guest, "click", "Signed mutual confidentiality agreement");
        return documentsView(roomId, d, guest);
    }

    @Transactional
    public DocumentStream openDocumentDownload(String roomId, String docId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-08", false);
        Map<String, Object> d = db(roomId);
        String pursuitRoomId = telemetry.pursuitRoomFor(roomId);
        boolean roomRequiresNda = pursuit.roomNdaPolicy(pursuitRoomId).map(PursuitDao.RoomNdaPolicy::required).orElse(true);
        Map<String, Object> stored = pursuit.roomDocument(pursuitRoomId, docId).orElse(null);
        if (stored != null) {
            if (roomRequiresNda && bool(stored.get("requiresNda")) && !bool(map(d.get("nda")).get("accepted"))) {
                throw fault("ROOM-NDA-REQUIRED", "Accept the confidentiality agreement before downloading this document.");
            }
            String storageKey = text(stored.get("storageKey"));
            if (storageKey.isBlank()) {
                throw fault("NOT-FOUND", "The stored file for this document is unavailable.");
            }
            DocumentObjectStorage.StoredStream stream = objectStorage.open(storageKey)
                    .orElseThrow(() -> fault("NOT-FOUND", "The stored file for this document could not be found."));
            java.time.Instant now = clock.instant();
            pursuit.recordDocumentDownload(pursuitRoomId, docId, now);
            seen(guest, "download", "Downloaded " + text(stored.get("title")));
            String mimeType = text(stored.get("mimeType"));
            if (mimeType.isBlank()) mimeType = "application/octet-stream";
            return new DocumentStream(docId, text(stored.get("title")), text(stored.get("fileName")),
                    mimeType, stream.sizeBytes(), stream.content());
        }
        List<Map<String, Object>> documents = records(d.get("documents"));
        Map<String, Object> doc = documents.stream().filter(x -> docId.equals(x.get("id"))).findFirst()
                .orElseThrow(() -> fault("NOT-FOUND", "That document is not in this room."));
        if (roomRequiresNda && bool(doc.get("requiresNda")) && !bool(map(d.get("nda")).get("accepted"))) {
            throw fault("ROOM-NDA-REQUIRED", "Accept the confidentiality agreement before downloading the security pack.");
        }
        String at = clock.instant().toString();
        doc.put("downloads", number(doc.get("downloads"), 0) + 1);
        doc.put("lastDownloadedAt", at);
        save(roomId, d, guest, "room.document.downloaded", Map.of("documentId", docId));
        seen(guest, "download", "Downloaded " + text(doc.get("title")));
        String summaryText = text(doc.get("title")) + "\nPrepared for " + text(map(d.get("home")).get("bank")) + "\n\n"
                + text(doc.get("summary")) + "\nDownloaded: " + at + "\n";
        byte[] bytes = summaryText.getBytes(StandardCharsets.UTF_8);
        return new DocumentStream(docId, text(doc.get("title")), text(doc.get("fileName")),
                "text/plain;charset=UTF-8", bytes.length, new ByteArrayInputStream(bytes));
    }

    @Transactional
    public Map<String, Object> downloadDocument(String roomId, String docId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-08", false);
        Map<String, Object> d = db(roomId);
        String pursuitRoomId = telemetry.pursuitRoomFor(roomId);
        boolean roomRequiresNda = pursuit.roomNdaPolicy(pursuitRoomId).map(PursuitDao.RoomNdaPolicy::required).orElse(true);
        Map<String, Object> stored = pursuit.roomDocument(pursuitRoomId, docId).orElse(null);
        if (stored != null) {
            if (roomRequiresNda && bool(stored.get("requiresNda")) && !bool(map(d.get("nda")).get("accepted"))) {
                throw fault("ROOM-NDA-REQUIRED", "Accept the confidentiality agreement before downloading this document.");
            }
            java.time.Instant now = clock.instant();
            String at = now.toString();
            pursuit.recordDocumentDownload(pursuitRoomId, docId, now);
            seen(guest, "download", "Downloaded " + text(stored.get("title")));
            Map<String, Object> out = map("id", docId, "title", stored.get("title"), "fileName", stored.get("fileName"),
                    "mimeType", stored.get("mimeType"),
                    "sizeBytes", stored.get("sizeBytes"),
                    "downloadUrl", WebConfig.API + "/rooms/" + roomId + "/documents/" + docId + "/content",
                    "contentSummary", text(stored.get("title")) + "\nPrepared for " + text(map(d.get("home")).get("bank")) + "\n\n"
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
        List<Map<String, Object>> documents = records(d.get("documents"));
        Map<String, Object> doc = documents.stream().filter(x -> docId.equals(x.get("id"))).findFirst()
                .orElseThrow(() -> fault("NOT-FOUND", "That document is not in this room."));
        if (roomRequiresNda && bool(doc.get("requiresNda")) && !bool(map(d.get("nda")).get("accepted"))) {
            throw fault("ROOM-NDA-REQUIRED", "Accept the confidentiality agreement before downloading the security pack.");
        }
        String at = clock.instant().toString();
        doc.put("downloads", number(doc.get("downloads"), 0) + 1);
        doc.put("lastDownloadedAt", at);
        save(roomId, d, guest, "room.document.downloaded", Map.of("documentId", docId));
        seen(guest, "download", "Downloaded " + text(doc.get("title")));
        return map("id", docId, "title", doc.get("title"), "fileName", doc.get("fileName"),
                "downloadUrl", WebConfig.API + "/rooms/" + roomId + "/documents/" + docId + "/content",
                "contentSummary", text(doc.get("title")) + "\nPrepared for " + text(map(d.get("home")).get("bank")) + "\n\n"
                        + text(doc.get("summary")) + "\nDownloaded: " + at + "\n", "downloadedAt", at);
    }

    @Transactional
    public Map<String, Object> getProposal(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-11", false);
        seen(guest, "section_visit", "Commercial proposal");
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
        seen(guest, "click", "Requested a proposal revision");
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
        seen(guest, "click", "Accepted commercial proposal");
        return proposalView(d, guest);
    }

    @Transactional
    public Map<String, Object> getSandbox(String roomId, String authorization) {
        Map<String, Object> guest = open(authorization, roomId, "DR-ROOM-12", false);
        seen(guest, "click", "Viewed sandbox readiness");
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
        seen(guest, "click", "Launched evaluation sandbox as " + text(role.get("title")));
        return sandboxView(d, guest);
    }

    private Map<String, Object> openDb(String authorization, String roomId, String screen, boolean write) {
        open(authorization, roomId, screen, write);
        return db(roomId);
    }

    private Map<String, Object> open(String authorization, String roomId, String screen, boolean write) {
        return rooms.guestFor(authorization, roomId, screen, write);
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
                "estimate", estimate(map(infra.get("choices")), values(map(d.get("selection")).get("featureIds")).stream().map(RoomWorkspaceService::text).toList()),
                "access", map("infrastructure", "PIT".equals(guest.get("persona")) ? "edit" : "read"));
    }

    private Map<String, Object> documentsView(String roomId, Map<String, Object> d, Map<String, Object> guest) {
        String pursuitRoomId = telemetry.pursuitRoomFor(roomId);
        PursuitDao.RoomNdaPolicy ndaPolicy = pursuit.roomNdaPolicy(pursuitRoomId).orElse(null);
        boolean roomRequiresNda = ndaPolicy == null || ndaPolicy.required();
        Map<String, Object> nda = copy(map(d.get("nda")));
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
            items = records(d.get("documents"));
        } else {
            items = List.of();
        }
        return map("snapshot", d.get("snapshot"), "nda", nda, "items", items);
    }

    private Map<String, Object> proposalView(Map<String, Object> d, Map<String, Object> guest) {
        Map<String, Object> proposal = map(d.get("proposal"));
        Map<String, Object> infra = map(d.get("infrastructure"));
        Map<String, Object> choices = map(infra.get("choices"));
        Map<String, Object> estimate = estimate(choices, values(map(d.get("selection")).get("featureIds")).stream().map(RoomWorkspaceService::text).toList());
        Map<String, Object> scope = scope(d);
        List<String> picked = values(map(d.get("selection")).get("featureIds")).stream().map(RoomWorkspaceService::text)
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

    // 10-Dec-2026 write sweep: access.launch was always "work", but the room contract and the page expect
    // edit/read, so "Start guided session" was disabled for everyone. DR-ROOM-13 is work for the business
    // evaluator (PBE) and the IT evaluator (PIT), the same personas launchSandbox accepts.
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
                "roles", sandbox.get("roles"), "access", map("launch", java.util.Set.of("PBE", "PIT").contains(guest.get("persona")) ? "edit" : "read"));
        if (sandbox.containsKey("lastLaunch")) out.put("lastLaunch", sandbox.get("lastLaunch"));
        return out;
    }

    private Map<String, Object> scope(Map<String, Object> d) {
        List<Map<String, Object>> features = records(d.get("features"));
        List<String> selected = values(map(d.get("selection")).get("featureIds")).stream().map(RoomWorkspaceService::text).toList();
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

    // ------------------------------------------------------------------ studio views (Replit merge, 9-Dec-2026)

    /** A room's live scope for staff: Proposal Builder, Sandbox Request and Assisted Mode read it. */
    @Transactional(readOnly = true)
    public Map<String, Object> staffScope(String roomId) {
        Map<String, Object> d = db(roomId);
        Map<String, Object> home = copy(map(d.get("home")));
        home.put("id", roomId);
        home.put("snapshot", d.get("snapshot"));
        Map<String, Object> readOnly = map("persona", "PSP");
        return map("room", home, "board", board(d, readOnly), "infrastructure", infrastructureView(d, readOnly));
    }

    /**
     * Assisted Mode (DS-SEL-03): a seller updates a room's features and hosting on the buying team's behalf. The
     * caller's right is checked by the commercial service first. Features of a database room go through
     * {@link RoomService#assistSelect}, so the guest sees the change on their features page.
     */
    @Transactional
    public Map<String, Object> assistedUpdate(Caller caller, String roomId, Map<String, Object> body) {
        if (body.get("featureIds") instanceof List<?> ids) {
            String ref = telemetry.databaseRoomFor(roomId);
            if (rooms.selection(ref) != null) {
                rooms.assistSelect(caller, ref, ids);
            } else {
                Map<String, Object> d = db(roomId);
                LinkedHashSet<String> optional = new LinkedHashSet<>();
                for (Object id : ids) {
                    if (!(id instanceof String s)) throw new ApiException(ErrorCode.VAL_RANGE, "One of the features is not in this room.");
                    Map<String, Object> f = records(d.get("features")).stream().filter(x -> s.equals(x.get("id"))).findFirst()
                            .orElseThrow(() -> new ApiException(ErrorCode.VAL_RANGE, "One of the features is not in this room."));
                    if ("optional".equals(f.get("kind"))) optional.add(s);
                }
                for (String id : optional) {
                    for (Object need : values(feature(d, id).get("requires"))) {
                        Map<String, Object> req = feature(d, text(need));
                        if ("optional".equals(req.get("kind")) && !optional.contains(text(need))) {
                            throw new ApiException(ErrorCode.VAL_RANGE, text(feature(d, id).get("name")) + " needs " + text(req.get("name")) + ". Add both.");
                        }
                    }
                }
                Map<String, Object> old = map(d.get("selection"));
                d.put("selection", map("featureIds", new ArrayList<>(optional), "version", number(old.get("version"), 1) + 1,
                        "updatedBy", caller.displayName() + " (assisted)", "updatedAt", clock.instant().toString()));
                store.save(docKey(roomId), d);
            }
        }
        if (body.get("infrastructure") instanceof Map<?, ?> raw) {
            Map<String, Object> d = db(roomId);
            @SuppressWarnings("unchecked")
            Map<String, Object> in = (Map<String, Object>) raw;
            Map<String, Object> old = map(d.get("infrastructure"));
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
            d.put("infrastructure", map("version", number(old.get("version"), 1) + 1, "choices", choices,
                    "updatedBy", caller.displayName() + " (assisted)", "updatedAt", clock.instant().toString()));
            store.save(docKey(roomId), d);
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

    // ------------------------------------------------------------------ the room document

    /** The demo room (and its pursuit id) keep the original document name; any other room gets its own. */
    private String docKey(String roomId) {
        if (roomId == null || roomId.isBlank() || telemetry.isDemoRoom(roomId)) {
            return DOC;
        }
        return DOC + ":" + roomId;
    }

    /**
     * The room document, with the database selection laid over it when the room is a database room: the guest picks
     * features on a database-backed page, and everything priced here must follow that pick.
     */
    private Map<String, Object> db(String roomId) {
        Map<String, Object> d = store.read(docKey(roomId), () -> seedRoomFor(roomId));
        RoomService.Selection live = rooms.selection(telemetry.databaseRoomFor(roomId));
        if (live != null) {
            Map<String, Object> sel = map("featureIds", new ArrayList<>(live.featureIds()), "version", live.version());
            if (live.updatedBy() != null) sel.put("updatedBy", live.updatedBy());
            if (live.updatedAt() != null) sel.put("updatedAt", live.updatedAt());
            d.put("selection", sel);
        }
        return d;
    }

    /** A new pursuit room starts from the demo room, renamed and recoloured for the pursuit's account. */
    private Map<String, Object> seedRoomFor(String roomId) {
        Map<String, Object> base = store.fixture("room");
        if (DOC.equals(docKey(roomId))) return base;
        PursuitDao.RoomBrand match = pursuit.roomBrand(roomId).orElse(null);
        if (match == null) return base;
        String bank = text(match.accountName());
        String productLine = text(match.productLine());
        base.put("roomId", roomId);
        base.put("pursuitRoomId", roomId);
        Map<String, Object> home = copy(map(base.get("home")));
        home.put("id", roomId);
        home.put("bank", bank);
        home.put("title", bank + ", " + (productLine.isBlank() ? "digital platform evaluation" : productLine));
        base.put("home", home);
        Map<String, Object> brand = copy(map(base.get("brand")));
        brand.put("bankName", bank);
        brand.put("logoText", bank);
        if (match.primaryColor() != null) brand.put("primaryColor", match.primaryColor());
        if (match.accentColor() != null) brand.put("accentColor", match.accentColor());
        base.put("brand", brand);
        base.put("questions", new ArrayList<>());
        base.put("documents", new ArrayList<>());
        return base;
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

    private static Map<String, Object> project(Map<String, Object> from, String... keys) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (String key : keys) if (from.containsKey(key)) out.put(key, from.get(key));
        return out;
    }
}
