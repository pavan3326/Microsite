package com.intellect.dealstudio.storage;

import java.time.Clock;
import java.util.Locale;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Selects the active {@link DocumentObjectStorage} implementation based on {@code dealstudio.storage.mode}.
 */
@Configuration
@EnableConfigurationProperties(DocumentStorageProperties.class)
public class StorageConfig {

    private static final Logger LOG = LoggerFactory.getLogger(StorageConfig.class);

    @Bean
    public DocumentObjectStorage documentObjectStorage(DocumentStorageProperties properties, Clock clock) {
        String mode = properties.getMode() == null ? "local" : properties.getMode().trim().toLowerCase(Locale.ROOT);
        return switch (mode) {
            case "local" -> {
                LOG.info("Using local filesystem DocumentObjectStorage at {}", properties.getLocalDir());
                yield new LocalDocumentObjectStorage(properties.getLocalDir());
            }
            case "s3", "oci" -> {
                DocumentStorageProperties.S3 s3 = properties.getS3();
                LOG.info("Using S3/OCI DocumentObjectStorage (endpoint={}, bucket={}, region={}, pathStyle={}, verifyOnStartup={})",
                        s3.getEndpoint(), s3.getBucket(), s3.getRegion(), s3.isPathStyleAccess(), s3.isVerifyOnStartup());
                S3DocumentObjectStorage storage = new S3DocumentObjectStorage(s3, clock);
                if (s3.isVerifyOnStartup()) {
                    DocumentObjectStorage.StorageHealth health = storage.checkHealth();
                    if (!health.healthy()) {
                        throw new IllegalStateException(
                                "S3/OCI bucket startup check failed for bucket '" + s3.getBucket() + "': " + health.detail());
                    }
                    LOG.info("Verified S3/OCI bucket connectivity on startup (bucket={})", s3.getBucket());
                }
                yield storage;
            }
            default -> throw new IllegalStateException(
                    "dealstudio.storage.mode must be local, s3, or oci, not " + properties.getMode());
        };
    }
}
