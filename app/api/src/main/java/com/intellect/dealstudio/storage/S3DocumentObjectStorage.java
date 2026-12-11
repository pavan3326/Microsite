package com.intellect.dealstudio.storage;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.w3c.dom.Document;
import org.w3c.dom.NodeList;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;

/**
 * S3-compatible / OCI Object Storage implementation of {@link DocumentObjectStorage}.
 *
 * <p>Streams uploads in bounded parts (default 5 MiB) using the S3 Multipart Upload API so large proposals
 * and security bundles are never buffered whole in heap memory. Small payloads that fit in a single part
 * use a direct {@code PUT}. Enforces {@code maxBytes} on the fly and aborts any in-flight multipart upload
 * on limit breach or I/O error. Downloads stream directly from the HTTP response body.</p>
 */
public class S3DocumentObjectStorage implements DocumentObjectStorage {

    private static final Logger LOG = LoggerFactory.getLogger(S3DocumentObjectStorage.class);
    private static final int READ_CHUNK_SIZE = 64 * 1024;
    private static final int MAX_MULTIPART_PARTS = 10_000;
    private static final Pattern SAFE_KEY = Pattern.compile("^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$");

    private final HttpClient httpClient;
    private final AwsSigV4Signer signer;
    private final URI endpoint;
    private final String bucket;
    private final String keyPrefix;
    private final boolean pathStyleAccess;
    private final int partSizeBytes;
    private final Duration requestTimeout;

