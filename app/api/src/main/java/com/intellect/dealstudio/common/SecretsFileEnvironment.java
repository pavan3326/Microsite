package com.intellect.dealstudio.common;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

/**
 * Reads the Oracle connection at start-up, on the oracle profile only.
 *
 * Order: environment variables DEALSTUDIO_DB_URL, DEALSTUDIO_DB_USER, DEALSTUDIO_DB_PASSWORD win. Any that are missing
 * are read from the secrets file named by dealstudio.secrets-file (or DEALSTUDIO_SECRETS_FILE). The file holds
 * KEY=VALUE lines; only the three keys above are taken from it, nothing else.
 *
 * Values are never logged, printed or written anywhere. A missing key fails start-up with the key's name only.
 */
public class SecretsFileEnvironment implements EnvironmentPostProcessor {

    static final List<String> KEYS = List.of("DEALSTUDIO_DB_URL", "DEALSTUDIO_DB_USER", "DEALSTUDIO_DB_PASSWORD");
    static final String DEFAULT_FILE = "D:/WealthForce-Local/runtime/secrets/local.env";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment env, SpringApplication app) {
        if (!env.matchesProfiles("oracle")) {
            return;
        }
        Map<String, String> found = new HashMap<>();
        for (String k : KEYS) {
            String v = env.getProperty(k);
            if (v != null && !v.isBlank()) {
                found.put(k, v);
            }
        }
        if (found.size() < KEYS.size()) {
            String file = env.getProperty("dealstudio.secrets-file", env.getProperty("DEALSTUDIO_SECRETS_FILE", DEFAULT_FILE));
            Map<String, String> fromFile = read(Path.of(file));
            for (String k : KEYS) {
                found.putIfAbsent(k, fromFile.get(k));
            }
        }
        for (String k : KEYS) {
            if (found.get(k) == null || found.get(k).isBlank()) {
                throw new IllegalStateException("The oracle profile needs " + k
                        + " as an environment variable or in the secrets file. It was not found.");
            }
        }
        Map<String, Object> props = new HashMap<>();
        props.put("spring.datasource.url", found.get("DEALSTUDIO_DB_URL"));
        props.put("spring.datasource.username", found.get("DEALSTUDIO_DB_USER"));
        props.put("spring.datasource.password", found.get("DEALSTUDIO_DB_PASSWORD"));
        env.getPropertySources().addFirst(new MapPropertySource("dealstudioSecrets", props));
    }

    /** Parses KEY=VALUE lines, keeping only the keys this service needs. Quotes around a value are removed. */
    static Map<String, String> read(Path path) {
        Map<String, String> out = new HashMap<>();
        if (!Files.isRegularFile(path)) {
            return out;
        }
        try {
            for (String raw : Files.readAllLines(path, StandardCharsets.UTF_8)) {
                String line = raw.strip();
                if (line.startsWith("export ")) {
                    line = line.substring(7).strip();
                }
                int eq = line.indexOf('=');
                if (line.startsWith("#") || eq < 1) {
                    continue;
                }
                String key = line.substring(0, eq).strip();
                if (!KEYS.contains(key)) {
                    continue;
                }
                String value = line.substring(eq + 1).strip();
                if (value.length() >= 2 && (value.startsWith("\"") && value.endsWith("\"")
                        || value.startsWith("'") && value.endsWith("'"))) {
                    value = value.substring(1, value.length() - 1);
                }
                out.put(key, value);
            }
        } catch (IOException e) {
            throw new IllegalStateException("The secrets file could not be read: " + path, e);
        }
        return out;
    }
}
