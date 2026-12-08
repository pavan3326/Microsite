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

/** live: the process answers. ready: the database answers and the schema is at the version this build expects. */
@RestController
@RequestMapping("/health")
public class HealthController {

    private static final Logger LOG = LoggerFactory.getLogger(HealthController.class);

    private final JdbcClient jdbc;
    private final Flyway flyway;
    private final AuthProvider auth;

    public HealthController(JdbcClient jdbc, Flyway flyway, AuthProvider auth) {
        this.jdbc = jdbc;
        this.flyway = flyway;
        this.auth = auth;
    }

    @GetMapping("/live")
    public Map<String, String> live() {
        return Map.of("status", "UP");
    }

    @GetMapping("/ready")
    public ResponseEntity<Map<String, Object>> ready() {
        Map<String, Object> out = new LinkedHashMap<>();
        try {
            jdbc.sql("SELECT 1 FROM DUAL").query(Integer.class).single();
            MigrationInfo current = flyway.info().current();
            int pending = flyway.info().pending().length;
            out.put("status", pending == 0 ? "UP" : "DOWN");
            out.put("database", "UP");
            out.put("schemaVersion", current == null ? null : current.getVersion().getVersion());
            out.put("pendingMigrations", pending);
            out.put("signIn", auth.mode());
            return ResponseEntity.status(pending == 0 ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE).body(out);
        } catch (RuntimeException e) {
            LOG.warn("Readiness check failed: {}", e.getMessage());
            out.put("status", "DOWN");
            out.put("database", "DOWN");
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(out);
        }
    }
}
