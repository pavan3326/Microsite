package com.intellect.dealstudio.room;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

/**
 * Publishing: the one place a bid and the seller's composition become what a buying team reads.
 *
 * <p>A version is built whole from the room's parts and the bid's signed-off lines, stored as one frozen JSON document,
 * and only then made live by moving the room's LIVE_VERSION pointer, in the same transaction. A guest therefore reads
 * either the old version or the new one, never a mix. A published version is never changed again, so it is cached.
 *
 * <p>The requirement rules are those of the stand-in's {@code room.publish.ts}, kept in one place here:
 * <ul>
 *   <li>only lines whose answer was signed off: APPROVED, or LOCKED once submitted, with a fit and a signed text;</li>
 *   <li>the text shown is the signed text ({@code APPROVED_TEXT}); a line without one is not shared;</li>
 *   <li>a line that still names another client (NAME_FOUND, or an open NAME flag) is held back;</li>
 *   <li>the bank's code, label and score come from our fit through the bid's scale; a fit with no code is held back;</li>
 *   <li>a dated answer carries the month it is planned for, never the release code;</li>
 *   <li>our fit, cost, days, owners, sources, flags and review state never leave this class.</li>
 * </ul>
 */
@Service
public class RoomPublisher {

    private static final Logger LOG = LoggerFactory.getLogger(RoomPublisher.class);
    private static final Set<String> SHAREABLE = Set.of("APPROVED", "LOCKED");

    private final RoomDao dao;
    private final ObjectMapper json;
    private final RoomClock clock;
    private final TransactionTemplate tx;
    private final Map<String, JsonNode> cache = new ConcurrentHashMap<>();

    public RoomPublisher(RoomDao dao, ObjectMapper json, RoomClock clock, TransactionTemplate tx) {
        this.dao = dao;
        this.json = json;
        this.clock = clock;
        this.tx = tx;
    }

