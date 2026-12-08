package com.intellect.dealstudio.common;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** The secrets reader takes only the three Deal Studio keys. Uses a throwaway file with dummy values. */
class SecretsFileEnvironmentTest {

    @Test
    void readsOnlyTheThreeKeys(@TempDir Path dir) throws Exception {
        Path f = dir.resolve("local.env");
        Files.writeString(f, """
                # comment
                OTHER_SECRET=keep-out
                export DEALSTUDIO_DB_URL=jdbc:oracle:thin:@//host:1521/svc
                DEALSTUDIO_DB_USER="APP"
                DEALSTUDIO_DB_PASSWORD='dummy'
                """);
        Map<String, String> m = SecretsFileEnvironment.read(f);
        assertThat(m).containsOnlyKeys("DEALSTUDIO_DB_URL", "DEALSTUDIO_DB_USER", "DEALSTUDIO_DB_PASSWORD");
        assertThat(m.get("DEALSTUDIO_DB_USER")).isEqualTo("APP");
        assertThat(m.get("DEALSTUDIO_DB_PASSWORD")).isEqualTo("dummy");
    }

    @Test
    void missingFileGivesNothing(@TempDir Path dir) {
        assertThat(SecretsFileEnvironment.read(dir.resolve("absent.env"))).isEmpty();
    }
}
