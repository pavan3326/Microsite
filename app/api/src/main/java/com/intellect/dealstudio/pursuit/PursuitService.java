package com.intellect.dealstudio.pursuit;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import java.time.Clock;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.library.NameCheck;
import com.intellect.dealstudio.room.RoomDao;
import com.intellect.dealstudio.room.RoomPublisher;
import com.intellect.dealstudio.storage.DocumentObjectStorage;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

/**
 * Pursuit quick-room and opportunity lifecycle. All returned records are projected for the current caller and
 * mutations append immutable change events.
 *
 * <p>9 Dec 2026: rooms, guests, opportunities, handovers, campaigns and the shared id counter moved from the "pursuit"
 * JSON document to their own tables (V170, behind {@link PursuitDao}). Every change now locks only the record it
 * changes and checks that record's version, so two sellers working on different records never wait on each other.
 * WorkflowStore still answers retries (idempotency keys) and records the audit entry and outbox event for each change.
 * A new room or opportunity is registered for access scoping in DS_WF_RESOURCE when it is created, as before.
 */
@Service
public class PursuitService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final List<String> STAGES = List.of("P0", "P1", "P2", "P3", "P4", "P5");
    private static final Set<String> LOST = Set.of("Deferred", "Customer No-Go", "Deal Lost", "Intellect No-Go", "Qualified Out");
    private static final Set<String> EDITABLE = Set.of("productPillar", "demoType", "demoDate", "painPoints", "ddrSubmitted",
            "dealType", "estRevenue", "estCloseDate", "competitor", "fitmentPct", "dwpFactors", "sowStatus", "legalStatus");
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    private static final Pattern HEX = Pattern.compile("^#[0-9a-fA-F]{6}$");
    private static final List<Map<String, String>> PALETTE = List.of(
            Map.of("primary", "#1D4A33", "accent", "#BF9659"), Map.of("primary", "#1B365D", "accent", "#B87333"),
            Map.of("primary", "#243B4A", "accent", "#2E7D6F"), Map.of("primary", "#5A1E2D", "accent", "#C49A6C"),
            Map.of("primary", "#183A37", "accent", "#D48C2E"));
    private static final Map<String, String> ROLE_TITLES = Map.of("PBE", "Business evaluator", "PIT", "IT and security lead",
            "PSP", "Executive sponsor", "PPR", "Procurement lead");

    private final PursuitDao dao;
    private final WorkflowStore store;
    private final WorkflowGate gate;
    private final Clock clock;
    private final RoomDao roomDao;
    private final RoomPublisher roomPublisher;
    private final NameCheck nameCheck;
    private final ObjectMapper json;
    private final DocumentObjectStorage objectStorage;
    private final long maxDocumentBytes;

    public PursuitService(PursuitDao dao, WorkflowStore store, WorkflowGate gate, Clock clock,
                          RoomDao roomDao, RoomPublisher roomPublisher, NameCheck nameCheck, ObjectMapper json,
                          DocumentObjectStorage objectStorage,
                          @Value("${dealstudio.storage.max-document-bytes:26214400}") long maxDocumentBytes) {
        this.dao = dao;
        this.store = store;
        this.gate = gate;
        this.clock = clock;
        this.roomDao = roomDao;
        this.roomPublisher = roomPublisher;
        this.nameCheck = nameCheck;
        this.json = json;
        this.objectStorage = objectStorage;
        this.maxDocumentBytes = maxDocumentBytes;
    }

    static ResponseEntity<Map<String, Object>> etag(Map<String, Object> body) {
        return ResponseEntity.ok().eTag(String.valueOf(body.get("version"))).body(body);
    }

    public Map<String, Object> extract(Caller c, Map<String, Object> b) {
        gate.require(c, "DS-STU-01");
        String name = required(b, "accountName", "Enter the prospect or customer name.");
        String website = required(b, "websiteUrl", "Enter the website URL.");
        validateUrl(website);
        Map<String, Object> extracted = brand(name, website);
        boolean fetched = enrichLiveMetadata(website, extracted);
        extracted.put("liveFetchPerformed", fetched);
        extracted.put("fetchNotice", fetched
                ? "Read the public home page once for its theme colour and title."
                : "Public home page was not fetched; suggested an accessible default palette you can adjust.");
        return extracted;
    }

    /** Best-effort live site metadata fetch (theme-color + page title) for public HTTPS domains; blocks private IPs & redirects. */
    private boolean enrichLiveMetadata(String website, Map<String, Object> out) {
        try {
            URI uri = URI.create(website);
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
            if (!"https".equalsIgnoreCase(uri.getScheme()) || host.isBlank()
                    || host.endsWith(".example") || host.endsWith(".local") || host.endsWith(".internal")
                    || host.equals("localhost")) {
                return false;
            }
            java.net.InetAddress[] resolved = java.net.InetAddress.getAllByName(host);
            if (resolved.length == 0) return false;
            for (java.net.InetAddress addr : resolved) {
                if (!isGlobalPublicAddress(addr)) return false;
            }
            java.net.http.HttpClient http = java.net.http.HttpClient.newBuilder()
                    .connectTimeout(java.time.Duration.ofMillis(1200))
                    .followRedirects(java.net.http.HttpClient.Redirect.NEVER)
                    .build();
            java.net.http.HttpRequest req = java.net.http.HttpRequest.newBuilder(uri)
                    .timeout(java.time.Duration.ofMillis(1500))
                    .header("User-Agent", "DealStudio-BrandCheck/1.0")
                    .GET().build();
            java.net.http.HttpResponse<java.io.InputStream> res = http.send(req, java.net.http.HttpResponse.BodyHandlers.ofInputStream());
            if (res.statusCode() < 200 || res.statusCode() >= 300 || res.body() == null) return false;
            String head;
            try (java.io.InputStream in = res.body()) {
                byte[] buf = in.readNBytes(16384);
                head = new String(buf, java.nio.charset.StandardCharsets.UTF_8);
            }
            java.util.regex.Matcher theme = Pattern.compile(
                    "<meta[^>]+name=[\"']theme-color[\"'][^>]+content=[\"'](#[0-9a-fA-F]{6})[\"']",
                    Pattern.CASE_INSENSITIVE).matcher(head);
            if (theme.find()) out.put("primaryColor", theme.group(1).toUpperCase());
            java.util.regex.Matcher title = Pattern.compile("<title[^>]*>([^<]{2,100})</title>", Pattern.CASE_INSENSITIVE).matcher(head);
            if (title.find()) out.put("siteTitle", title.group(1).trim());
            return true;
        } catch (Exception ignored) {
            // Safe fallback to deterministic brand palette when offline or site blocks bots.
            return false;
        }
    }

    private static boolean isGlobalPublicAddress(java.net.InetAddress addr) {
        if (addr.isAnyLocalAddress() || addr.isLoopbackAddress() || addr.isLinkLocalAddress()
                || addr.isSiteLocalAddress() || addr.isMulticastAddress()) {
            return false;
        }
        byte[] b = addr.getAddress();
        if (b.length == 4) {
            int o0 = b[0] & 0xFF, o1 = b[1] & 0xFF, o2 = b[2] & 0xFF;
            if (o0 == 0 || o0 == 127 || o0 == 10) return false;
            if (o0 == 100 && (o1 & 0xC0) == 64) return false; // 100.64.0.0/10 CGNAT
            if (o0 == 169 && o1 == 254) return false;         // 169.254.0.0/16 link-local / metadata
            if (o0 == 172 && o1 >= 16 && o1 <= 31) return false;
            if (o0 == 192 && o1 == 0 && o2 == 0) return false;
            if (o0 == 192 && o1 == 168) return false;
            if (o0 == 198 && (o1 == 18 || o1 == 19)) return false;
            if (o0 >= 224) return false;
        } else if (b.length == 16) {
            int b0 = b[0] & 0xFF;
            if ((b0 & 0xFE) == 0xFC) return false; // fc00::/7 IPv6 ULA
        }
        return true;
    }

    public List<Map<String, Object>> rooms(Caller c) {
        Set<String> roles = requireAny(c, "DS-STU-01", "DS-STU-02", "DS-STU-03", "DS-SEL-01");
        return dao.rooms().stream().filter(r -> visible(c, r)).map(r -> roomView(c, roles, r)).toList();
    }

    @Transactional
    public Map<String, Object> createRoom(Caller c, String key, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-STU-01");
        gate.role(c, "SEL");
        return store.idempotent(c, checkedKey(key), "pursuit.create-room", b, () -> {
            String account = required(b, "accountName", "Enter the account name.");
            String website = required(b, "websiteUrl", "Enter the website URL.");
            validateUrl(website);
            String template = text(b.get("templateId"));
            Map<String, String> tpl = template(template);
            String engagement = text(b.get("engagementType"));
            if (!Set.of("new-logo", "upsell", "renewal").contains(engagement)) invalid("Choose a valid engagement type.", "engagementType");
            int days = integer(b.get("expiryDays"), "expiryDays", 7, 180);
            String primary = color(b.get("primaryColor"), "primaryColor");
            String accent = color(b.get("accentColor"), "accentColor");
            int seq = dao.nextSeq(c.login());
            Map<String, Object> brand = brand(account, website);
            String id = "RM-NEW-" + seq;
            String now = clock.instant().toString();
            String chosenPrimary = primary == null ? String.valueOf(brand.get("primaryColor")) : primary;
            String chosenAccent = accent == null ? String.valueOf(brand.get("accentColor")) : accent;
            String noteText = textOr(b.get("notes"), "Tailored " + tpl.get("name") + " microsite prepared for " + account + ".");
            String productLine = textOr(b.get("productLine"), tpl.get("productLine"));
            List<Map<String, Object>> sections = defaultSections(account, productLine, tpl.get("name"));
            Map<String, Object> room = map("id", id, "version", 1, "accountName", account, "websiteUrl", website,
                    "productLine", productLine, "engagementType", engagement,
                    "templateId", template, "templateName", tpl.get("name"), "status", "draft",
                    "primaryColor", chosenPrimary,
                    "accentColor", chosenAccent, "monogram", brand.get("monogram"),
                    "expiryDays", days, "rfpFileName", blankNull(b.get("rfpFileName")),
                    "notes", noteText,
                    "ndaRequired", true,
                    "ndaSummary", "Mutual confidentiality agreement covering evaluation architecture and security materials shared with " + account + ".",
                    "ownerName", c.displayName(), "updatedAt", now,
                    "guards", initialGuards(account, chosenPrimary, chosenAccent, combinedCopyText(noteText, sections), days),
                    "sections", sections,
                    "documents", new ArrayList<>(),
                    "versions", List.of(map("versionNumber", 1, "status", "draft", "summary", "Generated from " + tpl.get("name") + " template.",
                            "createdBy", c.displayName(), "createdAt", now)), "guests", new ArrayList<>());
            dao.insertRoom(room, c.login());
            dao.register(id, room.get("productLine"), room.get("engagementType"), room.get("ownerName"));
            store.changed(c, "room.created", "MICROSITE", id, map("templateId", template));
            return roomView(c, roles, room);
        });
    }

    @Transactional
    public Map<String, Object> updateRoom(Caller c, String id, String match, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-STU-02");
        gate.role(c, "SEL");
        Map<String, Object> r = lockRoom(id);
        gate.resource(c, r);
        gate.version(match, r);
        long was = version(r);
        if (!Set.of("draft", "returned").contains(r.get("status"))) {
            conflict("Only a draft or returned microsite can be edited.");
        }
        if (b.containsKey("notes")) {
            r.put("notes", text(b.get("notes")).trim());
        }
        if (b.containsKey("primaryColor")) {
            String primary = color(b.get("primaryColor"), "primaryColor");
            if (primary != null) r.put("primaryColor", primary);
        }
        if (b.containsKey("accentColor")) {
            String accent = color(b.get("accentColor"), "accentColor");
            if (accent != null) r.put("accentColor", accent);
        }
        if (b.containsKey("monogram")) {
            String mono = text(b.get("monogram")).trim().toUpperCase(java.util.Locale.ROOT);
            if (mono.isEmpty() || mono.length() > 4) invalid("Use a monogram between 1 and 4 characters.", "monogram");
            r.put("monogram", mono);
        }
        if (b.containsKey("ndaRequired")) {
            r.put("ndaRequired", Boolean.TRUE.equals(b.get("ndaRequired")));
        }
        if (b.containsKey("ndaSummary")) {
            r.put("ndaSummary", text(b.get("ndaSummary")).trim());
        }
        if (b.containsKey("sections")) {
            if (!(b.get("sections") instanceof List<?> rawSections) || rawSections.isEmpty()) {
                invalid("Keep at least one section in the microsite.", "sections");
            }
            List<?> rawList = (List<?>) b.get("sections");
            if (rawList.size() > 20) {
                invalid("Keep microsites to at most 20 sections.", "sections");
            }
            List<Map<String, Object>> nextSections = new ArrayList<>();
            int pos = 0;
            for (Object item : rawList) {
                Map<String, Object> s = object(item);
                String title = text(s.get("title")).trim();
                if (title.isEmpty() || title.length() > 200) {
                    invalid("Give every section a title under 200 characters.", "sections");
                }
                String secId = text(s.get("id")).trim();
                if (secId.isEmpty()) secId = "SEC-" + (++pos);
                else ++pos;
                String kind = textOr(s.get("kind"), "custom");
                if (!Set.of("overview", "journeys", "capabilities", "requirements", "security", "proposal", "custom").contains(kind)) {
                    kind = "custom";
                }
                String audience = textOr(s.get("audience"), "ALL");
                boolean visible = !Boolean.FALSE.equals(s.get("visible"));
                nextSections.add(map(
                        "id", secId,
                        "kind", kind,
                        "title", title,
                        "heading", text(s.get("heading")).trim(),
                        "body", text(s.get("body")).trim(),
                        "audience", audience,
                        "visible", visible,
                        "order", pos));
            }
            r.put("sections", nextSections);
        }
        refreshGuards(r);
        bump(r);
        saveRoom(c, r, was, "room.updated", map("sections", records(r.get("sections")).size()));
        return roomView(c, roles, r);
    }

    @Transactional
    public Map<String, Object> addDocument(Caller c, String id, String match, Map<String, Object> b) {
        String title = required(b, "title", "Enter a document title.");
        String category = textOr(b.get("category"), "submission");
        String rawFileName = required(b, "fileName", "Choose a file to attach.");
        String mimeType = textOr(b.get("mimeType"), "application/octet-stream");
        String summary = b.get("summary") instanceof String s && !s.isBlank() ? s.trim() : null;
        boolean requiresNda = Boolean.TRUE.equals(b.get("requiresNda"));
        String contentB64 = b.get("contentBase64") instanceof String s ? s.trim() : null;
        byte[] payload;
        if (contentB64 != null && !contentB64.isEmpty()) {
            try {
                payload = Base64.getDecoder().decode(contentB64);
            } catch (IllegalArgumentException e) {
                throw new ApiException(ErrorCode.VAL_FMT, "Document payload must be valid base64.", "contentBase64");
            }
        } else {
            String fallbackText = title + "\n\n" + (summary != null ? summary : "Prepared microsite document.");
            payload = fallbackText.getBytes(StandardCharsets.UTF_8);
        }
        return addDocumentStream(c, id, match, title, category, summary, rawFileName, mimeType, requiresNda,
                new ByteArrayInputStream(payload));
    }

    @Transactional
    public Map<String, Object> addDocumentStream(Caller c, String id, String match,
                                                 String rawTitle, String rawCategory, String rawSummary,
                                                 String rawFileName, String rawMimeType, boolean requiresNda,
                                                 InputStream contentStream) {
        Set<String> roles = gate.require(c, "DS-STU-02");
        gate.role(c, "SEL");
        Map<String, Object> r = lockRoom(id);
        gate.resource(c, r);
        gate.version(match, r);
        long was = version(r);
        if (!Set.of("draft", "returned").contains(r.get("status"))) {
            conflict("Only a draft or returned microsite can have documents attached.");
        }
        String title = rawTitle == null ? "" : rawTitle.trim();
        if (title.isEmpty()) invalid("Enter a document title.", "title");
        if (title.length() > 300) invalid("Keep the document title under 300 characters.", "title");
        String category = rawCategory == null || rawCategory.isBlank() ? "submission" : rawCategory.trim();
        if (!Set.of("submission", "technical", "security").contains(category)) {
            invalid("Choose submission, technical, or security as the document category.", "category");
        }
        String fileName = rawFileName == null ? "" : rawFileName.replaceAll("[\\\\/]+", "_").trim();
        if (fileName.isEmpty() || fileName.length() > 300) invalid("Enter a valid file name.", "fileName");
        String mimeType = rawMimeType == null || rawMimeType.isBlank() ? "application/octet-stream" : rawMimeType.trim();
        if (mimeType.length() > 120) mimeType = mimeType.substring(0, 120);
        String summary = rawSummary == null || rawSummary.isBlank()
                ? "Prepared for " + text(r.get("accountName")) + "."
                : rawSummary.trim();
        if (summary.length() > 2000) invalid("Keep the document summary under 2000 characters.", "summary");
        if (contentStream == null) {
            invalid("Attach a file to upload.", "file");
        }

        int seq = dao.nextSeq(c.login());
        String docId = "DOC-" + seq;
        String storageKey = "rooms/" + id + "/" + docId;
        DocumentObjectStorage.StoredObject stored = objectStorage.put(storageKey, contentStream, maxDocumentBytes);
        try {
            Instant now = clock.instant();
            Map<String, Object> doc = map("id", docId, "title", title, "category", category, "summary", summary,
                    "fileName", fileName, "mimeType", mimeType, "sizeBytes", stored.sizeBytes(), "requiresNda", requiresNda);
            dao.insertRoomDocument(id, doc, stored.key(), stored.sha256(), now, c.login());
            bump(r);
            saveRoom(c, r, was, "room.document.added",
                    map("docId", docId, "fileName", fileName, "sizeBytes", stored.sizeBytes(), "requiresNda", requiresNda));
            return roomView(c, roles, dao.room(id, false).orElse(r));
        } catch (RuntimeException e) {
            objectStorage.delete(stored.key());
            throw e;
        }
    }

    @Transactional
    public Map<String, Object> deleteDocument(Caller c, String id, String docId, String match) {
        Set<String> roles = gate.require(c, "DS-STU-02");
        gate.role(c, "SEL");
        Map<String, Object> r = lockRoom(id);
        gate.resource(c, r);
        gate.version(match, r);
        long was = version(r);
        if (!Set.of("draft", "returned").contains(r.get("status"))) {
            conflict("Only a draft or returned microsite can have documents removed.");
        }
        Optional<String> removedKey = dao.deleteRoomDocument(id, docId);
        if (removedKey.isEmpty()) {
            throw notFound("Document not found in this microsite.");
        }
        String storageKey = removedKey.get();
        if (!storageKey.isBlank()) {
            if (TransactionSynchronizationManager.isSynchronizationActive()) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        objectStorage.delete(storageKey);
                    }
                });
            } else {
                objectStorage.delete(storageKey);
            }
        }
        bump(r);
        saveRoom(c, r, was, "room.document.removed", map("docId", docId));
        return roomView(c, roles, dao.room(id, false).orElse(r));
    }

    @Transactional
    public Map<String, Object> resolveGuard(Caller c, String id, String guardId, String match) {
        Set<String> roles = gate.require(c, "DS-STU-02"); gate.role(c, "SEL");
        Map<String, Object> r = lockRoom(id); gate.resource(c, r); gate.version(match, r); long was = version(r);
        if ("published".equals(r.get("status"))) conflict("A published room cannot have draft guard checks changed.");
        Map<String, Object> guard = records(r.get("guards")).stream().filter(g -> guardId.equals(g.get("id"))).findFirst().orElseThrow(() -> notFound("Guard check not found."));
        if ("G-COPY".equals(guardId)) {
            String copyText = combinedCopyText(text(r.get("notes")), records(r.get("sections")));
            List<String> foreign = foreignClientNames(text(r.get("accountName")), copyText);
            if (!foreign.isEmpty()) {
                throw new ApiException(ErrorCode.GUARD_OPEN,
                        "Remove other client names from the room copy before resolving: " + String.join(", ", foreign));
            }
            List<String> internal = internalTerms(copyText);
            if (!internal.isEmpty()) {
                throw new ApiException(ErrorCode.GUARD_OPEN,
                        "Remove internal draft terms before resolving: " + String.join(", ", internal));
            }
        }
        if ("G-BRAND".equals(guardId)) {
            double ratio = contrastOnWhite(text(r.get("primaryColor")));
            if (ratio < 4.5) {
                throw new ApiException(ErrorCode.GUARD_OPEN,
                        String.format(java.util.Locale.ROOT,
                                "Primary brand colour contrast on white is %.2f:1 (WCAG AA requires at least 4.5:1).", ratio));
            }
        }
        guard.put("status", "pass"); guard.put("detail", guard.get("detail") + " Verified by " + c.displayName() + ".");
        bump(r); saveRoom(c, r, was, "room.guard.resolved", map("guardId", guardId));
        return roomView(c, roles, r);
    }

    @Transactional
    public Map<String, Object> submitRoom(Caller c, String id, String match) {
        Set<String> roles = gate.require(c, "DS-STU-02"); gate.role(c, "SEL");
        Map<String, Object> r = lockRoom(id); gate.resource(c, r); gate.version(match, r); long was = version(r);
        if (!Set.of("draft", "returned").contains(r.get("status"))) conflict("Only a draft or returned microsite can be submitted for approval.");
        enforceRealPrePublishChecks(r);
        if (records(r.get("guards")).stream().anyMatch(g -> !"pass".equals(g.get("status")))) throw new ApiException(ErrorCode.GUARD_OPEN, "Resolve every guard item before submitting for approval.");
        r.put("status", "in_review"); r.remove("reviewNote"); bump(r);
        saveRoom(c, r, was, "room.submitted", Map.of());
        return roomView(c, roles, r);
    }

    @Transactional
    public Map<String, Object> approveRoom(Caller c, String id, String match) {
        Set<String> roles = gate.require(c, "DS-STU-02");
        if (!roles.contains("FAP")) throw new ApiException(ErrorCode.ROOM_READ_ONLY, "Only a Final Approver can publish a microsite.");
        Map<String, Object> r = lockRoom(id); gate.resource(c, r); gate.version(match, r); long was = version(r);
        if (!"in_review".equals(r.get("status"))) conflict("Submit this microsite for approval before publishing.");
        enforceRealPrePublishChecks(r);
        if (records(r.get("guards")).stream().anyMatch(g -> !"pass".equals(g.get("status")))) throw new ApiException(ErrorCode.GUARD_OPEN, "All guard checks must pass before publishing.");
        String guestRoomRef = publishNeutralGuestRoom(c, r);
        r.put("status", "published"); r.put("approvedBy", c.displayName()); r.put("approvedAt", clock.instant().toString());
        r.put("expiresAt", clock.instant().plus(number(r.get("expiryDays"), 30), ChronoUnit.DAYS).toString());
        r.put("guestRoomRef", guestRoomRef);
        r.put("shareUrl", "/room-access?room=" + guestRoomRef);
        r.remove("reviewNote");
        records(r.get("versions")).forEach(v -> { if (number(v.get("versionNumber"), 0) == 1) { v.put("status", "live"); v.put("approvedBy", c.displayName()); v.put("approvedAt", clock.instant().toString()); } else v.put("status", "superseded"); });
        bump(r); saveRoom(c, r, was, "room.published", map("guestRoomRef", guestRoomRef));
        return roomView(c, roles, r);
    }

    @Transactional
    public Map<String, Object> returnRoom(Caller c, String id, String match, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-STU-02"); gate.role(c, "FAP");
        Map<String, Object> r = lockRoom(id); gate.resource(c, r); gate.version(match, r); long was = version(r);
        String note = text(b.get("note")).trim();
        if (!"in_review".equals(r.get("status"))) conflict("Only a microsite awaiting approval can be returned.");
        if (note.length() < 4) invalid("Add a short note explaining what needs to change.", "note");
        r.put("status", "returned"); r.put("reviewNote", note); bump(r);
        saveRoom(c, r, was, "room.returned", map("note", note));
        return roomView(c, roles, r);
    }

    @Transactional
    public Map<String, Object> createVersion(Caller c, String id, String match, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-STU-03"); gate.role(c, "SEL");
        Map<String, Object> r = lockRoom(id); gate.resource(c, r); gate.version(match, r); long was = version(r);
        String summary = text(b.get("summary")).trim();
        if (!"published".equals(r.get("status"))) conflict("Publish the initial microsite before creating an update.");
        if (records(r.get("versions")).stream().anyMatch(v -> "draft".equals(v.get("status")))) conflict("Finish the current update before creating another.");
        if (summary.length() < 4) invalid("Describe what changed in this version.", "summary");
        int next = records(r.get("versions")).stream().mapToInt(v -> number(v.get("versionNumber"), 0)).max().orElse(0) + 1;
        List<Map<String, Object>> versions = records(r.get("versions"));
        versions.add(0, map("versionNumber", next, "status", "draft", "summary", summary, "createdBy", c.displayName(), "createdAt", clock.instant().toString()));
        r.put("versions", versions); bump(r); saveRoom(c, r, was, "room.version.created", map("versionNumber", next));
        return roomView(c, roles, r);
    }

    @Transactional
    public Map<String, Object> approveVersion(Caller c, String id, int target, String match) {
        Set<String> roles = gate.require(c, "DS-STU-03"); gate.role(c, "FAP");
        Map<String, Object> r = lockRoom(id); gate.resource(c, r); gate.version(match, r); long was = version(r);
        List<Map<String, Object>> versions = records(r.get("versions"));
        Map<String, Object> selected = versions.stream().filter(v -> number(v.get("versionNumber"), 0) == target).findFirst().orElseThrow(() -> notFound("Version not found."));
        if (!"published".equals(r.get("status")) || !"draft".equals(selected.get("status"))) conflict("Only a pending update to a published microsite can be promoted.");
        if (records(r.get("guards")).stream().anyMatch(g -> !"pass".equals(g.get("status")))) conflict("Resolve the guard checks before promoting this update.");
        for (Map<String, Object> v : versions) {
            if (number(v.get("versionNumber"), 0) == target) { v.put("status", "live"); v.put("approvedBy", c.displayName()); v.put("approvedAt", clock.instant().toString()); }
            else if ("live".equals(v.get("status"))) v.put("status", "superseded");
        }
        String guestRoomRef = publishNeutralGuestRoom(c, r);
        r.put("guestRoomRef", guestRoomRef);
        r.put("shareUrl", "/room-access?room=" + guestRoomRef);
        r.put("versions", versions); bump(r); saveRoom(c, r, was, "room.version.approved", map("versionNumber", target, "guestRoomRef", guestRoomRef));
        return roomView(c, roles, r);
    }

    @Transactional
    public Map<String, Object> inviteGuest(Caller c, String id, String key, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-SEL-01"); gate.role(c, "SEL");
        return store.idempotent(c, checkedKey(key), "pursuit.invite-guest:" + id, b, () -> {
            Map<String, Object> r = lockRoom(id); gate.resource(c, r); long was = version(r);
            String name = required(b, "name", "Enter the guest name.");
            String email = required(b, "email", "Enter a valid email address.");
            if (!EMAIL.matcher(email).matches()) invalid("Enter a valid email address.", "email");
            String role = text(b.get("role"));
            if (!ROLE_TITLES.containsKey(role)) invalid("Choose a client buying-team role.", "role");
            int days = Math.max(7, Math.min(90, number(b.get("expiryDays"), 30)));
            int seq = dao.nextSeq(c.login());
            String gid = "G-" + seq;
            String base = textOr(r.get("shareUrl"), "https://demo.deal-studio.example/rooms/" + id.toLowerCase());
            List<Map<String, Object>> guests = records(r.get("guests"));
            String inviteQuery = "RM-AH-2027".equals(id) ? "?invite=" + inviteSecret() : "?room=" + id + "&invite=" + inviteSecret();
            guests.add(0, map("id", gid, "name", name, "email", email, "role", role, "roleTitle", ROLE_TITLES.get(role), "status", "active",
                    "inviteUrl", base + inviteQuery, "expiresAt", clock.instant().plus(days, ChronoUnit.DAYS).toString()));
            r.put("guests", guests); bump(r);
            saveRoom(c, r, was, "room.guest.invited", map("guestId", gid, "role", role));
            return roomView(c, roles, r);
        });
    }

    private static String inviteSecret() {
        byte[] bytes = new byte[24];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    @Transactional
    public Map<String, Object> guestAction(Caller c, String id, String guestId, String action, String match) {
        Set<String> roles = gate.require(c, "DS-SEL-01"); gate.role(c, "SEL");
        Map<String, Object> r = lockRoom(id); gate.resource(c, r); gate.version(match, r); long was = version(r);
        Map<String, Object> g = records(r.get("guests")).stream().filter(x -> guestId.equals(x.get("id"))).findFirst().orElseThrow(() -> notFound("Guest not found."));
        if (!Set.of("expire", "extend", "reissue").contains(action)) invalid("Choose extend, reissue or revoke.", "action");
        if ("expire".equals(action)) { g.put("status", "expired"); g.put("expiresAt", clock.instant().toString()); }
        else {
            g.put("status", "active"); g.put("expiresAt", clock.instant().plus(30, ChronoUnit.DAYS).toString());
            if ("reissue".equals(action)) {
                int seq = dao.nextSeq(c.login());
                String inviteQuery = "RM-AH-2027".equals(id) ? "?invite=" + inviteSecret() : "?room=" + id + "&invite=" + inviteSecret();
                String url = text(g.get("inviteUrl")).split("\\?", 2)[0] + inviteQuery;
                g.put("inviteUrl", url);
            }
        }
        bump(r); saveRoom(c, r, was, "room.guest." + ("expire".equals(action) ? "revoked" : action), map("guestId", guestId));
        return roomView(c, roles, r);
    }

    public List<Map<String, Object>> opportunities(Caller c) {
        Set<String> roles = requireAny(c, "DS-SEL-04", "DS-SEL-05", "DS-SEL-06");
        return dao.opportunities().stream().filter(o -> visible(c, o)).map(o -> oppView(c, roles, o)).toList();
    }

    private boolean visible(Caller caller, Map<String, Object> record) {
        try {
            gate.resource(caller, record);
            return true;
        } catch (ApiException e) {
            if (Set.of(ErrorCode.NO_PERMISSION, ErrorCode.OUT_OF_SCOPE, ErrorCode.NOT_ON_DEAL_TEAM, ErrorCode.NOT_FOUND)
                    .contains(e.code())) return false;
            throw e;
        }
    }

    @Transactional
    public Map<String, Object> createOpportunity(Caller c, String key, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-SEL-04"); gate.role(c, "SEL");
        return store.idempotent(c, checkedKey(key), "pursuit.create-opportunity", b, () -> {
            String account = required(b, "accountName", "Enter the account name.");
            String contact = required(b, "contactName", "Enter the primary contact name.");
            String topic = required(b, "topic", "Enter the opportunity topic.");
            String stage = textOr(b.get("initialStage"), "P0");
            if (!Set.of("P0", "P3").contains(stage)) invalid("Start at P0 or P3.", "initialStage");
            int seq = dao.nextSeq(c.login());
            String ref = "OPP-2027-0" + seq;
            Map<String, Object> opp = map("ref", ref, "version", 1, "accountName", account, "contactName", contact, "topic", topic,
                    "leadSource", textOr(b.get("leadSource"), "Direct Outreach"), "businessUnit", textOr(b.get("businessUnit"), "iGCB / Wealth"),
                    "leadCategory", textOr(b.get("leadCategory"), "Prospect"), "lob", textOr(b.get("lob"), "Private Banking"),
                    "stage", stage, "outcome", "open", "ownerName", c.displayName(), "updatedAt", clock.instant().toString(),
                    "currency", "GBP", "bidDecision", map("verdict", "pending", "winThemes", "", "competitiveEdge", "", "commercialNotes", "", "agreed", false));
            for (String f : List.of("dealType", "estRevenue", "estCloseDate")) if (b.containsKey(f)) opp.put(f, b.get(f));
            dao.insertOpportunity(opp, c.login());
            dao.register(ref, opp.get("productLine"), opp.get("engagementType"), opp.get("ownerName"));
            store.changed(c, "opportunity.created", "OPPORTUNITY", ref, Map.of());
            return oppView(c, roles, opp);
        });
    }

    @Transactional
    public Map<String, Object> updateOpportunity(Caller c, String ref, String match, Map<String, Object> patch) {
        Set<String> roles = gate.require(c, "DS-SEL-04"); gate.role(c, "SEL");
        Map<String, Object> o = lockOpportunity(ref); gate.resource(c, resourceRecord(o)); gate.version(match, o); long was = version(o);
        if (!"open".equals(o.get("outcome"))) throw new ApiException(ErrorCode.OPP_CLOSED, "Closed opportunities cannot be edited.");
        for (String field : patch.keySet()) {
            if (!EDITABLE.contains(field)) throw new ApiException(ErrorCode.FIELD_READ_ONLY, "Use the dedicated action to change this field.", field);
        }
        if (patch.containsKey("fitmentPct")) range(patch.get("fitmentPct"), "fitmentPct", 0, 100);
        if (patch.containsKey("estRevenue")) range(patch.get("estRevenue"), "estRevenue", 0, Double.MAX_VALUE);
        if (patch.containsKey("dwpFactors")) {
            Map<String, Object> factors = object(patch.get("dwpFactors"));
            if (!Set.of("sponsorAccess", "solutionFit", "commercialAlignment", "competitiveEdge").equals(factors.keySet())
                    || factors.values().stream().anyMatch(v -> !Set.of(10, 20, 30, 40).contains(number(v, -1)))) invalid("Choose 10, 20, 30 or 40 for every probability factor.", "dwpFactors");
            o.put("dwpFactors", factors);
            int total = factors.values().stream().mapToInt(v -> number(v, 0)).sum();
            o.put("dwpScore", Math.round((total / 160.0) * 100));
        }
        patch.forEach(o::put); bump(o);
        saveOpportunity(c, o, was, "opportunity.updated", map("fields", List.copyOf(patch.keySet())));
        return oppView(c, roles, o);
    }

    @Transactional
    public Map<String, Object> advance(Caller c, String ref, String match) {
        Set<String> roles = gate.require(c, "DS-SEL-04"); gate.role(c, "SEL");
        Map<String, Object> o = lockOpportunity(ref); gate.resource(c, resourceRecord(o)); gate.version(match, o); long was = version(o); requireOpen(o);
        int idx = STAGES.indexOf(o.get("stage"));
        if (idx >= STAGES.size() - 1) conflict("Opportunity is already at P5 closure.");
        List<String> missing = missing(o);
        if (!missing.isEmpty()) throw new ApiException(ErrorCode.VAL_REQ, "Complete mandatory " + o.get("stage") + " fields before advancing: " + String.join(", ", missing) + ".", missing.get(0));
        o.put("stage", STAGES.get(idx + 1)); bump(o);
        saveOpportunity(c, o, was, "opportunity.stage.advanced", map("stage", o.get("stage")));
        return oppView(c, roles, o);
    }

    @Transactional
    public Map<String, Object> bidDecision(Caller c, String ref, String match, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-SEL-05");
        Map<String, Object> o = lockOpportunity(ref); gate.resource(c, resourceRecord(o)); gate.version(match, o); long was = version(o); requireOpen(o);
        String mode = text(b.get("mode"));
        if (!Set.of("recommend", "agree").contains(mode)) invalid("Choose whether to recommend or confirm the decision.", "mode");
        Map<String, Object> bid = object(o.get("bidDecision"));
        if ("agree".equals(mode)) {
            gate.role(c, "BUH");
            if ("pending".equals(bid.get("verdict")) || !bid.containsKey("recommendedBy")) conflict("Record the strategy call recommendation before confirming it.");
            if (b.containsKey("verdict") && !bid.get("verdict").equals(b.get("verdict"))) conflict("Review and confirm the recorded recommendation.");
            bid.put("agreed", true); bid.put("agreedBy", c.displayName()); bid.put("agreedAt", clock.instant().toString());
        } else {
            gate.role(c, "SEL");
            String verdict = text(b.get("verdict"));
            if (!Set.of("bid", "no_bid").contains(verdict)) invalid("Choose Bid or No-Bid.", "verdict");
            String themes = required(b, "winThemes", "Capture the strategy call win themes.");
            bid.put("verdict", verdict); bid.put("callDate", textOr(b.get("callDate"), LocalDate.ofInstant(clock.instant(), clock.getZone()).toString()));
            if (b.containsKey("rfpDueDate")) bid.put("rfpDueDate", b.get("rfpDueDate"));
            bid.put("winThemes", themes); bid.put("competitiveEdge", text(b.get("competitiveEdge")).trim());
            bid.put("commercialNotes", text(b.get("commercialNotes")).trim());
            bid.put("recommendedBy", c.displayName()); bid.put("recommendedAt", clock.instant().toString());
            bid.remove("agreedBy"); bid.remove("agreedAt"); bid.put("agreed", false);
        }
        o.put("bidDecision", bid); bump(o);
        saveOpportunity(c, o, was, "opportunity.bid-decision." + mode, map("verdict", bid.get("verdict")));
        return oppView(c, roles, o);
    }

    @Transactional
    public Map<String, Object> close(Caller c, String ref, String match, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-SEL-06"); gate.role(c, "SEL");
        Map<String, Object> o = lockOpportunity(ref); gate.resource(c, resourceRecord(o)); gate.version(match, o); long was = version(o); requireOpen(o);
        String outcome = text(b.get("outcome"));
        if (!Set.of("won", "lost").contains(outcome)) invalid("Choose Won or Lost.", "outcome");
        String date = required(b, "actualCloseDate", "Enter the actual close date.");
        double revenue = decimal(b.get("actualRevenue"), "actualRevenue");
        if (revenue < 0 || ("won".equals(outcome) && revenue <= 0)) invalid("Enter actual revenue; won opportunities require a positive amount.", "actualRevenue");
        if ("lost".equals(outcome) && !LOST.contains(text(b.get("lostReason")))) invalid("Select a closure reason when closing as Lost.", "lostReason");
        String summary = required(b, "summary", "Enter a short win/loss analysis summary.");
        if (summary.length() < 6) invalid("Enter a short win/loss analysis summary.", "summary");
        o.put("stage", "P5"); o.put("outcome", outcome); o.put("closure", map("outcome", outcome, "actualCloseDate", date,
                "actualRevenue", revenue, "lostReason", "lost".equals(outcome) ? b.get("lostReason") : null,
                "competitor", textOr(b.get("competitor"), text(o.get("competitor"))), "summary", summary,
                "closedBy", c.displayName(), "closedAt", clock.instant().toString())); bump(o);
        saveOpportunity(c, o, was, "opportunity.closed", map("outcome", outcome, "actualRevenue", revenue));
        return oppView(c, roles, o);
    }

    // --------------------------------------------------------------------- Delivery Handover (DS-SEL-08)
    public List<Map<String, Object>> handovers(Caller c) {
        Set<String> roles = requireAny(c, "DS-SEL-08");
        Map<String, Map<String, Object>> saved = dao.handovers();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> o : dao.opportunities()) {
            if (!visible(c, o)) continue;
            if (!"won".equals(o.get("outcome")) && !"P4".equals(o.get("stage")) && !"P3".equals(o.get("stage"))) continue;
            String ref = text(o.get("ref"));
            Map<String, Object> existing = saved.containsKey(ref) ? new LinkedHashMap<>(saved.get(ref)) : defaultHandover(o);
            existing.put("access", map("edit", roles.contains("SEL") && !"baselined".equals(existing.get("status")),
                    "baseline", roles.contains("SEL") && !"baselined".equals(existing.get("status")),
                    "viewCommercial", roles.contains("COM") || roles.contains("SEL")));
            out.add(existing);
        }
        return out;
    }

    @Transactional
    public Map<String, Object> updateHandover(Caller c, String oppRef, String match, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-SEL-08"); gate.role(c, "SEL");
        Map<String, Object> o = lockOpportunity(oppRef);
        gate.resource(c, resourceRecord(o));
        Map<String, Object> h = dao.handover(oppRef).map(found -> (Map<String, Object>) new LinkedHashMap<>(found)).orElseGet(() -> defaultHandover(o));
        gate.version(match, h);
        long was = version(h);
        if ("baselined".equals(h.get("status"))) conflict("A baselined handover cannot be edited.");
        if (b.containsKey("deliveryLead")) h.put("deliveryLead", text(b.get("deliveryLead")).trim());
        if (b.containsKey("kickoffDate")) h.put("kickoffDate", text(b.get("kickoffDate")).trim());
        if (b.containsKey("notes")) h.put("notes", text(b.get("notes")).trim());
        if (b.get("checklist") instanceof List<?> rawList) {
            List<Map<String, Object>> next = new ArrayList<>();
            for (Object item : rawList) {
                Map<String, Object> row = new LinkedHashMap<>(object(item));
                next.add(map("id", text(row.get("id")), "label", text(row.get("label")), "done", Boolean.TRUE.equals(row.get("done"))));
            }
            h.put("checklist", next);
        }
        h.put("version", number(h.get("version"), 1) + 1);
        h.put("updatedAt", clock.instant().toString());
        saveHandover(c, h, was, "handover.updated", Map.of());
        Map<String, Object> out = new LinkedHashMap<>(h);
        out.put("access", map("edit", roles.contains("SEL"), "baseline", roles.contains("SEL"), "viewCommercial", true));
        return out;
    }

    @Transactional
    public Map<String, Object> baselineHandover(Caller c, String oppRef, String match) {
        Set<String> roles = gate.require(c, "DS-SEL-08"); gate.role(c, "SEL");
        Map<String, Object> o = lockOpportunity(oppRef);
        gate.resource(c, resourceRecord(o));
        Map<String, Object> h = dao.handover(oppRef).map(found -> (Map<String, Object>) new LinkedHashMap<>(found)).orElseGet(() -> defaultHandover(o));
        gate.version(match, h);
        long was = version(h);
        if ("baselined".equals(h.get("status"))) conflict("This handover is already baselined.");
        if (text(h.get("deliveryLead")).isBlank()) invalid("Assign a delivery lead before baselining.", "deliveryLead");
        boolean incomplete = records(h.get("checklist")).stream().anyMatch(item -> !Boolean.TRUE.equals(item.get("done")));
        if (incomplete) conflict("Complete every handover checklist item before baselining.");
        h.put("status", "baselined");
        h.put("baselinedBy", c.displayName());
        h.put("baselinedAt", clock.instant().toString());
        h.put("version", number(h.get("version"), 1) + 1);
        h.put("updatedAt", clock.instant().toString());
        saveHandover(c, h, was, "handover.baselined", map("deliveryLead", h.get("deliveryLead")));
        Map<String, Object> out = new LinkedHashMap<>(h);
        out.put("access", map("edit", false, "baseline", false, "viewCommercial", roles.contains("COM") || roles.contains("SEL")));
        return out;
    }

    private Map<String, Object> defaultHandover(Map<String, Object> opp) {
        boolean won = "won".equals(opp.get("outcome"));
        return map("opportunityRef", opp.get("ref"), "version", 1, "accountName", opp.get("accountName"),
                "topic", opp.get("topic"), "stage", opp.get("stage"), "outcome", opp.get("outcome"),
                "roomId", opp.get("roomId"), "contractValue", opp.get("estRevenue"), "currency", textOr(opp.get("currency"), "GBP"),
                "status", won ? "ready" : "draft", "deliveryLead", won ? "Meera Krishnan" : "",
                "kickoffDate", "2027-02-08",
                "notes", "Accepted Deal Room scope, commercial terms, and security pack ready for implementation kickoff.",
                "updatedAt", opp.get("updatedAt"),
                "checklist", List.of(
                        map("id", "CHK-SCOPE", "label", "Accepted feature selection & delivery weeks locked", "done", won),
                        map("id", "CHK-COMM", "label", "Commercial proposal & discount approvals signed off", "done", won),
                        map("id", "CHK-NDA", "label", "Mutual NDA & security architecture pack archived", "done", true),
                        map("id", "CHK-SBX", "label", "Evaluation sandbox data pack & Day-0 assumptions captured", "done", false)));
    }

    // --------------------------------------------------------------------- Campaign & Event Rooms (DS-STU-04)
    public List<Map<String, Object>> campaigns(Caller c) {
        Set<String> roles = requireAny(c, "DS-STU-04");
        return dao.campaigns().stream().map(row -> campaignView(row, roles)).toList();
    }

    @Transactional
    public Map<String, Object> createCampaign(Caller c, String key, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-STU-04"); gate.role(c, "MKT");
        return store.idempotent(c, checkedKey(key), "pursuit.create-campaign", b, () -> {
            String title = required(b, "title", "Enter the campaign or event name.");
            String eventName = required(b, "eventName", "Enter the event or programme name.");
            String productLine = textOr(b.get("productLine"), "iGCB / Wealth");
            int days = integer(b.get("expiryDays"), "expiryDays", 7, 180);
            int seq = dao.nextSeq(c.login());
            String id = "CMP-2027-" + seq;
            String slug = title.toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
            Map<String, Object> campaign = map("id", id, "version", 1, "title", title, "eventName", eventName,
                    "productLine", productLine, "status", "live",
                    "shareUrl", "https://demo.deal-studio.example/campaigns/" + slug,
                    "expiresAt", clock.instant().plus(days, ChronoUnit.DAYS).toString(),
                    "createdBy", c.displayName(), "updatedAt", clock.instant().toString(),
                    "invites", new ArrayList<>(), "leads", new ArrayList<>());
            dao.insertCampaign(campaign, c.login());
            store.changed(c, "campaign.created", "CAMPAIGN_ROOM", id, map("eventName", eventName));
            return campaignView(campaign, roles);
        });
    }

    @Transactional
    public Map<String, Object> inviteCampaign(Caller c, String campaignId, String match, Map<String, Object> b) {
        Set<String> roles = gate.require(c, "DS-STU-04"); gate.role(c, "MKT");
        Map<String, Object> campaign = dao.campaign(campaignId, true).orElseThrow(() -> notFound("Campaign room not found."));
        gate.version(match, campaign);
        long was = version(campaign);
        List<String> rawEmails = b.get("emails") instanceof List<?> items
                ? items.stream().map(PursuitService::text).map(String::trim).filter(s -> !s.isBlank()).toList()
                : List.of();
        if (rawEmails.isEmpty()) invalid("Enter at least one attendee email address.", "emails");
        List<Map<String, Object>> invites = new ArrayList<>(records(campaign.get("invites")));
        List<Map<String, Object>> leads = new ArrayList<>(records(campaign.get("leads")));
        String now = clock.instant().toString();
        for (String email : rawEmails) {
            if (!EMAIL.matcher(email).matches()) invalid("Invalid email address: " + email, "emails");
            if (invites.stream().anyMatch(i -> email.equalsIgnoreCase(text(i.get("email"))))) continue;
            String account = email.substring(email.indexOf('@') + 1).split("\\.")[0];
            String niceAccount = account.isBlank() ? "Invited Account"
                    : Character.toUpperCase(account.charAt(0)) + account.substring(1) + " Bank";
            invites.add(0, map("email", email, "status", "invited", "invitedAt", now));
            leads.add(0, map("id", "CL-" + (leads.size() + 1), "accountName", niceAccount, "email", email,
                    "campaignTitle", campaign.get("title"), "status", "new", "capturedAt", now));
        }
        campaign.put("invites", invites);
        campaign.put("leads", leads);
        campaign.put("version", number(campaign.get("version"), 1) + 1);
        campaign.put("updatedAt", now);
        if (!dao.updateCampaign(campaign, was, c.login())) throw stale();
        store.changed(c, "campaign.bulk_invited", "CAMPAIGN_ROOM", campaignId, map("count", rawEmails.size()));
        return campaignView(campaign, roles);
    }

    private static Map<String, Object> campaignView(Map<String, Object> row, Set<String> roles) {
        Map<String, Object> out = new LinkedHashMap<>(row);
        out.put("access", map("manage", roles.contains("MKT"), "viewLeads", roles.contains("MKT") || roles.contains("SEL")));
        return out;
    }

    // --------------------------------------------------------------------- views, scoping and document mechanics
    private Map<String, Object> roomView(Caller c, Set<String> roles, Map<String, Object> room) {
        gate.resource(c, room);
        Map<String, Object> out = new LinkedHashMap<>(room);
        if (records(out.get("sections")).isEmpty()) {
            out.put("sections", defaultSections(text(out.get("accountName")), textOr(out.get("productLine"), "eMACH.ai"),
                    textOr(out.get("templateName"), "Evaluation Microsite")));
        }
        if (!(out.get("documents") instanceof List<?>)) {
            out.put("documents", new ArrayList<>());
        }
        boolean edit = roles.contains("SEL");
        boolean canEditFields = edit && Set.of("draft", "returned").contains(room.get("status"));
        boolean fapReview = roles.contains("FAP") && "in_review".equals(room.get("status"));
        Map<String, String> fields = new LinkedHashMap<>();
        for (String f : List.of("accountName", "websiteUrl", "productLine", "engagementType", "templateId", "expiryDays", "rfpFileName", "notes",
                "primaryColor", "accentColor", "monogram", "status", "expiresAt", "shareUrl", "ownerName", "updatedAt", "reviewNote", "approvedBy",
                "approvedAt", "guards", "sections", "documents", "ndaRequired", "ndaSummary", "versions", "guests")) {
            boolean editable = (canEditFields && Set.of("accountName", "websiteUrl", "productLine", "engagementType",
                    "templateId", "expiryDays", "rfpFileName", "notes", "primaryColor", "accentColor", "monogram",
                    "sections", "documents", "ndaRequired", "ndaSummary").contains(f))
                    || (fapReview && "reviewNote".equals(f));
            fields.put(f, editable ? "edit" : "read");
        }
        out.put("access", map("edit", edit, "approve", roles.contains("FAP"), "manageGuests", edit, "fields", fields));
        return out;
    }

    private static final List<String> OPP_FIELDS = List.of(
            "accountName", "contactName", "topic", "leadSource", "businessUnit", "leadCategory", "lob", "stage", "outcome",
            "ownerName", "updatedAt", "productPillar", "demoType", "demoDate", "painPoints", "ddrSubmitted", "dealType",
            "estCloseDate", "estRevenue", "currency", "competitor", "fitmentPct", "dwpFactors", "dwpScore", "sowStatus",
            "legalStatus", "bidDecision", "closure", "roomId");

    private Map<String, Object> oppView(Caller c, Set<String> roles, Map<String, Object> opp) {
        gate.resource(c, resourceRecord(opp));
        boolean bidOnly = roles.contains("BID") && !roles.contains("SEL") && !roles.contains("BUH");
        Map<String, Object> out = new LinkedHashMap<>();
        List<String> allowedFields = bidOnly ? List.of("accountName", "topic", "stage", "outcome", "ownerName", "updatedAt", "bidDecision") : OPP_FIELDS;
        Set<String> allowed = new java.util.LinkedHashSet<>(allowedFields);
        allowed.addAll(List.of("ref", "version", "access"));
        opp.forEach((k, v) -> { if (allowed.contains(k)) out.put(k, v); });
        Map<String, Object> bid = object(opp.get("bidDecision"));
        if (bidOnly) out.put("bidDecision", map("verdict", bid.get("verdict"), "rfpDueDate", bid.get("rfpDueDate"), "agreed", bid.get("agreed")));
        boolean open = "open".equals(opp.get("outcome"));
        Map<String, String> fields = new LinkedHashMap<>();
        for (String f : allowedFields) fields.put(f, open && roles.contains("SEL") && EDITABLE.contains(f) ? "edit" : "read");
        out.put("access", map("edit", open && roles.contains("SEL"), "reviewBid", open && (roles.contains("SEL") || roles.contains("BUH")),
                "close", open && roles.contains("SEL"), "fields", fields));
        return out;
    }

    private Map<String, Object> lockRoom(String id) {
        return dao.room(id, true).orElseThrow(() -> notFound("Microsite not found."));
    }

    private Map<String, Object> lockOpportunity(String ref) {
        return dao.opportunity(ref, true).orElseThrow(() -> notFound("Opportunity not found."));
    }

    private void saveRoom(Caller c, Map<String, Object> r, long was, String action, Map<String, ?> detail) {
        if (!dao.updateRoom(r, was, c.login())) throw stale();
        store.changed(c, action, "MICROSITE", text(r.get("id")), detail);
    }

    private void saveOpportunity(Caller c, Map<String, Object> o, long was, String action, Map<String, ?> detail) {
        if (!dao.updateOpportunity(o, was, c.login())) throw stale();
        store.changed(c, action, "OPPORTUNITY", text(o.get("ref")), detail);
    }

    private void saveHandover(Caller c, Map<String, Object> h, long was, String action, Map<String, ?> detail) {
        if (!dao.saveHandover(h, was, c.login())) throw stale();
        store.changed(c, action, "HANDOVER", text(h.get("opportunityRef")), detail);
    }

    /** The record's version as loaded; the row lock taken on load keeps it until we save. */
    private static long version(Map<String, Object> record) {
        return number(record.get("version"), 1);
    }

    /** The same refusal gate.version gives, for the (locked, so unlikely) case where the row moved on anyway. */
    private static ApiException stale() {
        return new ApiException(ErrorCode.VERSION_STALE, "Refresh this record before saving.", "version");
    }

    private Set<String> requireAny(Caller c, String... screens) {
        ApiException refusal = null;
        for (String screen : screens) {
            try { return gate.require(c, screen); }
            catch (ApiException e) {
                if (e.code() != ErrorCode.SCREEN_NOT_ALLOWED) throw e;
                refusal = e;
            }
        }
        throw refusal == null ? new ApiException(ErrorCode.SCREEN_NOT_ALLOWED, "Your role cannot access this pursuit workspace.") : refusal;
    }

    private static Map<String, Object> resourceRecord(Map<String, Object> record) {
        Map<String, Object> scoped = new LinkedHashMap<>(record);
        if (scoped.containsKey("ref")) scoped.remove("roomId");
        return scoped;
    }


    private static Map<String, Object> brand(String account, String website) {
        String clean = account.trim().isEmpty() ? "Private Bank" : account.trim();
        String domain;
        try { domain = URI.create(website.trim()).getHost(); } catch (Exception e) { domain = null; }
        if (domain == null || domain.isBlank()) domain = clean.toLowerCase().replaceAll("[^a-z0-9]+", "") + ".example";
        domain = domain.toLowerCase();
        int hash = 0; for (char ch : domain.toCharArray()) hash = 31 * hash + ch;
        Map<String, String> swatch = PALETTE.get((int) (Integer.toUnsignedLong(hash) % PALETTE.size()));
        String[] words = clean.split("\\s+");
        String monogram = words.length >= 2 ? ("" + words[0].charAt(0) + words[1].charAt(0)).toUpperCase() : clean.substring(0, Math.min(2, clean.length())).toUpperCase();
        String region = domain.endsWith(".ch") ? "Switzerland Zurich" : domain.endsWith(".eu") || domain.endsWith(".de") ? "EU Frankfurt" : "UK London";
        return map("accountName", clean, "domain", domain, "primaryColor", swatch.get("primary"), "accentColor", swatch.get("accent"),
                "monogram", monogram, "tagline", clean + " client evaluation portal", "regionHint", region);
    }

    private static void validateUrl(String value) {
        try { URI uri = URI.create(value); if (!Set.of("http", "https").contains(uri.getScheme()) || uri.getHost() == null) throw new IllegalArgumentException(); }
        catch (Exception e) { invalid("Enter a valid http or https website address.", "websiteUrl"); }
    }

    private static Map<String, String> template(String id) {
        return switch (id) {
            case "tpl-uk-private-wealth" -> Map.of("name", "UK Private Banking & Wealth", "productLine", "Intellect Wealth");
            case "tpl-digital-core-bank" -> Map.of("name", "Digital Core & Retail Banking", "productLine", "Intellect Digital Core");
            case "tpl-corporate-treasury" -> Map.of("name", "Corporate Treasury & Liquidity", "productLine", "Intellect GTB");
            case "tpl-customer-expansion" -> Map.of("name", "Existing Customer Expansion Room", "productLine", "Intellect Wealth");
            default -> throw new ApiException(ErrorCode.VAL_RANGE, "Choose a room template from the available list.", "templateId");
        };
    }

    private static List<String> missing(Map<String, Object> o) {
        return switch (text(o.get("stage"))) {
            case "P0" -> missingText(o, "accountName", "contactName", "topic", "leadSource");
            case "P1" -> missingText(o, "productPillar", "demoDate", "painPoints", "ddrSubmitted");
            case "P2" -> { List<String> x = missingText(o, "dealType", "estCloseDate", "competitor"); if (!(decimalOrZero(o.get("estRevenue")) > 0)) x.add("estRevenue"); yield x; }
            case "P3" -> { List<String> x = new ArrayList<>(); if (!(decimalOrZero(o.get("fitmentPct")) > 0)) x.add("fitmentPct"); if (!(decimalOrZero(o.get("dwpScore")) > 0)) x.add("dwpScore"); if (!"bid".equals(object(o.get("bidDecision")).get("verdict"))) x.add("bidDecision"); yield x; }
            case "P4" -> missingText(o, "sowStatus", "legalStatus");
            default -> new ArrayList<>();
        };
    }

    private static List<String> missingText(Map<String, Object> m, String... fields) {
        List<String> out = new ArrayList<>();
        for (String f : fields) {
            Object v = m.get(f);
            if (v == null || (v instanceof String s && s.isBlank()) || (Boolean.FALSE.equals(v) && "ddrSubmitted".equals(f))) out.add(f);
        }
        return out;
    }

    private static void requireOpen(Map<String, Object> o) { if (!"open".equals(o.get("outcome"))) throw new ApiException(ErrorCode.OPP_CLOSED, "Closed opportunities cannot be changed."); }
    private static String checkedKey(String key) {
        if (key == null || key.isBlank()) throw new ApiException(ErrorCode.VAL_REQ, "Retry-safe creation requires an Idempotency-Key.", "Idempotency-Key");
        if (key.length() < 8 || key.length() > 64) throw new ApiException(ErrorCode.VAL_RANGE, "Use an idempotency key between 8 and 64 characters.", "Idempotency-Key");
        return key;
    }
    private static String required(Map<String, Object> m, String field, String detail) {
        String value = text(m.get(field)).trim(); if (value.isEmpty()) throw new ApiException(ErrorCode.VAL_REQ, detail, field); return value;
    }
    private static String color(Object raw, String field) {
        if (raw == null) return null; String value = text(raw);
        if (!HEX.matcher(value).matches()) throw new ApiException(ErrorCode.VAL_FMT, "Use a six-digit hexadecimal colour.", field); return value;
    }
    private static int integer(Object v, String field, int min, int max) {
        int n = number(v, Integer.MIN_VALUE); if (n < min || n > max || !(v instanceof Number)) throw new ApiException(ErrorCode.VAL_RANGE, "Choose a value between " + min + " and " + max + ".", field); return n;
    }
    private static void range(Object raw, String field, double min, double max) {
        double n = decimal(raw, field); if (n < min || n > max) throw new ApiException(ErrorCode.VAL_RANGE, "Enter a value between " + min + " and " + max + ".", field);
    }
    private static double decimal(Object raw, String field) {
        if (!(raw instanceof Number n) || !Double.isFinite(n.doubleValue())) throw new ApiException(ErrorCode.VAL_RANGE, "Enter a valid number.", field); return n.doubleValue();
    }
    private static double decimalOrZero(Object n) { return n instanceof Number v ? v.doubleValue() : 0; }
    private static int number(Object n, int fallback) { return n instanceof Number v ? v.intValue() : fallback; }
    private static String text(Object v) { return v == null ? "" : String.valueOf(v); }
    private static String textOr(Object v, String fallback) { return v == null || text(v).isBlank() ? fallback : text(v).trim(); }
    private static Object blankNull(Object v) { return v == null || text(v).isBlank() ? null : text(v).trim(); }
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> records(Object raw) {
        return raw instanceof List<?> xs ? new ArrayList<>((List<Map<String, Object>>) xs) : new ArrayList<>();
    }
    @SuppressWarnings("unchecked")
    private static Map<String, Object> object(Object raw) { return raw instanceof Map<?, ?> m ? (Map<String, Object>) m : new LinkedHashMap<>(); }
    private static Map<String, Object> map(Object... pairs) {
        Map<String, Object> out = new LinkedHashMap<>(); for (int i = 0; i < pairs.length; i += 2) out.put((String) pairs[i], pairs[i + 1]); return out;
    }
    private void bump(Map<String, Object> m) { m.put("version", number(m.get("version"), 0) + 1); m.put("updatedAt", clock.instant().toString()); }
    private static void invalid(String detail, String field) { throw new ApiException(ErrorCode.VAL_RANGE, detail, field); }
    private static void conflict(String detail) { throw new ApiException(ErrorCode.LINE_STATE, detail); }
    private static ApiException notFound(String detail) { return new ApiException(ErrorCode.NOT_FOUND, detail); }

    // ------------------------------------------------------------------ Wave 1: real guards & neutral guest room (UXR-001, UXR-004)

    private static final List<String> INTERNAL_TERMS = List.of("TBD", "TODO", "INTERNAL ONLY", "DEMO.DEAL-STUDIO", "DRAFT ONLY");

    private List<Map<String, Object>> initialGuards(String account, String primaryHex, String accentHex, String notes, int days) {
        double ratio = contrastOnWhite(primaryHex);
        boolean brandOk = ratio >= 4.5;
        List<String> foreign = foreignClientNames(account, notes);
        List<String> internal = internalTerms(notes);
        String copyStatus;
        String copyDetail;
        if (!foreign.isEmpty()) {
            copyStatus = "attention";
            copyDetail = "Blocked: found other client name(s) in copy: " + String.join(", ", foreign) + ".";
        } else if (!internal.isEmpty()) {
            copyStatus = "attention";
            copyDetail = "Blocked: found internal draft term(s) in copy: " + String.join(", ", internal) + ".";
        } else {
            copyStatus = "attention";
            copyDetail = "Client-name and internal-term scan passed; review welcome note before submitting.";
        }
        return List.of(
                map("id", "G-BRAND", "label", "Brand colours & AA contrast",
                        "detail", String.format(java.util.Locale.ROOT, "%s / %s contrast on white is %.2f:1 (minimum 4.5:1).", primaryHex, accentHex, ratio),
                        "status", brandOk ? "pass" : "attention"),
                map("id", "G-COPY", "label", "Client-facing wording & name check", "detail", copyDetail, "status", copyStatus),
                map("id", "G-NDA", "label", "Confidentiality gate configured", "detail", "Security pack locked behind mutual NDA.", "status", "pass"),
                map("id", "G-EXPIRY", "label", "Link expiry set", "detail", "Private access expires automatically after " + days + " days.", "status", "pass"));
    }

    private void enforceRealPrePublishChecks(Map<String, Object> r) {
        String account = text(r.get("accountName"));
        String copyText = combinedCopyText(text(r.get("notes")), records(r.get("sections")));
        List<String> foreign = foreignClientNames(account, copyText);
        if (!foreign.isEmpty()) {
            throw new ApiException(ErrorCode.GUARD_OPEN,
                    "Room copy references another client (" + String.join(", ", foreign) + ") and cannot be submitted or published.");
        }
        List<String> internal = internalTerms(copyText);
        if (!internal.isEmpty()) {
            throw new ApiException(ErrorCode.GUARD_OPEN,
                    "Room copy contains internal draft wording (" + String.join(", ", internal) + ") and cannot be submitted or published.");
        }
        double ratio = contrastOnWhite(text(r.get("primaryColor")));
        if (ratio < 4.5) {
            throw new ApiException(ErrorCode.GUARD_OPEN,
                    String.format(java.util.Locale.ROOT,
                            "Primary brand colour fails WCAG AA contrast (%.2f:1 on white; requires 4.5:1).", ratio));
        }
    }

    private void refreshGuards(Map<String, Object> r) {
        String account = text(r.get("accountName"));
        String primaryHex = text(r.get("primaryColor"));
        String accentHex = text(r.get("accentColor"));
        String copyText = combinedCopyText(text(r.get("notes")), records(r.get("sections")));
        double ratio = contrastOnWhite(primaryHex);
        List<String> foreign = foreignClientNames(account, copyText);
        List<String> internal = internalTerms(copyText);
        for (Map<String, Object> g : records(r.get("guards"))) {
            String gid = text(g.get("id"));
            if ("G-BRAND".equals(gid)) {
                g.put("status", ratio >= 4.5 ? "pass" : "attention");
                g.put("detail", String.format(java.util.Locale.ROOT, "%s / %s contrast on white is %.2f:1 (minimum 4.5:1).", primaryHex, accentHex, ratio));
            } else if ("G-COPY".equals(gid)) {
                if (!foreign.isEmpty()) {
                    g.put("status", "attention");
                    g.put("detail", "Blocked: found other client name(s) in copy: " + String.join(", ", foreign) + ".");
                } else if (!internal.isEmpty()) {
                    g.put("status", "attention");
                    g.put("detail", "Blocked: found internal draft term(s) in copy: " + String.join(", ", internal) + ".");
                } else if (!"pass".equals(g.get("status"))) {
                    g.put("detail", "Client-name and internal-term scan passed; review welcome note and sections before submitting.");
                }
            }
        }
    }

    private static String combinedCopyText(String notes, List<Map<String, Object>> sections) {
        StringBuilder sb = new StringBuilder();
        if (notes != null) sb.append(notes).append('\n');
        for (Map<String, Object> s : sections) {
            if (Boolean.FALSE.equals(s.get("visible"))) continue;
            sb.append(text(s.get("title"))).append(' ')
              .append(text(s.get("heading"))).append(' ')
              .append(text(s.get("body"))).append('\n');
        }
        return sb.toString();
    }

    private static List<Map<String, Object>> defaultSections(String account, String productLine, String templateName) {
        String acct = account == null || account.isBlank() ? "your organisation" : account.trim();
        String prod = productLine == null || productLine.isBlank() ? "eMACH.ai" : productLine.trim();
        return new ArrayList<>(List.of(
                map("id", "SEC-OVERVIEW", "kind", "overview", "title", "Executive overview",
                        "heading", "Prepared for " + acct,
                        "body", "A private evaluation workspace bringing together " + prod + " capabilities, journeys, and delivery milestones for " + acct + ".",
                        "audience", "ALL", "visible", true, "order", 1),
                map("id", "SEC-JOURNEYS", "kind", "journeys", "title", "How it works",
                        "heading", "Client & relationship manager journeys",
                        "body", "Step-by-step walkthroughs showing how " + prod + " supports day-one operations for " + acct + ".",
                        "audience", "PBE,PSP", "visible", true, "order", 2),
                map("id", "SEC-CAPABILITIES", "kind", "capabilities", "title", "Capability scope",
                        "heading", templateName + " modular blueprint",
                        "body", "Explore platform and optional capabilities tailored to your target operating model.",
                        "audience", "PBE,PIT", "visible", true, "order", 3),
                map("id", "SEC-SECURITY", "kind", "security", "title", "Security & hosting",
                        "heading", "Residency, compliance, and mutual NDA pack",
                        "body", "Review hosting regions, resilience options, and confidential architecture documentation.",
                        "audience", "PIT,PPR", "visible", true, "order", 4),
                map("id", "SEC-PROPOSAL", "kind", "proposal", "title", "Commercial & delivery plan",
                        "heading", "Joint timeline and investment summary",
                        "body", "Track shared milestones, review commercial assumptions, and align on next steps.",
                        "audience", "PSP,PPR", "visible", true, "order", 5)));
    }

    private List<String> foreignClientNames(String ownAccount, String textToCheck) {
        if (textToCheck == null || textToCheck.isBlank()) {
            return List.of();
        }
        String own = ownAccount == null ? "" : ownAccount.trim().toLowerCase(java.util.Locale.ROOT);
        List<String> found = new ArrayList<>();
        for (String name : nameCheck.find(textToCheck)) {
            String lower = name.trim().toLowerCase(java.util.Locale.ROOT);
            if (!own.isEmpty() && (own.contains(lower) || lower.contains(own))) {
                continue;
            }
            found.add(name);
        }
        return found;
    }

    private static List<String> internalTerms(String textToCheck) {
        if (textToCheck == null || textToCheck.isBlank()) {
            return List.of();
        }
        String upper = textToCheck.toUpperCase(java.util.Locale.ROOT);
        List<String> hits = new ArrayList<>();
        for (String term : INTERNAL_TERMS) {
            if (upper.contains(term)) {
                hits.add(term);
            }
        }
        return hits;
    }

    /** True WCAG 2.1 contrast ratio against pure white (#FFFFFF). */
    static double contrastOnWhite(String hex) {
        if (hex == null || !HEX.matcher(hex).matches()) {
            return 1.0;
        }
        int rgb = Integer.parseInt(hex.substring(1), 16);
        double r = linearize(((rgb >> 16) & 0xFF) / 255.0);
        double g = linearize(((rgb >> 8) & 0xFF) / 255.0);
        double b = linearize((rgb & 0xFF) / 255.0);
        double lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        return (1.0 + 0.05) / (lum + 0.05);
    }

    private static double linearize(double c) {
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }

    /**
     * Creates or updates an isolated, neutral prospect room in DS_ROOM_ROOM and publishes a frozen snapshot via
     * RoomPublisher. Never reuses demo-client copy, files, logins, or URLs.
     */
    private String publishNeutralGuestRoom(Caller approver, Map<String, Object> r) {
        String roomRef = text(r.get("id"));
        String account = text(r.get("accountName"));
        String productLine = textOr(r.get("productLine"), "eMACH.ai");
        String ownerName = textOr(r.get("ownerName"), approver.displayName());
        String note = textOr(r.get("notes"), "Welcome to your tailored " + productLine + " evaluation room.");
        long ownerId = roomDao.resolveOwnerId(ownerName, approver.userId());

        RoomDao.RoomRow guestRoom = roomDao.room(roomRef).orElseGet(() -> roomDao.createQuickRoom(
                roomRef,
                account + " — " + productLine,
                account,
                ownerId,
                "WEALTH",
                productLine,
                "UK",
                approver.login()));

        List<Map<String, Object>> authoredSections = records(r.get("sections"));
        if (authoredSections.isEmpty()) {
            authoredSections = defaultSections(account, productLine, textOr(r.get("templateName"), productLine));
        }
        List<Map<String, Object>> publishedSections = authoredSections.stream()
                .filter(s -> !Boolean.FALSE.equals(s.get("visible")))
                .map(s -> map(
                        "id", text(s.get("id")),
                        "kind", textOr(s.get("kind"), "custom"),
                        "title", text(s.get("title")),
                        "heading", text(s.get("heading")),
                        "body", text(s.get("body")),
                        "audience", textOr(s.get("audience"), "ALL")))
                .toList();

        Map<String, Object> home = map(
                "lead", map("name", ownerName, "role", "Your deal lead", "region", "Regional team", "note", note),
                "understanding", map(
                        "summary", "This private evaluation room brings together the " + productLine + " capabilities, journeys and resources prepared for " + account + ".",
                        "priorities", List.of(
                                map("title", "Tailored capability scope", "line", "Explore platform and optional capabilities relevant to " + account + "."),
                                map("title", "Guided evaluation", "line", "Review journeys, ask questions and track agreed next steps in one place."))),
                "team", List.of(
                        map("name", ownerName, "role", "Your deal lead", "region", "Regional team")),
                "brand", map(
                        "primaryColor", textOr(r.get("primaryColor"), "#1D4A33"),
                        "accentColor", textOr(r.get("accentColor"), "#BF9659"),
                        "monogram", textOr(r.get("monogram"), String.valueOf(brand(account, textOr(r.get("websiteUrl"), "https://example.com")).get("monogram")))),
                "sections", publishedSections);

        Map<String, Object> settings = map(
                "opportunity", textOr(r.get("templateName"), productLine),
                "baseWeeks", 16,
                "technicalSections", List.of("E", "F"));

        List<Map<String, Object>> groups = List.of(
                map("id", "core", "name", "Core platform"),
                map("id", "digital", "name", "Digital & integration"));

        Map<String, Object> j1 = map(
                "id", "J1",
                "title", "Client onboarding & relationship view",
                "outcome", "Unified onboarding and client servicing tailored to your operating model.",
                "who", "Relationship manager",
                "steps", List.of("Capture client profile once", "Complete verification checks", "Activate servicing workspace"),
                "requirements", List.of());

        Map<String, Object> f1 = map(
                "id", "F-CORE",
                "name", productLine + " core platform",
                "summary", "Core capabilities configured for " + account + ".",
                "group", "core",
                "kind", "platform",
                "requires", List.of(),
                "covers", List.of(),
                "weeks", 0);

        Map<String, Object> f2 = map(
                "id", "O-API",
                "name", "Open APIs & SSO integration",
                "summary", "Connect your existing channels behind your single sign-on.",
                "group", "digital",
                "kind", "optional",
                "requires", List.of("F-CORE"),
                "covers", List.of(),
                "weeks", 2);

        roomDao.upsertPart(guestRoom.roomId(), "HOME", 0, writeJson(home), approver.login());
        roomDao.upsertPart(guestRoom.roomId(), "SETTINGS", 0, writeJson(settings), approver.login());
        roomDao.upsertPart(guestRoom.roomId(), "GROUPS", 0, writeJson(groups), approver.login());
        roomDao.upsertPart(guestRoom.roomId(), "JOURNEY", 1, writeJson(j1), approver.login());
        roomDao.upsertPart(guestRoom.roomId(), "FEATURE", 1, writeJson(f1), approver.login());
        roomDao.upsertPart(guestRoom.roomId(), "FEATURE", 2, writeJson(f2), approver.login());

        roomPublisher.publish(guestRoom, approver.login());
        return guestRoom.ref();
    }

    private String writeJson(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException("Could not serialise room composition", e);
        }
    }
}
