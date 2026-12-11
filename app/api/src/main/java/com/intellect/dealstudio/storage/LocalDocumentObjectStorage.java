package com.intellect.dealstudio.storage;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;

/**
 * Filesystem-backed {@link DocumentObjectStorage}. Streams uploads in 64 KB chunks to a sibling temporary file,
 * enforces the configured byte ceiling while streaming, computes SHA-256 on the fly, and atomically moves the file
 * into place.
 */
public class LocalDocumentObjectStorage implements DocumentObjectStorage {

    private static final Logger LOG = LoggerFactory.getLogger(LocalDocumentObjectStorage.class);
    private static final int BUFFER_SIZE = 64 * 1024;
    private static final Pattern SAFE_KEY = Pattern.compile("^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$");

    private final Path rootDir;

    public LocalDocumentObjectStorage(String localDir) {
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

    @Override
    public List<ListedObject> list(String keyPrefix) {
        if (!Files.isDirectory(rootDir)) {
            return List.of();
        }
        String normalizedPrefix = normalizePrefix(keyPrefix);
        Path scanRoot = rootDir;
        if (!normalizedPrefix.isEmpty()) {
            if (normalizedPrefix.contains("..") || !SAFE_KEY.matcher(normalizedPrefix).matches()) {
                throw new ApiException(ErrorCode.VAL_FMT, "Invalid document storage key prefix.", "storageKey");
            }
            scanRoot = rootDir.resolve(normalizedPrefix).normalize();
            if (!scanRoot.startsWith(rootDir)) {
                throw new ApiException(ErrorCode.VAL_FMT, "Invalid document storage key prefix.", "storageKey");
            }
            if (!Files.exists(scanRoot)) {
                return List.of();
            }
        }
        List<ListedObject> results = new ArrayList<>();
        try (Stream<Path> walk = Files.walk(scanRoot)) {
            walk.filter(Files::isRegularFile).forEach(file -> {
                String relative = rootDir.relativize(file).toString().replace('\\', '/');
                if (!SAFE_KEY.matcher(relative).matches()) {
                    return;
                }
                if (!normalizedPrefix.isEmpty()
                        && !relative.equals(normalizedPrefix)
                        && !relative.startsWith(normalizedPrefix + "/")) {
                    return;
                }
                try {
                    long size = Files.size(file);
                    Instant modified = Files.getLastModifiedTime(file).toInstant();
                    results.add(new ListedObject(relative, size, modified));
                } catch (NoSuchFileException disappeared) {
                    // Concurrent delete during scan; ignore.
                } catch (IOException e) {
                    LOG.debug("Skipping unreadable stored object {}: {}", relative, e.getMessage());
                }
            });
        } catch (NoSuchFileException disappeared) {
            return List.of();
        } catch (IOException e) {
            LOG.error("Failed to list stored objects under {}", scanRoot, e);
            throw new ApiException(ErrorCode.UNEXPECTED, "Stored documents could not be listed. Try again.");
        }
        return results;
    }

    @Override
    public StorageHealth checkHealth() {
        if (Files.exists(rootDir)) {
            if (!Files.isDirectory(rootDir)) {
                return StorageHealth.down("local", "Local storage path is not a directory");
            }
            if (!Files.isWritable(rootDir)) {
                return StorageHealth.down("local", "Local storage directory is not writable");
            }
            return StorageHealth.up("local", "Local storage writable");
        }
        Path ancestor = rootDir.getParent();
        while (ancestor != null && !Files.exists(ancestor)) {
            ancestor = ancestor.getParent();
        }
        if (ancestor == null || !Files.isDirectory(ancestor) || !Files.isWritable(ancestor)) {
            return StorageHealth.down("local", "Local storage parent directory is not writable");
        }
        return StorageHealth.up("local", "Local storage parent writable");
    }

    private static String normalizePrefix(String prefix) {
        if (prefix == null) return "";
        String p = prefix.trim();
        while (p.startsWith("/")) p = p.substring(1);
        while (p.endsWith("/")) p = p.substring(0, p.length() - 1);
        return p;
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