    /** A published version, as {version, publishedAt, content}. */
    public record Published(long version, Instant publishedAt, JsonNode content) {
        public Map<String, Object> ref() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("version", version);
            m.put("publishedAt", publishedAt.toString());
            return m;
        }
    }

    /** The room's live version, or null when it has never been published. */
    public Published live(RoomDao.RoomRow room) {
        if (room.liveVersion() == null) {
            return null;
        }
        return dao.snapshot(room.roomId(), room.liveVersion())
                .map(s -> new Published(s.version(), s.publishedAt(),
                        cache.computeIfAbsent(room.roomId() + ":" + s.version(), k -> read(s.json()))))
                .orElse(null);
    }

    /** Publishes a new version now. Call inside the request's transaction. */
    public Published publish(RoomDao.RoomRow room, String by) {
        dao.lock(room.roomId());
        long version = dao.nextVersion(room.roomId());
        Instant at = clock.now();
        ObjectNode content = build(room);
        dao.insertPublished(room.roomId(), version, by, at, content.get("requirements").size(), write(content));
        dao.goLive(room.roomId(), version, by, at);
        return new Published(version, at, content);
    }

    /** Builds every version that was asked for and not built yet (the demo seed queues one), each in its own transaction. */
    @EventListener(ApplicationReadyEvent.class)
    public void buildQueued() {
        for (RoomDao.Snapshot q : dao.queued()) {
            tx.executeWithoutResult(s -> {
                RoomDao.RoomRow room = dao.room(q.roomId()).orElseThrow();
                ObjectNode content = build(room);
                if (dao.markBuilt(q.roomId(), q.version(), clock.realNow(), content.get("requirements").size(), write(content)) == 1) {
                    Instant at = q.publishedAt() != null ? q.publishedAt() : clock.now();
                    dao.goLive(q.roomId(), q.version(), q.requestedBy(), at);
                    LOG.info("Room {} version {} built and live ({} requirements shared)", room.ref(), q.version(),
                            content.get("requirements").size());
                }
            });
        }
    }

    // ------------------------------------------------------------------ building

    ObjectNode build(RoomDao.RoomRow room) {
        ObjectNode home = json.createObjectNode();
        ObjectNode settings = json.createObjectNode();
        ArrayNode groups = json.createArrayNode();
        List<JsonNode> journeys = new ArrayList<>();
        List<JsonNode> features = new ArrayList<>();
        for (RoomDao.Part p : dao.parts(room.roomId())) {
            JsonNode n = read(p.json());
            switch (p.kind()) {
                case "HOME" -> home = (ObjectNode) n;
                case "SETTINGS" -> settings = (ObjectNode) n;
                case "GROUPS" -> groups = (ArrayNode) n;
                case "JOURNEY" -> journeys.add(n);
                case "FEATURE" -> features.add(n);
                default -> { }
            }
        }
        Set<String> technical = new HashSet<>();
        settings.path("technicalSections").forEach(s -> technical.add(s.asText()));

        ArrayNode scale = json.createArrayNode();
        ArrayNode requirements = json.createArrayNode();
        Set<String> shared = new HashSet<>();
        if (room.bidId() != null) {
            Map<String, RoomDao.ScaleCode> codes = new LinkedHashMap<>();
            for (RoomDao.ScaleCode c : dao.scaleCodes(room.bidId())) {
                codes.put(c.code(), c);
                ObjectNode o = scale.addObject();
                o.put("code", c.code());
                o.put("label", c.label());
                putScore(o, c.score());
            }
            Map<String, String> fits = dao.scaleFits(room.bidId());
            Map<String, String> months = dao.releaseMonths();

            for (RoomDao.BidLine l : dao.bidLines(room.bidId())) {
                String text = l.approvedText(); // the signed text only: a line without one is not shared
                boolean shareable = SHAREABLE.contains(l.status()) && l.fit() != null && text != null && !text.isEmpty()
                        && (l.nameFound() == null || l.nameFound().isEmpty()) && !l.nameFlag();
                if (!shareable) {
                    continue;
                }
                RoomDao.ScaleCode code = codes.get(fits.getOrDefault(l.fit(), ""));
                if (code == null) {
                    continue;
                }
                ObjectNode r = requirements.addObject();
                r.put("ref", l.ref());
                ObjectNode section = r.putObject("section");
                section.put("code", l.sectionCode());
                section.put("name", l.sectionName());
                r.put("area", technical.contains(l.sectionCode()) ? "technical" : "business");
                if (l.priority() != null && !l.priority().isEmpty()) {
                    r.put("priority", l.priority());
                }
                r.put("requirement", l.requirement());
                r.put("answer", text);
                r.put("code", code.code());
                r.put("label", code.label());
                putScore(r, code.score());
                String month = l.promiseRelease() != null ? months.get(l.promiseRelease()) : null;
                if ("DATED".equals(code.moneyRule()) && month != null) {
                    r.putObject("planned").put("month", month);
                }
                shared.add(l.ref());
            }
        }

        ObjectNode out = json.createObjectNode();
        out.set("home", home);
        out.put("opportunity", settings.path("opportunity").asText(""));
        out.put("baseWeeks", settings.path("baseWeeks").asInt(0));
        out.set("scale", scale);
        out.set("requirements", requirements);
        ArrayNode js = out.putArray("journeys");
        for (JsonNode j : journeys) {
            ObjectNode copy = ((ObjectNode) j).deepCopy();
            if (copy.has("requirements")) {
                copy.set("requirements", onlyShared(copy.get("requirements"), shared));
            }
            js.add(copy);
        }
        out.set("groups", groups);
        ArrayNode fs = out.putArray("features");
        for (JsonNode f : features) {
            ObjectNode copy = ((ObjectNode) f).deepCopy();
            copy.set("covers", onlyShared(copy.path("covers"), shared));
            fs.add(copy);
        }
        return out;
    }

    private ArrayNode onlyShared(JsonNode refs, Set<String> shared) {
        ArrayNode a = json.createArrayNode();
        refs.forEach(r -> {
            if (shared.contains(r.asText())) {
                a.add(r.asText());
            }
        });
        return a;
    }

    /** A score as a plain number: 5 rather than 5.00. */
    static void putScore(ObjectNode o, BigDecimal score) {
        BigDecimal s = score.stripTrailingZeros();
        if (s.scale() <= 0) {
            o.put("score", s.longValueExact());
        } else {
            o.put("score", s.doubleValue());
        }
    }

    private JsonNode read(String s) {
        try {
            return json.readTree(s);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("A room document is not valid JSON", e);
        }
    }

    private String write(JsonNode n) {
        try {
            return json.writeValueAsString(n);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