    public S3DocumentObjectStorage(DocumentStorageProperties.S3 config, Clock clock) {
        this(config, clock, HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(Math.max(1, config.getConnectTimeoutSeconds())))
                .version(HttpClient.Version.HTTP_1_1)
                .build());
    }

    S3DocumentObjectStorage(DocumentStorageProperties.S3 config, Clock clock, HttpClient httpClient) {
        if (config == null) {
            throw new IllegalStateException("dealstudio.storage.s3 configuration is required when storage mode is s3/oci");
        }
        String rawEndpoint = trim(config.getEndpoint());
        if (rawEndpoint.isEmpty()) {
            throw new IllegalStateException("dealstudio.storage.s3.endpoint is required when storage mode is s3/oci");
        }
        URI parsed = URI.create(rawEndpoint.endsWith("/") ? rawEndpoint.substring(0, rawEndpoint.length() - 1) : rawEndpoint);
        if (parsed.getScheme() == null || (!"http".equalsIgnoreCase(parsed.getScheme()) && !"https".equalsIgnoreCase(parsed.getScheme()))
                || parsed.getHost() == null || parsed.getHost().isBlank()) {
            throw new IllegalStateException("dealstudio.storage.s3.endpoint must be a valid http(s) URL: " + rawEndpoint);
        }
        String bucketName = trim(config.getBucket());
        if (bucketName.isEmpty()) {
            throw new IllegalStateException("dealstudio.storage.s3.bucket is required when storage mode is s3/oci");
        }
        String region = trim(config.getRegion());
        if (region.isEmpty()) {
            throw new IllegalStateException("dealstudio.storage.s3.region is required when storage mode is s3/oci");
        }
        String accessKey = trim(config.getAccessKey());
        String secretKey = trim(config.getSecretKey());
        if (accessKey.isEmpty() || secretKey.isEmpty()) {
            throw new IllegalStateException(
                    "dealstudio.storage.s3.access-key and dealstudio.storage.s3.secret-key are required when storage mode is s3/oci");
        }
        if (config.getPartSizeBytes() < 1024) {
            throw new IllegalStateException("dealstudio.storage.s3.part-size-bytes must be at least 1024 bytes");
        }

        this.endpoint = parsed;
        this.bucket = bucketName;
        this.keyPrefix = normalizePrefix(config.getKeyPrefix());
        this.pathStyleAccess = config.isPathStyleAccess();
        this.partSizeBytes = config.getPartSizeBytes();
        this.requestTimeout = Duration.ofSeconds(Math.max(5, config.getRequestTimeoutSeconds()));
        this.signer = new AwsSigV4Signer(accessKey, secretKey, config.getSessionToken(), region, clock);
        this.httpClient = httpClient;
    }

    @Override
    public StoredObject put(String key, InputStream content, long maxBytes) {
        String remoteKey = resolveRemoteKey(key);
        if (content == null) {
            throw new ApiException(ErrorCode.VAL_FMT, "Attach a file to upload.", "file");
        }
        String activeUploadId = null;
        try {
            MessageDigest overallSha256 = MessageDigest.getInstance("SHA-256");
            byte[] chunkBuf = new byte[Math.min(READ_CHUNK_SIZE, partSizeBytes)];
            long total = 0;

            PartRead first = readPart(content, chunkBuf, overallSha256, partSizeBytes, total, maxBytes, -1);
            total = first.totalAfter();

            // Peek one byte when the first part filled the buffer to distinguish exact-part-size payloads
            // (single PUT) from multi-part payloads without buffering more than one part in memory.
            int peeked = -1;
            if (!first.eof()) {
                peeked = content.read();
                if (peeked != -1) {
                    total++;
                    enforceMaxBytes(total, maxBytes);
                    overallSha256.update((byte) peeked);
                }
            }

            if (peeked == -1) {
                putSingleObject(remoteKey, first.bytes(), first.sha256Hex());
                String overallHex = HexFormat.of().formatHex(overallSha256.digest());
                return new StoredObject(key, total, overallHex);
            }

            // Streaming multipart upload: only one part buffer is held in memory at a time.
            activeUploadId = initiateMultipartUpload(remoteKey);
            List<CompletedPart> parts = new ArrayList<>();
            parts.add(new CompletedPart(1, uploadPart(remoteKey, activeUploadId, 1, first.bytes(), first.sha256Hex())));

            int partNumber = 1;
            int carryByte = peeked;
            boolean eof = false;
            while (!eof) {
                PartRead next = readPart(content, chunkBuf, overallSha256, partSizeBytes, total, maxBytes, carryByte);
                carryByte = -1;
                total = next.totalAfter();
                eof = next.eof();
                if (next.bytes().length > 0) {
                    partNumber++;
                    if (partNumber > MAX_MULTIPART_PARTS) {
                        throw new ApiException(ErrorCode.UNEXPECTED,
                                "Uploaded document exceeded maximum object storage part count.");
                    }
                    String eTag = uploadPart(remoteKey, activeUploadId, partNumber, next.bytes(), next.sha256Hex());
                    parts.add(new CompletedPart(partNumber, eTag));
                }
            }

            completeMultipartUpload(remoteKey, activeUploadId, parts);
            activeUploadId = null;

            String overallHex = HexFormat.of().formatHex(overallSha256.digest());
            return new StoredObject(key, total, overallHex);
        } catch (ApiException e) {
            throw e;
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            LOG.error("Interrupted while storing object {}", key, e);
            throw new ApiException(ErrorCode.UNEXPECTED, "The uploaded document could not be stored. Try again.");
        } catch (IOException e) {
            LOG.error("Failed to store object {} in S3/OCI bucket {}", key, bucket, e);
            throw new ApiException(ErrorCode.UNEXPECTED, "The uploaded document could not be stored. Try again.");
        } finally {
            if (activeUploadId != null) {
                abortMultipartUploadQuietly(remoteKey, activeUploadId);
            }
        }
    }

    @Override
    public Optional<StoredStream> open(String key) {
        String remoteKey = resolveRemoteKey(key);
        URI uri = objectUri(remoteKey, null);
        HttpRequest request = signedRequest("GET", uri, Map.of(), HttpRequest.BodyPublishers.noBody(),
                AwsSigV4Signer.EMPTY_PAYLOAD_SHA256);
        try {
            HttpResponse<InputStream> response = httpClient.send(request, HttpResponse.BodyHandlers.ofInputStream());
            int status = response.statusCode();
            if (status == 404) {
                closeQuietly(response.body());
                return Optional.empty();
            }
            if (status == 200) {
                long contentLength = response.headers().firstValueAsLong("Content-Length").orElse(-1L);
                return Optional.of(new StoredStream(response.body(), contentLength));
            }
            String snippet = readErrorSnippet(response.body());
            LOG.error("Failed to open stored object {} from bucket {}: HTTP {} {}", key, bucket, status, snippet);
            throw new ApiException(ErrorCode.UNEXPECTED, "The stored document could not be read. Try again.");
        } catch (ApiException e) {
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            LOG.error("Interrupted while opening stored object {}", key, e);
            throw new ApiException(ErrorCode.UNEXPECTED, "The stored document could not be read. Try again.");
        } catch (IOException e) {
            LOG.error("Failed to open stored object {} from bucket {}", key, bucket, e);
            throw new ApiException(ErrorCode.UNEXPECTED, "The stored document could not be read. Try again.");
        }
    }

    @Override
    public void delete(String key) {
        if (key == null || key.isBlank()) return;
        try {
            String remoteKey = resolveRemoteKey(key);
            URI uri = objectUri(remoteKey, null);
            HttpRequest request = signedRequest("DELETE", uri, Map.of(), HttpRequest.BodyPublishers.noBody(),
                    AwsSigV4Signer.EMPTY_PAYLOAD_SHA256);
            HttpResponse<Void> response = httpClient.send(request, HttpResponse.BodyHandlers.discarding());
            int status = response.statusCode();
            if (status != 200 && status != 204 && status != 404) {
                LOG.warn("Unexpected HTTP {} when deleting stored object {} from bucket {}", status, key, bucket);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            LOG.warn("Interrupted while deleting stored object {}: {}", key, e.getMessage());
        } catch (Exception e) {
            LOG.warn("Could not delete stored object {}: {}", key, e.getMessage());
        }
    }

    private void putSingleObject(String remoteKey, byte[] body, String sha256Hex) throws IOException, InterruptedException {
        URI uri = objectUri(remoteKey, null);
        HttpRequest request = signedRequest("PUT", uri, Map.of("Content-Type", "application/octet-stream"),
                HttpRequest.BodyPublishers.ofByteArray(body), sha256Hex);
        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        int status = response.statusCode();
        if (status < 200 || status >= 300) {
            throw new IOException("S3 PUT failed with HTTP " + status + ": " + truncate(response.body()));
        }
    }

    private String initiateMultipartUpload(String remoteKey) throws IOException, InterruptedException {
        URI uri = objectUri(remoteKey, "uploads");
        HttpRequest request = signedRequest("POST", uri, Map.of("Content-Type", "application/octet-stream"),
                HttpRequest.BodyPublishers.noBody(), AwsSigV4Signer.EMPTY_PAYLOAD_SHA256);
        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        int status = response.statusCode();
        if (status < 200 || status >= 300) {
            throw new IOException("S3 CreateMultipartUpload failed with HTTP " + status + ": " + truncate(response.body()));
        }
        String uploadId = extractXmlText(response.body(), "UploadId");
        if (uploadId == null || uploadId.isBlank()) {
            throw new IOException("S3 CreateMultipartUpload response missing UploadId: " + truncate(response.body()));
        }
        return uploadId;
    }

    private String uploadPart(String remoteKey, String uploadId, int partNumber, byte[] body, String sha256Hex)
            throws IOException, InterruptedException {
        String query = "partNumber=" + partNumber + "&uploadId=" + AwsSigV4Signer.uriEncode(uploadId, true);
        URI uri = objectUri(remoteKey, query);
        HttpRequest request = signedRequest("PUT", uri, Map.of(),
                HttpRequest.BodyPublishers.ofByteArray(body), sha256Hex);
        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        int status = response.statusCode();
        if (status < 200 || status >= 300) {
            throw new IOException("S3 UploadPart " + partNumber + " failed with HTTP " + status + ": " + truncate(response.body()));
        }
        String eTag = response.headers().firstValue("ETag").orElse("");
        if (eTag.isBlank()) {
            throw new IOException("S3 UploadPart " + partNumber + " response missing ETag header");
        }
        return eTag;
    }

    private void completeMultipartUpload(String remoteKey, String uploadId, List<CompletedPart> parts)
            throws IOException, InterruptedException {
        StringBuilder xml = new StringBuilder("<CompleteMultipartUpload>");
        for (CompletedPart part : parts) {
            xml.append("<Part><PartNumber>").append(part.partNumber())
                    .append("</PartNumber><ETag>").append(escapeXml(part.eTag()))
                    .append("</ETag></Part>");
        }
        xml.append("</CompleteMultipartUpload>");
        byte[] body = xml.toString().getBytes(StandardCharsets.UTF_8);
        String bodySha = AwsSigV4Signer.sha256Hex(body);

        String query = "uploadId=" + AwsSigV4Signer.uriEncode(uploadId, true);
        URI uri = objectUri(remoteKey, query);
        HttpRequest request = signedRequest("POST", uri, Map.of("Content-Type", "application/xml"),
                HttpRequest.BodyPublishers.ofByteArray(body), bodySha);
        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        int status = response.statusCode();
        if (status < 200 || status >= 300) {
            throw new IOException("S3 CompleteMultipartUpload failed with HTTP " + status + ": " + truncate(response.body()));
        }
        // S3/OCI can return HTTP 200 with an <Error> body if assembly fails after headers are flushed.
        if (response.body() != null && response.body().contains("<Error>")) {
            throw new IOException("S3 CompleteMultipartUpload returned error body: " + truncate(response.body()));
        }
    }

    private void abortMultipartUploadQuietly(String remoteKey, String uploadId) {
        try {
            String query = "uploadId=" + AwsSigV4Signer.uriEncode(uploadId, true);
            URI uri = objectUri(remoteKey, query);
            HttpRequest request = signedRequest("DELETE", uri, Map.of(), HttpRequest.BodyPublishers.noBody(),
                    AwsSigV4Signer.EMPTY_PAYLOAD_SHA256);
            HttpResponse<Void> response = httpClient.send(request, HttpResponse.BodyHandlers.discarding());
            if (response.statusCode() >= 400 && response.statusCode() != 404) {
                LOG.warn("AbortMultipartUpload for {} (uploadId={}) returned HTTP {}", remoteKey, uploadId, response.statusCode());
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            LOG.warn("Interrupted aborting multipart upload {} for {}", uploadId, remoteKey);
        } catch (Exception e) {
            LOG.warn("Could not abort multipart upload {} for {}: {}", uploadId, remoteKey, e.getMessage());
        }
    }

    private HttpRequest signedRequest(String method, URI uri, Map<String, String> extraHeaders,
                                      HttpRequest.BodyPublisher bodyPublisher, String payloadSha256) {
        HttpRequest.Builder builder = HttpRequest.newBuilder(uri)
                .timeout(requestTimeout)
                .method(method, bodyPublisher);
        signer.sign(builder, method, uri, extraHeaders, payloadSha256);
        return builder.build();
    }

    URI objectUri(String remoteKey, String rawQuery) {
        String encodedKey = AwsSigV4Signer.uriEncode(remoteKey, false);
        String basePath = endpoint.getRawPath() == null ? "" : endpoint.getRawPath();
        if (basePath.endsWith("/")) {
            basePath = basePath.substring(0, basePath.length() - 1);
        }
        String host = endpoint.getHost();
        String path;
        if (pathStyleAccess) {
            path = basePath + "/" + AwsSigV4Signer.uriEncode(bucket, true) + "/" + encodedKey;
        } else {
            host = bucket + "." + host;
            path = basePath + "/" + encodedKey;
        }
        StringBuilder sb = new StringBuilder();
        sb.append(endpoint.getScheme()).append("://").append(host);
        if (endpoint.getPort() != -1) {
            sb.append(':').append(endpoint.getPort());
        }
        sb.append(path);
        if (rawQuery != null && !rawQuery.isEmpty()) {
            sb.append('?').append(rawQuery);
        }
        return URI.create(sb.toString());
    }

    private String resolveRemoteKey(String key) {
        if (key == null || key.isBlank() || key.contains("..") || !SAFE_KEY.matcher(key).matches()) {
            throw new ApiException(ErrorCode.VAL_FMT, "Invalid document storage key.", "storageKey");
        }
        return keyPrefix.isEmpty() ? key : keyPrefix + "/" + key;
    }

    private static PartRead readPart(InputStream in, byte[] chunkBuf, MessageDigest overallSha256,
                                     int partLimit, long totalSoFar, long maxBytes, int initialByte)
            throws IOException, NoSuchAlgorithmException {
        MessageDigest partSha256 = MessageDigest.getInstance("SHA-256");
        ByteArrayOutputStream out = new ByteArrayOutputStream(Math.min(READ_CHUNK_SIZE, partLimit));
        long total = totalSoFar;
        int written = 0;

        if (initialByte != -1) {
            byte b = (byte) initialByte;
            out.write(b);
            partSha256.update(b);
            written = 1;
        }

        boolean eof = false;
        while (written < partLimit) {
            int toRead = Math.min(chunkBuf.length, partLimit - written);
            int n = in.read(chunkBuf, 0, toRead);
            if (n == -1) {
                eof = true;
                break;
            }
            if (n == 0) continue;
            total += n;
            enforceMaxBytes(total, maxBytes);
            overallSha256.update(chunkBuf, 0, n);
            partSha256.update(chunkBuf, 0, n);
            out.write(chunkBuf, 0, n);
            written += n;
        }

        return new PartRead(out.toByteArray(), HexFormat.of().formatHex(partSha256.digest()), total, eof);
    }

    private static void enforceMaxBytes(long total, long maxBytes) {
        if (total > maxBytes) {
            long maxMb = Math.max(1, Math.round(maxBytes / (1024.0 * 1024.0)));
            throw new ApiException(ErrorCode.VAL_RANGE,
                    "Keep uploaded documents under " + maxMb + " MB.", "file");
        }
    }

    private static String extractXmlText(String xml, String localName) throws IOException {
        if (xml == null || xml.isBlank()) return null;
        try {
            DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
            dbf.setNamespaceAware(true);
            dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            dbf.setXIncludeAware(false);
            dbf.setExpandEntityReferences(false);
            DocumentBuilder builder = dbf.newDocumentBuilder();
            Document doc = builder.parse(new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));
            NodeList nodes = doc.getElementsByTagNameNS("*", localName);
            if (nodes.getLength() == 0) {
                nodes = doc.getElementsByTagName(localName);
            }
            if (nodes.getLength() == 0) return null;
            return nodes.item(0).getTextContent().trim();
        } catch (Exception e) {
            throw new IOException("Could not parse S3 XML response", e);
        }
    }

    private static String escapeXml(String value) {
        return value.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;");
    }

    private static String normalizePrefix(String prefix) {
        String p = trim(prefix);
        while (p.startsWith("/")) p = p.substring(1);
        while (p.endsWith("/")) p = p.substring(0, p.length() - 1);
        return p;
    }

    private static String trim(String value) {
        return value == null ? "" : value.trim();
    }

    private static String readErrorSnippet(InputStream in) {
        if (in == null) return "";
        try (InputStream stream = in) {
            byte[] buf = stream.readNBytes(512);
            return new String(buf, StandardCharsets.UTF_8).replaceAll("\\s+", " ").trim();
        } catch (IOException ignored) {
            return "";
        }
    }

    private static void closeQuietly(InputStream in) {
        if (in == null) return;
        try {
            in.close();
        } catch (IOException ignored) {
            // Best-effort close.
        }
    }

    private static String truncate(String value) {
        if (value == null) return "";
        String clean = value.replaceAll("\\s+", " ").trim();
        return clean.length() <= 300 ? clean : clean.substring(0, 300) + "...";
    }

    private record PartRead(byte[] bytes, String sha256Hex, long totalAfter, boolean eof) {
    }

    private record CompletedPart(int partNumber, String eTag) {
    }
}
