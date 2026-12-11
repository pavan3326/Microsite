package com.intellect.dealstudio.jobs;

import java.net.InetAddress;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Supplier;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import com.intellect.dealstudio.artifacts.OfflineArtifactDao;
import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.pursuit.PursuitDao;
import com.intellect.dealstudio.storage.DocumentObjectStorage;
import com.intellect.dealstudio.storage.DocumentStorageProperties;

/**
 * Reconciles stored objects under {@code rooms/} against {@code DS_PUR_ROOM_DOC.STORAGE_KEY} and
 * under {@code offline/} against active {@code DS_OFFLINE_ARTIFACT.STORAGE_KEY} rows.
 * Objects that are not referenced by any active row and are older than the configured grace window
 * (protecting in-flight uploads whose DB transaction has not committed yet) are deleted from object storage.
 *
 * <p>Scheduled runs coordinate through {@code DS_JOB_QUEUE} so multi-instance deployments do not execute
 * overlapping reconciliation sweeps at the same time.</p>
 */
@Component
public class StorageOrphanReconciliationJob {

    public static final String JOB_TYPE = "STORAGE_ORPHAN_RECONCILE";
    public static final String ROOMS_PREFIX = "rooms";
    public static final String OFFLINE_PREFIX = "offline";
    static final String ACTOR = "system:storage-reconcile-job";
    static final Duration STALE_AFTER = Duration.ofMinutes(30);
    static final int MAX_ATTEMPTS = 3;

    private static final Logger LOG = LoggerFactory.getLogger(StorageOrphanReconciliationJob.class);

    private final JdbcClient jdbc;
    private final PursuitDao pursuitDao;
    private final OfflineArtifactDao offlineArtifactDao;
    private final DocumentObjectStorage objectStorage;
    private final DocumentStorageProperties storageProperties;
    private final AuditService audit;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final String worker;

    public StorageOrphanReconciliationJob(JdbcClient jdbc,
                                          PursuitDao pursuitDao,
                                          OfflineArtifactDao offlineArtifactDao,
                                          DocumentObjectStorage objectStorage,
                                          DocumentStorageProperties storageProperties,
                                          AuditService audit,
                                          TransactionTemplate tx,
                                          Clock clock) {
        this.jdbc = jdbc;
        this.pursuitDao = pursuitDao;
        this.offlineArtifactDao = offlineArtifactDao;
        this.objectStorage = objectStorage;
        this.storageProperties = storageProperties;
        this.audit = audit;
        this.tx = tx;
        this.clock = clock;
        String host;
        try {
            host = InetAddress.getLocalHost().getHostName();
        } catch (Exception e) {
            host = "worker";
        }
        this.worker = host + ":" + ProcessHandle.current().pid();
    }

    /** Summary of a single reconciliation sweep. */
    public record ReconciliationResult(int scannedCount,
                                       int activePreservedCount,
                                       int recentPreservedCount,
                                       int purgedCount,
                                       long reclaimedBytes,
                                       List<String> purgedKeys) {
    }

    /** Queues a reconciliation pass unless one is already waiting or running. Reclaims stale workers first. */
    public void enqueue() {
        tx.executeWithoutResult(s -> {
            java.sql.Timestamp cutoff = java.sql.Timestamp.from(clock.instant().minus(STALE_AFTER));
            jdbc.sql("""
                    UPDATE DS_JOB_QUEUE SET STATUS = CASE WHEN ATTEMPTS >= :max THEN 'FAILED' ELSE 'READY' END,
                           LOCKED_BY = NULL, LAST_ERROR = 'Worker stopped before storage reconciliation finished'
                     WHERE JOB_TYPE = :t AND STATUS = 'RUNNING' AND LOCKED_AT < :cutoff""")
                    .param("max", MAX_ATTEMPTS).param("t", JOB_TYPE).param("cutoff", cutoff).update();
            int waiting = jdbc.sql("SELECT COUNT(*) FROM DS_JOB_QUEUE WHERE JOB_TYPE = :t AND STATUS IN ('READY', 'RUNNING')")
                    .param("t", JOB_TYPE).query(Integer.class).single();
            if (waiting == 0) {
                jdbc.sql("INSERT INTO DS_JOB_QUEUE (JOB_TYPE, PAYLOAD_JSON, CREATED_BY) VALUES (:t, '{}', :by)")
                        .param("t", JOB_TYPE).param("by", ACTOR).update();
            }
        });
    }

    /** Claims and runs every ready reconciliation job. Returns the total number of orphaned objects purged. */
    public int runReady() {
        int purged = 0;
        for (Optional<Long> job = claim(); job.isPresent(); job = claim()) {
            long id = job.get();
            try {
                ReconciliationResult result = reconcile();
                purged += result.purgedCount();
                jdbc.sql("UPDATE DS_JOB_QUEUE SET STATUS = 'DONE', LOCKED_BY = NULL WHERE JOB_ID = :id")
                        .param("id", id).update();
            } catch (RuntimeException e) {
                LOG.error("Storage orphan reconciliation job {} failed", id, e);
                String msg = String.valueOf(e.getMessage());
                jdbc.sql("UPDATE DS_JOB_QUEUE SET STATUS = 'FAILED', LAST_ERROR = :e WHERE JOB_ID = :id")
                        .param("e", msg.length() > 1000 ? msg.substring(0, 1000) : msg)
                        .param("id", id).update();
            }
        }
        return purged;
    }

    /** Runs one reconciliation pass using the configured grace window. */
    public ReconciliationResult reconcile() {
        return reconcile(configuredGraceWindow(), ACTOR);
    }

