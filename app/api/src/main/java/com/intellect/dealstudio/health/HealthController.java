package com.intellect.dealstudio.health;

import java.util.LinkedHashMap;
import java.util.Map;

import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.iam.AuthProvider;
import com.intellect.dealstudio.storage.DocumentObjectStorage;

/**
 * live: the process answers.
 * ready: the database answers, the schema is at the version this build expects, and document storage is reachable.
 */
@RestController
@RequestMapping("/health")
public class HealthController {

    private static final Logger LOG = LoggerFactory.getLogger(HealthController.class);

    private final JdbcClient jdbc;
    private final Flyway flyway;
    private final AuthProvider auth;
    private final DocumentObjectStorage storage;

    public HealthController(JdbcClient jdbc, Flyway flyway, AuthProvider auth, DocumentObjectStorage storage) {
        this.jdbc = jdbc;
        this.flyway = flyway;
        this.auth = auth;
        this.storage = storage;
    }

    @GetMapping("/live")
    public Map<String, String> live() {
        return Map.of("status", "UP");
    }

    @GetMapping("/ready")
    public ResponseEntity<Map<String, Object>> ready() {
        Map<String, Object> out = new LinkedHashMap<>();
        boolean dbReady = false;
        String schemaVersion = null;
        Integer pendingMigrations = null;
        try {
            jdbc.sql("SELECT 1 FROM DUAL").query(Integer.class).single();
            MigrationInfo current = flyway.info().current();
            int pending = flyway.info().pending().length;
            schemaVersion = current == null ? null : current.getVersion().getVersion();
            pendingMigrations = pending;
            dbReady = pending == 0;
        } catch (RuntimeException e) {
            LOG.warn("Database readiness check failed: {}", e.getMessage());
        }

        DocumentObjectStorage.StorageHealth storageHealth = checkStorageHealth();
        boolean ready = dbReady && storageHealth.healthy();

        out.put("status", ready ? "UP" : "DOWN");
        out.put("database", pendingMigrations != null ? "UP" : "DOWN");
        out.put("storage", storageHealth.healthy() ? "UP" : "DOWN");
        out.put("storageMode", storageHealth.mode());
        if (!storageHealth.healthy() && storageHealth.detail() != null && !storageHealth.detail().isBlank()) {
            out.put("storageError", storageHealth.detail());
        }
        if (pendingMigrations != null) {
            out.put("schemaVersion", schemaVersion);
            out.put("pendingMigrations", pendingMigrations);
            out.put("signIn", auth.mode());
        }
        return ResponseEntity.status(ready ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE).body(out);
    }

    private DocumentObjectStorage.StorageHealth checkStorageHealth() {
        try {
            DocumentObjectStorage.StorageHealth health = storage.checkHealth();
            return health == null
                    ? DocumentObjectStorage.StorageHealth.down("unknown", "Storage health check returned no result")
                    : health;
        } catch (RuntimeException e) {
            LOG.warn("Storage readiness check failed: {}", e.getMessage());
            return DocumentObjectStorage.StorageHealth.down("unknown", "Storage readiness check failed");
        }
    }
}
