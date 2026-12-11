package com.intellect.dealstudio.storage;

import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Streaming binary object store for large microsite documents (proposals, architecture PDFs, security audit packs).
 * Implementations stream bytes without buffering entire payloads in heap memory.
 */
public interface DocumentObjectStorage {

    /** Result of storing a binary payload. */
    record StoredObject(String key, long sizeBytes, String sha256) {
    }

    /** Metadata for an object currently stored in the backend, used by orphan reconciliation. */
    record ListedObject(String key, long sizeBytes, Instant lastModified) {
    }

    /** Stream handle for reading a stored payload back to a caller. */
    record StoredStream(InputStream content, long sizeBytes) implements Closeable {
        @Override
        public void close() throws IOException {
            content.close();
        }
    }

    /** Result of a lightweight backend connectivity and access check for readiness probes. */
    record StorageHealth(boolean healthy, String mode, String detail) {
        public static StorageHealth up(String mode) {
            return new StorageHealth(true, mode, "OK");
        }

        public static StorageHealth up(String mode, String detail) {
            return new StorageHealth(true, mode, detail);
        }

        public static StorageHealth down(String mode, String detail) {
            return new StorageHealth(false, mode, detail);
        }
    }

    /**
     * Streams {@code content} into object storage under {@code key}, enforcing {@code maxBytes} while reading.
     * Cleans up any partial upload if the limit is exceeded or an I/O error occurs.
     */
    StoredObject put(String key, InputStream content, long maxBytes);

    /** Opens a stored object for streaming download, or empty if the key does not exist. */
    Optional<StoredStream> open(String key);

    /** Deletes a stored object if present; no-op when already absent. */
    void delete(String key);

    /**
     * Lists objects currently present in storage whose logical key starts with {@code keyPrefix}
     * (or all objects when {@code keyPrefix} is null or blank).
     */
    List<ListedObject> list(String keyPrefix);

    /**
     * Lightweight, non-mutating connectivity check used by readiness probes and optional startup checks.
     */
    default StorageHealth checkHealth() {
        return StorageHealth.up("unknown");
    }
}
