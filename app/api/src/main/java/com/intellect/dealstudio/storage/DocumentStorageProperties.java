package com.intellect.dealstudio.storage;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuration properties for {@link DocumentObjectStorage} backends under {@code dealstudio.storage.*}.
 */
@ConfigurationProperties(prefix = "dealstudio.storage")
public class DocumentStorageProperties {

    /** Backend selector: {@code local} (default) or {@code s3} / {@code oci} (S3-compatible / OCI Object Storage). */
    private String mode = "local";

    /** Filesystem root when {@code mode=local}. */
    private String localDir = System.getProperty("java.io.tmpdir") + "/dealstudio-objects";

    /** Maximum permitted document upload size in bytes (default 25 MiB). */
    private long maxDocumentBytes = 26_214_400L;

    /** Grace window before an unreferenced stored object is eligible for orphan cleanup (default 60 minutes). */
    private long orphanGraceMinutes = 60L;

    /** Settings for {@code mode=s3} or {@code mode=oci}. */
    private S3 s3 = new S3();

    public String getMode() {
        return mode;
    }

    public void setMode(String mode) {
        this.mode = mode;
    }

    public String getLocalDir() {
        return localDir;
    }

    public void setLocalDir(String localDir) {
        this.localDir = localDir;
    }

    public long getMaxDocumentBytes() {
        return maxDocumentBytes;
    }

    public void setMaxDocumentBytes(long maxDocumentBytes) {
        this.maxDocumentBytes = maxDocumentBytes;
    }

    public long getOrphanGraceMinutes() {
        return orphanGraceMinutes;
    }

    public void setOrphanGraceMinutes(long orphanGraceMinutes) {
        this.orphanGraceMinutes = orphanGraceMinutes;
    }

    public S3 getS3() {
        return s3;
    }

    public void setS3(S3 s3) {
        this.s3 = s3;
    }

    public static class S3 {
        /**
         * S3-compatible endpoint URL, e.g.
         * {@code https://<namespace>.compat.objectstorage.<region>.oraclecloud.com} for OCI Object Storage.
         */
        private String endpoint = "";
        private String region = "us-east-1";
        private String bucket = "";
        /** Optional key prefix (e.g. {@code dealstudio/prod}) prepended to remote object keys. */
        private String keyPrefix = "";
        /** Path-style URLs ({@code /{bucket}/{key}}), required by OCI Object Storage S3-compat and MinIO. */
        private boolean pathStyleAccess = true;
        private String accessKey = "";
        private String secretKey = "";
        /** Optional temporary STS session token. */
        private String sessionToken = "";
        /** Multipart upload part size in bytes (S3/OCI minimum is 5 MiB = 5,242,880). */
        private int partSizeBytes = 5 * 1024 * 1024;
        private int connectTimeoutSeconds = 15;
        private int requestTimeoutSeconds = 120;
        /** Timeout in seconds for lightweight HEAD bucket readiness checks. */
        private int readinessTimeoutSeconds = 5;
        /** When true, verify bucket connectivity with a signed HEAD bucket request during application startup. */
        private boolean verifyOnStartup = false;
        /** Maximum retry attempts after an initial transient failure on idempotent requests (0 disables retries). */
        private int maxRetryAttempts = 3;
        /** Initial exponential backoff delay in milliseconds before the first retry. */
        private long retryBaseDelayMs = 200L;
        /** Upper bound in milliseconds for exponential backoff and Retry-After delays. */
        private long retryMaxDelayMs = 5_000L;

        public String getEndpoint() {
            return endpoint;
        }

        public void setEndpoint(String endpoint) {
            this.endpoint = endpoint;
        }

        public String getRegion() {
            return region;
        }

        public void setRegion(String region) {
            this.region = region;
        }

        public String getBucket() {
            return bucket;
        }

        public void setBucket(String bucket) {
            this.bucket = bucket;
        }

        public String getKeyPrefix() {
            return keyPrefix;
        }

        public void setKeyPrefix(String keyPrefix) {
            this.keyPrefix = keyPrefix;
        }

        public boolean isPathStyleAccess() {
            return pathStyleAccess;
        }

        public void setPathStyleAccess(boolean pathStyleAccess) {
            this.pathStyleAccess = pathStyleAccess;
        }

        public String getAccessKey() {
            return accessKey;
        }

        public void setAccessKey(String accessKey) {
            this.accessKey = accessKey;
        }

        public String getSecretKey() {
            return secretKey;
        }

        public void setSecretKey(String secretKey) {
            this.secretKey = secretKey;
        }

        public String getSessionToken() {
            return sessionToken;
        }

        public void setSessionToken(String sessionToken) {
            this.sessionToken = sessionToken;
        }

        public int getPartSizeBytes() {
            return partSizeBytes;
        }

        public void setPartSizeBytes(int partSizeBytes) {
            this.partSizeBytes = partSizeBytes;
        }

        public int getConnectTimeoutSeconds() {
            return connectTimeoutSeconds;
        }

        public void setConnectTimeoutSeconds(int connectTimeoutSeconds) {
            this.connectTimeoutSeconds = connectTimeoutSeconds;
        }

        public int getRequestTimeoutSeconds() {
            return requestTimeoutSeconds;
        }

        public void setRequestTimeoutSeconds(int requestTimeoutSeconds) {
            this.requestTimeoutSeconds = requestTimeoutSeconds;
        }

        public int getReadinessTimeoutSeconds() {
            return readinessTimeoutSeconds;
        }

        public void setReadinessTimeoutSeconds(int readinessTimeoutSeconds) {
            this.readinessTimeoutSeconds = readinessTimeoutSeconds;
        }

        public boolean isVerifyOnStartup() {
            return verifyOnStartup;
        }

        public void setVerifyOnStartup(boolean verifyOnStartup) {
            this.verifyOnStartup = verifyOnStartup;
        }

        public int getMaxRetryAttempts() {
            return maxRetryAttempts;
        }

        public void setMaxRetryAttempts(int maxRetryAttempts) {
            this.maxRetryAttempts = maxRetryAttempts;
        }

        public long getRetryBaseDelayMs() {
            return retryBaseDelayMs;
        }

        public void setRetryBaseDelayMs(long retryBaseDelayMs) {
            this.retryBaseDelayMs = retryBaseDelayMs;
        }

        public long getRetryMaxDelayMs() {
            return retryMaxDelayMs;
        }

        public void setRetryMaxDelayMs(long retryMaxDelayMs) {
            this.retryMaxDelayMs = retryMaxDelayMs;
        }
    }
}