    /** Runs one reconciliation pass with an explicit grace window and audit actor. */
    public ReconciliationResult reconcile(Duration graceWindow, String actorLogin) {
        Duration effectiveGrace = (graceWindow == null || graceWindow.isNegative()) ? Duration.ZERO : graceWindow;
        Instant cutoff = clock.instant().minus(effectiveGrace);

        ReconciliationResult rooms = reconcilePrefix(
                ROOMS_PREFIX, pursuitDao::allDocumentStorageKeys, cutoff, effectiveGrace, actorLogin);
        ReconciliationResult offline = reconcilePrefix(
                OFFLINE_PREFIX, offlineArtifactDao::allActiveStorageKeys, cutoff, effectiveGrace, actorLogin);

        List<String> purgedKeys = new ArrayList<>(rooms.purgedKeys().size() + offline.purgedKeys().size());
        purgedKeys.addAll(rooms.purgedKeys());
        purgedKeys.addAll(offline.purgedKeys());

        return new ReconciliationResult(
                rooms.scannedCount() + offline.scannedCount(),
                rooms.activePreservedCount() + offline.activePreservedCount(),
                rooms.recentPreservedCount() + offline.recentPreservedCount(),
                rooms.purgedCount() + offline.purgedCount(),
                rooms.reclaimedBytes() + offline.reclaimedBytes(),
                List.copyOf(purgedKeys));
    }

    private ReconciliationResult reconcilePrefix(String prefix,
                                                 Supplier<Set<String>> referencedKeysSupplier,
                                                 Instant cutoff,
                                                 Duration effectiveGrace,
                                                 String actorLogin) {
        // List storage BEFORE reading DB references so any upload that commits between the two calls is preserved.
        List<DocumentObjectStorage.ListedObject> stored = objectStorage.list(prefix);
        if (stored.isEmpty()) {
            return new ReconciliationResult(0, 0, 0, 0, 0L, List.of());
        }

        List<DocumentObjectStorage.ListedObject> staleCandidates = new ArrayList<>();
        int recentPreserved = 0;
        for (DocumentObjectStorage.ListedObject obj : stored) {
            if (obj.lastModified() == null || !obj.lastModified().isBefore(cutoff)) {
                recentPreserved++;
            } else {
                staleCandidates.add(obj);
            }
        }

        if (staleCandidates.isEmpty()) {
            return new ReconciliationResult(stored.size(), 0, recentPreserved, 0, 0L, List.of());
        }

        Set<String> referencedKeys = referencedKeysSupplier.get();
        int activePreserved = 0;
        long reclaimedBytes = 0L;
        List<String> purgedKeys = new ArrayList<>();

        for (DocumentObjectStorage.ListedObject candidate : staleCandidates) {
            if (referencedKeys.contains(candidate.key())) {
                activePreserved++;
                continue;
            }
            objectStorage.delete(candidate.key());
            purgedKeys.add(candidate.key());
            reclaimedBytes += Math.max(0L, candidate.sizeBytes());
        }

        if (!purgedKeys.isEmpty()) {
            String auditActor = (actorLogin == null || actorLogin.isBlank()) ? ACTOR : actorLogin;
            Map<String, Object> detail = new LinkedHashMap<>();
            detail.put("prefix", prefix);
            detail.put("scannedCount", stored.size());
            detail.put("activePreservedCount", activePreserved);
            detail.put("recentPreservedCount", recentPreserved);
            detail.put("purgedCount", purgedKeys.size());
            detail.put("reclaimedBytes", reclaimedBytes);
            detail.put("graceMinutes", effectiveGrace.toMinutes());
            tx.executeWithoutResult(s -> audit.record(new AuditService.Entry(
                    auditActor, "storage.orphans.purged", "STORAGE", prefix,
                    null, "SYSTEM", "OBJECT_STORAGE", detail)));
        }

        return new ReconciliationResult(
                stored.size(), activePreserved, recentPreserved,
                purgedKeys.size(), reclaimedBytes, List.copyOf(purgedKeys));
    }

    public Duration configuredGraceWindow() {
        return Duration.ofMinutes(Math.max(0L, storageProperties.getOrphanGraceMinutes()));
    }

    private Optional<Long> claim() {
        return Optional.ofNullable(tx.execute(s -> {
            for (Long id : jdbc.sql("""
                    SELECT JOB_ID FROM DS_JOB_QUEUE WHERE JOB_TYPE = :t AND STATUS = 'READY' AND RUN_AFTER <= SYSTIMESTAMP
                     ORDER BY JOB_ID""").param("t", JOB_TYPE).query(Long.class).list()) {
                int got = jdbc.sql("""
                        UPDATE DS_JOB_QUEUE SET STATUS = 'RUNNING', LOCKED_BY = :w, LOCKED_AT = SYSTIMESTAMP,
                               ATTEMPTS = ATTEMPTS + 1 WHERE JOB_ID = :id AND STATUS = 'READY'""")
                        .param("w", worker).param("id", id).update();
                if (got == 1) {
                    return id;
                }
            }
            return null;
        }));
    }

    /** Periodic schedule: queue a reconciliation sweep, then run what is ready. Off when dealstudio.jobs.enabled is false. */
    @Component
    @ConditionalOnProperty(name = "dealstudio.jobs.enabled", havingValue = "true", matchIfMissing = true)
    static class Schedule {

        private final StorageOrphanReconciliationJob job;

        Schedule(StorageOrphanReconciliationJob job) {
            this.job = job;
        }

        @Scheduled(initialDelayString = "${dealstudio.jobs.storage-reconcile-first-run-ms:300000}",
                fixedDelayString = "${dealstudio.jobs.storage-reconcile-ms:3600000}")
        void tick() {
            job.enqueue();
            int purged = job.runReady();
            if (purged > 0) {
                LOG.info("Purged {} orphaned document objects from object storage", purged);
            }
        }
    }
}
