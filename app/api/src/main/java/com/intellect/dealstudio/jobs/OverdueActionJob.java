package com.intellect.dealstudio.jobs;

import java.net.InetAddress;
import java.time.Clock;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.common.BusinessDate;
import com.intellect.dealstudio.meeting.MeetingDao;
import com.intellect.dealstudio.meeting.MeetingDao.OverdueRow;

/**
 * Raises action.overdue (EV-MTG-06) once per action. A scan is a job on DS_JOB_QUEUE: the schedule queues one
 * (unless one is already waiting), then a worker claims it and runs it. Each overdue action is marked in its own
 * transaction with its event and audit entry; the mark is guarded, so two workers never raise the same action twice.
 * Moving an action's due date clears the mark, so the new date is chased once too. "Past its due date" is judged
 * against the business date, the same day the actions screens use.
 */
@Component
public class OverdueActionJob {

    public static final String JOB_TYPE = "ACTION_OVERDUE_SCAN";
    static final String ACTOR = "system:overdue-job";
    private static final Logger LOG = LoggerFactory.getLogger(OverdueActionJob.class);

    private final JdbcClient jdbc;
    private final MeetingDao meetings;
    private final OutboxService outbox;
    private final AuditService audit;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final BusinessDate businessDate;
    private final String worker;

    public OverdueActionJob(JdbcClient jdbc, MeetingDao meetings, OutboxService outbox, AuditService audit,
                            TransactionTemplate tx, Clock clock, BusinessDate businessDate) {
        this.jdbc = jdbc;
        this.meetings = meetings;
        this.outbox = outbox;
        this.audit = audit;
        this.tx = tx;
        this.clock = clock;
        this.businessDate = businessDate;
        String host;
        try {
            host = InetAddress.getLocalHost().getHostName();
        } catch (Exception e) {
            host = "worker";
        }
        this.worker = (host + ":" + ProcessHandle.current().pid());
    }

    /** A scan still RUNNING after this long has lost its worker (a restart or a crash): it is made ready again. */
    static final java.time.Duration STALE_AFTER = java.time.Duration.ofMinutes(30);
    static final int MAX_ATTEMPTS = 3;

    /** Queues a scan unless one is already waiting or running. A scan whose worker died is reclaimed first. */
    public void enqueue() {
        tx.executeWithoutResult(s -> {
            java.sql.Timestamp cutoff = java.sql.Timestamp.from(clock.instant().minus(STALE_AFTER));
            jdbc.sql("""
                    UPDATE DS_JOB_QUEUE SET STATUS = CASE WHEN ATTEMPTS >= :max THEN 'FAILED' ELSE 'READY' END,
                           LOCKED_BY = NULL, LAST_ERROR = 'Worker stopped before the scan finished'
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

    /** Claims and runs every ready scan. Returns the number of overdue events raised. */
    public int runReady() {
        int raised = 0;
        for (Optional<Long> job = claim(); job.isPresent(); job = claim()) {
            long id = job.get();
            try {
                raised += scan();
                jdbc.sql("UPDATE DS_JOB_QUEUE SET STATUS = 'DONE', LOCKED_BY = NULL WHERE JOB_ID = :id").param("id", id).update();
            } catch (RuntimeException e) {
                LOG.error("Overdue scan {} failed", id, e);
                String msg = String.valueOf(e.getMessage());
                jdbc.sql("UPDATE DS_JOB_QUEUE SET STATUS = 'FAILED', LAST_ERROR = :e WHERE JOB_ID = :id")
                        .param("e", msg.length() > 1000 ? msg.substring(0, 1000) : msg).param("id", id).update();
            }
        }
        return raised;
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

    /** One pass: every open action past its due date that has not been raised yet. */
    int scan() {
        LocalDate today = businessDate.today();
        int raised = 0;
        for (OverdueRow r : meetings.overdueUnraised(today)) {
            Boolean done = tx.execute(s -> {
                if (meetings.markOverdue(r.actionId()) != 1) {
                    return false;
                }
                Map<String, Object> p = new LinkedHashMap<>();
                p.put("action", r.actionId());
                p.put("meeting", r.meetingId());
                p.put("bid", r.bidRef());
                p.put("owner", r.ownerId());
                p.put("meetingOwner", r.recordedBy());
                p.put("dueDate", r.dueDate().toString());
                outbox.publish("action.overdue", "ACTION", String.valueOf(r.actionId()), p);
                audit.record(new AuditService.Entry(ACTOR, "action.overdue", "ACTION", String.valueOf(r.actionId()),
                        r.buCode(), "PRODUCT_LINE", r.productLine(), p));
                return true;
            });
            if (Boolean.TRUE.equals(done)) {
                raised++;
            }
        }
        return raised;
    }

    /** The schedule: queue a scan, then run what is ready. Off when dealstudio.jobs.enabled is false. */
    @Component
    @ConditionalOnProperty(name = "dealstudio.jobs.enabled", havingValue = "true", matchIfMissing = true)
    static class Schedule {

        private final OverdueActionJob job;

        Schedule(OverdueActionJob job) {
            this.job = job;
        }

        @Scheduled(initialDelayString = "${dealstudio.jobs.overdue-first-run-ms:120000}",
                fixedDelayString = "${dealstudio.jobs.overdue-scan-ms:900000}")
        void tick() {
            job.enqueue();
            int n = job.runReady();
            if (n > 0) {
                LOG.info("Raised {} overdue actions", n);
            }
        }
    }
}
