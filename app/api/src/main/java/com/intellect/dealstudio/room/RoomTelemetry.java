package com.intellect.dealstudio.room;

import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.Objects;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.intellect.dealstudio.pursuit.PursuitDao;
import com.intellect.dealstudio.workflow.WorkflowStore;

/**
 * What a guest does in the room (a page opened, a choice made, a document downloaded), kept per pursuit room so the
 * studio's engagement view and buying committee show live activity.
 *
 * <p>Merged 9-Dec-2026 from the Replit build, where this lived inside the room service as {@code recordTelemetry}.
 * Moved here so both room services (the relational pages and the workflow-document pages) record visits the same way.
 *
 * <p>Two rules: it never breaks a page (any failure is logged and dropped), and it runs in a read-write transaction
 * (starting a new one when called from a read-only page, or joining an active read-write transaction so it never
 * deadlocks on row locks held by the caller). A database room (ROOM-1001) is filed under the pursuit room it belongs
 * to (RM-AH-2027), using the mapping in the room fixture; any other id is used as it is.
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
    private final RoomDao roomDao;
    private final Clock clock;
    private final TransactionTemplate requiredTx;
    private final TransactionTemplate requiresNewTx;

    @Autowired
    public RoomTelemetry(WorkflowStore store, PursuitDao pursuit, RoomDao roomDao, Clock clock,
                         PlatformTransactionManager txManager) {
        this.store = store;
        this.pursuit = pursuit;
        this.roomDao = roomDao;
        this.clock = clock;
        if (txManager != null) {
            this.requiredTx = new TransactionTemplate(txManager);
            this.requiredTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRED);
            this.requiresNewTx = new TransactionTemplate(txManager);
            this.requiresNewTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        } else {
            this.requiredTx = null;
            this.requiresNewTx = null;
        }
    }

    public RoomTelemetry(WorkflowStore store, PursuitDao pursuit, RoomDao roomDao, Clock clock) {
        this(store, pursuit, roomDao, clock, null);
    }

    public RoomTelemetry(WorkflowStore store, PursuitDao pursuit, Clock clock) {
        this(store, pursuit, null, clock, null);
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

    public void record(String roomId, String guestName, String guestEmail, String kind, String label) {
        try {
            Runnable write = () -> writeRecord(roomId, guestName, guestEmail, kind, label);
            TransactionTemplate tx = selectTransaction();
            if (tx != null) {
                tx.executeWithoutResult(status -> write.run());
            } else {
                write.run();
            }
        } catch (RuntimeException e) {
            LOG.warn("Room activity not recorded for {}: {}", roomId, e.getMessage());
        }
    }

    private TransactionTemplate selectTransaction() {
        if (requiredTx == null) {
            return null;
        }
        boolean inReadOnlyTx = TransactionSynchronizationManager.isActualTransactionActive()
                && TransactionSynchronizationManager.isCurrentTransactionReadOnly();
        return inReadOnlyTx ? requiresNewTx : requiredTx;
    }

    private void writeRecord(String roomId, String guestName, String guestEmail, String kind, String label) {
        String pursuitRoomId = pursuitRoomFor(roomId);
        if (pursuitRoomId.isBlank()) {
            return;
        }
        Instant at = clock.instant();
        pursuit.recordEvent(pursuitRoomId, kind, label, text(guestName), at, clock.millis());
        if (guestEmail != null && !guestEmail.isBlank()) {
            // The studio's buying committee shows when each guest last visited; guests are matched on email.
            pursuit.touchGuest(pursuitRoomId, guestEmail, at);
            if (roomDao != null) {
                roomDao.touchSeat(databaseRoomFor(roomId), guestEmail, at);
            }
        }
    }

    private static String text(Object value) {
        return value == null ? "" : Objects.toString(value);
    }
}
