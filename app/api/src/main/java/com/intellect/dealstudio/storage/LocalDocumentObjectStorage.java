package com.intellect.dealstudio.storage;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Optional;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;

/**
 * Filesystem-backed {@link DocumentObjectStorage}. Streams uploads in 64 KB chunks to a sibling temporary file,
 * enforces the configured byte ceiling while streaming, computes SHA-256 on the fly, and atomically moves the file
 * into place.
 */
@Component
public class LocalDocumentObjectStorage implements DocumentObjectStorage {

    private static final Logger LOG = LoggerFactory.getLogger(LocalDocumentObjectStorage.class);
    private static final int BUFFER_SIZE = 64 * 1024;
    private static final Pattern SAFE_KEY = Pattern.compile("^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$");

    private final Path rootDir;

    public LocalDocumentObjectStorage(
            @Value("${dealstudio.storage.local-dir:${java.io.tmpdir}/dealstudio-objects}") String localDir) {
        this.rootDir = Path.of(localDir).toAbsolutePath().normalize();
    }

    @Override
    public StoredObject put(String key, InputStream content, long maxBytes) {
        Path target = resolveKey(key);
        Path temp = null;
        try {
            Path parent = target.getParent();
            if (parent != null) {
                Files.createDirectories(parent);
            }
            temp = Files.createTempFile(parent != null ? parent : rootDir, ".upload-", ".tmp");
            MessageDigest sha256 = MessageDigest.getInstance("SHA-256");
            long total = 0;
            byte[] buffer = new byte[BUFFER_SIZE];
            try (DigestInputStream digestIn = new DigestInputStream(content, sha256);
                 OutputStream out = Files.newOutputStream(temp)) {
                int read;
                while ((read = digestIn.read(buffer)) != -1) {
                    total += read;
                    if (total > maxBytes) {
                        long maxMb = Math.max(1, Math.round(maxBytes / (1024.0 * 1024.0)));
                        throw new ApiException(ErrorCode.VAL_RANGE,
                                "Keep uploaded documents under " + maxMb + " MB.", "file");
                    }
                    out.write(buffer, 0, read);
                }
            }
            try {
                Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (IOException atomicUnsupported) {
                Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING);
            }
            temp = null;
            String digestHex = HexFormat.of().formatHex(sha256.digest());
            return new StoredObject(key, total, digestHex);
        } catch (ApiException e) {
            throw e;
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        } catch (IOException e) {
            LOG.error("Failed to store object {}", key, e);
            throw new ApiException(ErrorCode.UNEXPECTED, "The uploaded document could not be stored. Try again.");
        } finally {
            if (temp != null) {
                try {
                    Files.deleteIfExists(temp);
                } catch (IOException ignored) {
                    // Best-effort temp cleanup.
                }
            }
        }
    }

    @Override
    public Optional<StoredStream> open(String key) {
        Path target = resolveKey(key);
        if (!Files.isRegularFile(target)) {
            return Optional.empty();
        }
        try {
            long size = Files.size(target);
            InputStream in = Files.newInputStream(target);
            return Optional.of(new StoredStream(in, size));
        } catch (IOException e) {
            LOG.error("Failed to open stored object {}", key, e);
            throw new ApiException(ErrorCode.UNEXPECTED, "The stored document could not be read. Try again.");
        }
    }

    @Override
    public void delete(String key) {
        if (key == null || key.isBlank()) return;
        try {
            Path target = resolveKey(key);
            Files.deleteIfExists(target);
        } catch (Exception e) {
            LOG.warn("Could not delete stored object {}: {}", key, e.getMessage());
        }
    }

    private Path resolveKey(String key) {
        if (key == null || key.isBlank() || key.contains("..") || !SAFE_KEY.matcher(key).matches()) {
            throw new ApiException(ErrorCode.VAL_FMT, "Invalid document storage key.", "storageKey");
        }
        Path resolved = rootDir.resolve(key).normalize();
        if (!resolved.startsWith(rootDir)) {
            throw new ApiException(ErrorCode.VAL_FMT, "Invalid document storage key.", "storageKey");
        }
        return resolved;
    }
}
