package com.intellect.dealstudio.room;

import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.workflow.WorkflowStore;

/**
 * What a guest does in the room (a page opened, a choice made, a document downloaded), kept per pursuit room so the
 * studio's engagement view and buying committee show live activity.
 *
 * <p>Merged 9-Dec-2026 from the Replit build, where this lived inside the room service as {@code recordTelemetry}.
 * Moved here so both room services (the relational pages and the workflow-document pages) record visits the same way.
 *
 * <p>Two rules: it never breaks a page (any failure is logged and dropped), and it runs in its own transaction, so a
 * read-only page can still record that it was opened. A database room (ROOM-1001) is filed under the pursuit room it
 * belongs to (RM-AH-2027), using the mapping in the room fixture; any other id is used as it is.
 */
@Component
public class RoomTelemetry {
    private static final Logger LOG = LoggerFactory.getLogger(RoomTelemetry.class);
    static final String DOC = "room_telemetry";
    private static final String PURSUIT_DOC = "pursuit";
    private static final int KEEP = 50;

    private final WorkflowStore store;
    private final Clock clock;

    public RoomTelemetry(WorkflowStore store, Clock clock) {
        this.store = store;
        this.clock = clock;
    }

    /** The demo room's two ids, {database room, pursuit room}, read once from the room fixture. */
    private volatile String[] demo;

    private String[] demo() {
        String[] d = demo;
        if (d == null) {
            Map<String, Object> fixture = store.fixture("room");
            d = new String[] {text(fixture.get("roomId")), text(fixture.get("pursuitRoomId"))};
            demo = d;
        }
        return d;
    }

    /** True for the demo room, under either of its ids. */
    public boolean isDemoRoom(String roomId) {
        String[] d = demo();
        return d[0].equals(roomId) || d[1].equals(roomId);
    }

    /** The pursuit room a room id belongs to: the fixture maps the demo database room to its pursuit room. */
    public String pursuitRoomFor(String roomId) {
        String[] d = demo();
        return d[0].equals(roomId) ? d[1] : text(roomId);
    }

    /** The database room a pursuit room id points at, the reverse of {@link #pursuitRoomFor}. */
    public String databaseRoomFor(String roomId) {
        String[] d = demo();
        return d[1].equals(roomId) ? d[0] : text(roomId);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(String roomId, String guestName, String guestEmail, String kind, String label) {
        try {
            String pursuitRoomId = pursuitRoomFor(roomId);
            if (pursuitRoomId.isBlank()) {
                return;
            }
            String at = clock.instant().toString();
            Map<String, Object> telemetry = store.read(DOC, () -> new LinkedHashMap<>(Map.of("byRoom", new LinkedHashMap<>())));
            Map<String, Object> byRoom = map(telemetry.get("byRoom"));
            List<Map<String, Object>> list = new ArrayList<>(records(byRoom.get(pursuitRoomId)));
            Map<String, Object> event = new LinkedHashMap<>();
            event.put("id", "EV-LIVE-" + (list.size() + 1) + "-" + clock.millis());
            event.put("kind", kind);
            event.put("label", label);
            event.put("occurredAt", at);
            event.put("person", text(guestName));
            list.add(0, event);
            if (list.size() > KEEP) {
                list = new ArrayList<>(list.subList(0, KEEP));
            }
            byRoom.put(pursuitRoomId, list);
            telemetry.put("byRoom", byRoom);
            store.save(DOC, telemetry);
            touchGuest(pursuitRoomId, guestEmail, at);
        } catch (RuntimeException e) {
            LOG.warn("Room activity not recorded for {}: {}", roomId, e.getMessage());
        }
    }

    /** The studio's buying committee shows when each guest last visited; guests are matched on email. */
    private void touchGuest(String pursuitRoomId, String email, String at) {
        if (email == null || email.isBlank()) {
            return;
        }
        Map<String, Object> pursuit = store.read(PURSUIT_DOC, () -> store.fixture("pursuit"));
        boolean touched = false;
        for (Map<String, Object> room : records(pursuit.get("rooms"))) {
            if (!pursuitRoomId.equals(room.get("id"))) {
                continue;
            }
            for (Map<String, Object> g : records(room.get("guests"))) {
                if (email.equalsIgnoreCase(text(g.get("email")))) {
                    g.put("lastVisitAt", at);
                    touched = true;
                }
            }
        }
        if (touched) {
            store.save(PURSUIT_DOC, pursuit);
        }
    }

    private static String text(Object value) {
        return value == null ? "" : Objects.toString(value);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object value) {
        return value instanceof Map<?, ?> m ? (Map<String, Object>) m : new LinkedHashMap<>();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> records(Object value) {
        return value instanceof List<?> list ? (List<Map<String, Object>>) list : new ArrayList<>();
    }
}
