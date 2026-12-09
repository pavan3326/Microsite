package com.intellect.dealstudio.room;

import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.Objects;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.pursuit.PursuitDao;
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
 *
 * <p>9 Dec 2026: the visit log moved from the "room_telemetry" JSON document to the DS_PUR_ROOM_EVENT table, and a
 * guest's last visit is now set on their DS_PUR_ROOM_GUEST row instead of inside the "pursuit" document (both through
 * {@link PursuitDao}). Same rules as before: newest first, the newest 50 kept per room, guests matched on email in any
 * case, it never breaks a page, and it runs in its own transaction.
 */
@Component
public class RoomTelemetry {
    private static final Logger LOG = LoggerFactory.getLogger(RoomTelemetry.class);
    private final WorkflowStore store;
    private final PursuitDao pursuit;
    private final Clock clock;

    public RoomTelemetry(WorkflowStore store, PursuitDao pursuit, Clock clock) {
        this.store = store;
        this.pursuit = pursuit;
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
            Instant at = clock.instant();
            pursuit.recordEvent(pursuitRoomId, kind, label, text(guestName), at, clock.millis());
            if (guestEmail != null && !guestEmail.isBlank()) {
                // The studio's buying committee shows when each guest last visited; guests are matched on email.
                pursuit.touchGuest(pursuitRoomId, guestEmail, at);
            }
        } catch (RuntimeException e) {
            LOG.warn("Room activity not recorded for {}: {}", roomId, e.getMessage());
        }
    }

    private static String text(Object value) {
        return value == null ? "" : Objects.toString(value);
    }
}
