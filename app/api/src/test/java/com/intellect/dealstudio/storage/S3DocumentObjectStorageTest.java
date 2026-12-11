package com.intellect.dealstudio.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

/**
 * Verifies {@link S3DocumentObjectStorage}, {@link AwsSigV4Signer}, and {@link StorageConfig}
 * against a local S3-compatible mock HTTP server.
 */
class S3DocumentObjectStorageTest {

    private static final Clock FIXED_CLOCK = Clock.fixed(Instant.parse("2026-12-11T09:30:00Z"), ZoneOffset.UTC);

    private MockS3Server s3Server;

    @BeforeEach
    void setUp() throws IOException {
        s3Server = new MockS3Server();
    }

    @AfterEach
    void tearDown() {
        if (s3Server != null) {
            s3Server.close();
        }
    }

    @Test
    void singlePartPutStreamOpenAndDelete() throws Exception {
        S3DocumentObjectStorage storage = newStorage(16 * 1024, "dealstudio/prod", null);

        byte[] payload = "Proposal executive summary PDF bytes".getBytes(StandardCharsets.UTF_8);
        DocumentObjectStorage.StoredObject stored = storage.put(
                "rooms/RM-101/DOC-1", new ByteArrayInputStream(payload), 1024 * 1024);

        assertThat(stored.key()).isEqualTo("rooms/RM-101/DOC-1");
        assertThat(stored.sizeBytes()).isEqualTo(payload.length);
        assertThat(stored.sha256()).isEqualTo(sha256Hex(payload));

        // Stored under the configured prefix in the bucket, via single PUT (no multipart initiation).
        assertThat(s3Server.objects).containsKey("/dealstudio-bucket/dealstudio/prod/rooms/RM-101/DOC-1");
        assertThat(s3Server.initiatedUploads).isEmpty();
        assertThat(s3Server.lastAuthHeader).startsWith("AWS4-HMAC-SHA256 Credential=oci-access-key/20261211/us-ashburn-1/s3/aws4_request");

        // Streamed download returns exact bytes and content length.
        try (DocumentObjectStorage.StoredStream stream = storage.open("rooms/RM-101/DOC-1").orElseThrow()) {
            assertThat(stream.sizeBytes()).isEqualTo(payload.length);
            assertThat(stream.content().readAllBytes()).isEqualTo(payload);
        }

        // Delete removes the object; subsequent open returns empty; second delete is a no-op.
        storage.delete("rooms/RM-101/DOC-1");
        assertThat(storage.open("rooms/RM-101/DOC-1")).isEmpty();
        storage.delete("rooms/RM-101/DOC-1");
    }

    @Test
    void listObjectsV2PaginatesAndStripsConfiguredPrefix() {
        S3DocumentObjectStorage storage = newStorage(16 * 1024, "dealstudio/prod", null);
        s3Server.listPageSize = 2;

        storage.put("rooms/RM-1/DOC-1", new ByteArrayInputStream("one".getBytes(StandardCharsets.UTF_8)), 1024);
        storage.put("rooms/RM-1/DOC-2", new ByteArrayInputStream("two2".getBytes(StandardCharsets.UTF_8)), 1024);
        storage.put("rooms/RM-2/DOC-3", new ByteArrayInputStream("three".getBytes(StandardCharsets.UTF_8)), 1024);
        storage.put("offline/bid/BID-1/ART-1", new ByteArrayInputStream("off".getBytes(StandardCharsets.UTF_8)), 1024);

        List<DocumentObjectStorage.ListedObject> roomObjects = storage.list("rooms");
        assertThat(roomObjects)
                .extracting(DocumentObjectStorage.ListedObject::key)
                .containsExactlyInAnyOrder("rooms/RM-1/DOC-1", "rooms/RM-1/DOC-2", "rooms/RM-2/DOC-3");
        assertThat(roomObjects)
                .allSatisfy(obj -> {
                    assertThat(obj.sizeBytes()).isGreaterThan(0);
                    assertThat(obj.lastModified()).isNotNull();
                });
    }

    @Test
    void exactPartSizeUsesSinglePutWithoutMultipart() throws Exception {
        int partSize = 8 * 1024;
        S3DocumentObjectStorage storage = newStorage(partSize, "", null);
        byte[] payload = deterministicBytes(partSize);

        DocumentObjectStorage.StoredObject stored = storage.put(
                "rooms/RM-102/DOC-EXACT", new ByteArrayInputStream(payload), 1024 * 1024);

        assertThat(stored.sizeBytes()).isEqualTo(partSize);
        assertThat(stored.sha256()).isEqualTo(sha256Hex(payload));
        assertThat(s3Server.initiatedUploads).isEmpty();

        try (DocumentObjectStorage.StoredStream stream = storage.open("rooms/RM-102/DOC-EXACT").orElseThrow()) {
            assertThat(stream.content().readAllBytes()).isEqualTo(payload);
        }
    }

    @Test
    void streamingMultipartUploadAcrossMultiplePartsAndStreamDownload() throws Exception {
        int partSize = 8 * 1024;
        S3DocumentObjectStorage storage = newStorage(partSize, "tenant-a", "temp-sts-token-123");

        // 3.5 parts (28,672 + 4,096 = 32,768? Let's use 30,000 bytes -> 4 parts: 8K, 8K, 8K, 6K)
        byte[] payload = deterministicBytes(30_000);
        DocumentObjectStorage.StoredObject stored = storage.put(
                "rooms/RM-200/DOC-MULTI", new ByteArrayInputStream(payload), 1024 * 1024);

        assertThat(stored.key()).isEqualTo("rooms/RM-200/DOC-MULTI");
        assertThat(stored.sizeBytes()).isEqualTo(30_000);
        assertThat(stored.sha256()).isEqualTo(sha256Hex(payload));

        assertThat(s3Server.initiatedUploads).hasSize(1);
        assertThat(s3Server.completedUploads).hasSize(1);
        assertThat(s3Server.abortedUploads).isEmpty();
        assertThat(s3Server.uploadedPartCounts.get(s3Server.initiatedUploads.get(0))).isEqualTo(4);
        assertThat(s3Server.lastSecurityToken).isEqualTo("temp-sts-token-123");

        try (DocumentObjectStorage.StoredStream stream = storage.open("rooms/RM-200/DOC-MULTI").orElseThrow()) {
            assertThat(stream.sizeBytes()).isEqualTo(30_000);
            byte[] downloaded = stream.content().readAllBytes();
            assertThat(downloaded).isEqualTo(payload);
            assertThat(sha256Hex(downloaded)).isEqualTo(stored.sha256());
        }
    }

    @Test
    void oversizedStreamAbortsInFlightMultipartUploadAndThrowsValRange() {
        int partSize = 8 * 1024;
        S3DocumentObjectStorage storage = newStorage(partSize, "", null);
        byte[] oversized = deterministicBytes(25_000);

        assertThatThrownBy(() -> storage.put("rooms/RM-300/DOC-BIG", new ByteArrayInputStream(oversized), 20_000))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> assertThat(((ApiException) ex).code()).isEqualTo(ErrorCode.VAL_RANGE));

        assertThat(s3Server.initiatedUploads).hasSize(1);
        assertThat(s3Server.abortedUploads).containsExactlyElementsOf(s3Server.initiatedUploads);
        assertThat(s3Server.completedUploads).isEmpty();
        assertThat(storage.open("rooms/RM-300/DOC-BIG")).isEmpty();
    }

    @Test
    void partUploadHttpFailureAbortsMultipartUpload() {
        int partSize = 8 * 1024;
        s3Server.failOnPartNumber = 2;
        S3DocumentObjectStorage storage = newStorage(partSize, "", null);
        byte[] payload = deterministicBytes(24_000);

        assertThatThrownBy(() -> storage.put("rooms/RM-400/DOC-ERR", new ByteArrayInputStream(payload), 1024 * 1024))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> assertThat(((ApiException) ex).code()).isEqualTo(ErrorCode.UNEXPECTED));

        assertThat(s3Server.initiatedUploads).hasSize(1);
        assertThat(s3Server.abortedUploads).containsExactlyElementsOf(s3Server.initiatedUploads);
        assertThat(s3Server.completedUploads).isEmpty();
    }

    @Test
    void completeMultipartUploadXmlErrorTriggersAbort() {
        int partSize = 8 * 1024;
        s3Server.returnXmlErrorOnComplete = true;
        S3DocumentObjectStorage storage = newStorage(partSize, "", null);
        byte[] payload = deterministicBytes(20_000);

        assertThatThrownBy(() -> storage.put("rooms/RM-401/DOC-XML-ERR", new ByteArrayInputStream(payload), 1024 * 1024))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> assertThat(((ApiException) ex).code()).isEqualTo(ErrorCode.UNEXPECTED));

        assertThat(s3Server.abortedUploads).hasSize(1);
    }

    @Test
    void rejectsUnsafeStorageKeys() {
        S3DocumentObjectStorage storage = newStorage(8 * 1024, "", null);
        assertThatThrownBy(() -> storage.put("../etc/passwd", new ByteArrayInputStream(new byte[1]), 1024))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> assertThat(((ApiException) ex).code()).isEqualTo(ErrorCode.VAL_FMT));
        assertThatThrownBy(() -> storage.open("/leading/slash"))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> assertThat(((ApiException) ex).code()).isEqualTo(ErrorCode.VAL_FMT));
    }

    @Test
    void buildsPathStyleAndVirtualHostedUris() {
        DocumentStorageProperties.S3 pathStyle = baseS3Config(8192, "prefix", null);
        pathStyle.setEndpoint("https://ns123.compat.objectstorage.us-ashburn-1.oraclecloud.com");
        pathStyle.setPathStyleAccess(true);
        S3DocumentObjectStorage ociStorage = new S3DocumentObjectStorage(pathStyle, FIXED_CLOCK);
        URI ociUri = ociStorage.objectUri("prefix/rooms/RM-1/DOC-1", "uploads");
        assertThat(ociUri.toString())
                .isEqualTo("https://ns123.compat.objectstorage.us-ashburn-1.oraclecloud.com/dealstudio-bucket/prefix/rooms/RM-1/DOC-1?uploads");

        DocumentStorageProperties.S3 vhost = baseS3Config(8192, "", null);
        vhost.setEndpoint("https://s3.us-east-1.amazonaws.com");
        vhost.setPathStyleAccess(false);
        S3DocumentObjectStorage awsStorage = new S3DocumentObjectStorage(vhost, FIXED_CLOCK);
        URI awsUri = awsStorage.objectUri("rooms/RM-1/DOC-1", null);
        assertThat(awsUri.toString())
                .isEqualTo("https://dealstudio-bucket.s3.us-east-1.amazonaws.com/rooms/RM-1/DOC-1");
    }

    @Test
    void storageConfigSelectsBackendByModeAndValidatesConfig() {
        StorageConfig config = new StorageConfig();

        DocumentStorageProperties localProps = new DocumentStorageProperties();
        localProps.setMode("local");
        assertThat(config.documentObjectStorage(localProps, FIXED_CLOCK))
                .isInstanceOf(LocalDocumentObjectStorage.class);

        DocumentStorageProperties ociProps = new DocumentStorageProperties();
        ociProps.setMode("oci");
        ociProps.setS3(baseS3Config(5 * 1024 * 1024, "", null));
        assertThat(config.documentObjectStorage(ociProps, FIXED_CLOCK))
                .isInstanceOf(S3DocumentObjectStorage.class);

        DocumentStorageProperties invalidMode = new DocumentStorageProperties();
        invalidMode.setMode("gcs");
        assertThatThrownBy(() -> config.documentObjectStorage(invalidMode, FIXED_CLOCK))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("dealstudio.storage.mode");

        DocumentStorageProperties missingBucket = new DocumentStorageProperties();
        missingBucket.setMode("s3");
        missingBucket.setS3(baseS3Config(5 * 1024 * 1024, "", null));
        missingBucket.getS3().setBucket("");
        assertThatThrownBy(() -> config.documentObjectStorage(missingBucket, FIXED_CLOCK))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("dealstudio.storage.s3.bucket");
    }

    private S3DocumentObjectStorage newStorage(int partSizeBytes, String prefix, String sessionToken) {
        return new S3DocumentObjectStorage(baseS3Config(partSizeBytes, prefix, sessionToken), FIXED_CLOCK);
    }

    private DocumentStorageProperties.S3 baseS3Config(int partSizeBytes, String prefix, String sessionToken) {
        DocumentStorageProperties.S3 cfg = new DocumentStorageProperties.S3();
        cfg.setEndpoint(s3Server.endpointUrl());
        cfg.setRegion("us-ashburn-1");
        cfg.setBucket("dealstudio-bucket");
        cfg.setKeyPrefix(prefix);
        cfg.setPathStyleAccess(true);
        cfg.setAccessKey("oci-access-key");
        cfg.setSecretKey("oci-secret-key-value");
        cfg.setSessionToken(sessionToken == null ? "" : sessionToken);
        cfg.setPartSizeBytes(partSizeBytes);
        return cfg;
    }

    private static byte[] deterministicBytes(int size) {
        byte[] data = new byte[size];
        for (int i = 0; i < size; i++) {
            data[i] = (byte) ((i * 31 + 13) & 0xFF);
        }
        return data;
    }

    private static String sha256Hex(byte[] data) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
    }

    /** Lightweight in-memory S3-compatible HTTP server supporting single PUT, Multipart Upload, GET, and DELETE. */
    static final class MockS3Server implements AutoCloseable {
        final HttpServer server;
        final Map<String, byte[]> objects = new ConcurrentHashMap<>();
        final Map<String, Map<Integer, byte[]>> multipartParts = new ConcurrentHashMap<>();
        final Map<String, String> multipartPaths = new ConcurrentHashMap<>();
        final List<String> initiatedUploads = Collections.synchronizedList(new ArrayList<>());
        final List<String> completedUploads = Collections.synchronizedList(new ArrayList<>());
        final List<String> abortedUploads = Collections.synchronizedList(new ArrayList<>());
        final Map<String, Integer> uploadedPartCounts = new ConcurrentHashMap<>();
        final AtomicInteger uploadSeq = new AtomicInteger(1);

        volatile String lastAuthHeader;
        volatile String lastSecurityToken;
        volatile int failOnPartNumber = -1;
        volatile boolean returnXmlErrorOnComplete = false;
        volatile int listPageSize = 1000;

        MockS3Server() throws IOException {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.setExecutor(Executors.newCachedThreadPool());
            server.createContext("/", this::handle);
            server.start();
        }

        String endpointUrl() {
            return "http://127.0.0.1:" + server.getAddress().getPort();
        }

        private void handle(HttpExchange ex) throws IOException {
            try {
                String method = ex.getRequestMethod();
                URI uri = ex.getRequestURI();
                String path = uri.getPath();
                String query = uri.getRawQuery() == null ? "" : uri.getRawQuery();

                String auth = ex.getRequestHeaders().getFirst("Authorization");
                String amzDate = ex.getRequestHeaders().getFirst("x-amz-date");
                String contentSha = ex.getRequestHeaders().getFirst("x-amz-content-sha256");
                if (auth == null || !auth.startsWith("AWS4-HMAC-SHA256 ") || amzDate == null || contentSha == null) {
                    send(ex, 403, "application/xml", "<Error><Code>AccessDenied</Code></Error>");
                    return;
                }
                lastAuthHeader = auth;
                lastSecurityToken = ex.getRequestHeaders().getFirst("x-amz-security-token");

                byte[] reqBody = ex.getRequestBody().readAllBytes();
                String actualSha = AwsSigV4Signer.sha256Hex(reqBody);
                if (!actualSha.equals(contentSha)) {
                    send(ex, 400, "application/xml", "<Error><Code>XAmzContentSHA256Mismatch</Code></Error>");
                    return;
                }

                if ("POST".equals(method) && ("uploads".equals(query) || query.startsWith("uploads="))) {
                    String uploadId = "up-" + uploadSeq.getAndIncrement();
                    initiatedUploads.add(uploadId);
                    multipartParts.put(uploadId, new TreeMap<>());
                    multipartPaths.put(uploadId, path);
                    String xml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
                            + "<InitiateMultipartUploadResult xmlns=\"http://s3.amazonaws.com/doc/2006-03-01/\">"
                            + "<UploadId>" + uploadId + "</UploadId>"
                            + "</InitiateMultipartUploadResult>";
                    send(ex, 200, "application/xml", xml);
                    return;
                }

                if ("PUT".equals(method) && query.contains("uploadId=") && query.contains("partNumber=")) {
                    String uploadId = queryParam(query, "uploadId");
                    int partNumber = Integer.parseInt(queryParam(query, "partNumber"));
                    if (failOnPartNumber == partNumber) {
                        send(ex, 500, "application/xml", "<Error><Code>InternalError</Code></Error>");
                        return;
                    }
                    Map<Integer, byte[]> parts = multipartParts.get(uploadId);
                    if (parts == null) {
                        send(ex, 404, "application/xml", "<Error><Code>NoSuchUpload</Code></Error>");
                        return;
                    }
                    synchronized (parts) {
                        parts.put(partNumber, reqBody);
                    }
                    uploadedPartCounts.merge(uploadId, 1, Integer::sum);
                    ex.getResponseHeaders().add("ETag", "\"etag-" + partNumber + "-" + actualSha.substring(0, 8) + "\"");
                    ex.sendResponseHeaders(200, -1);
                    ex.close();
                    return;
                }

                if ("POST".equals(method) && query.contains("uploadId=")) {
                    String uploadId = queryParam(query, "uploadId");
                    if (returnXmlErrorOnComplete) {
                        send(ex, 200, "application/xml", "<Error><Code>InternalError</Code><Message>Assembly failed</Message></Error>");
                        return;
                    }
                    Map<Integer, byte[]> parts = multipartParts.remove(uploadId);
                    String objPath = multipartPaths.remove(uploadId);
                    if (parts == null || objPath == null) {
                        send(ex, 404, "application/xml", "<Error><Code>NoSuchUpload</Code></Error>");
                        return;
                    }
                    ByteArrayOutputStream assembled = new ByteArrayOutputStream();
                    synchronized (parts) {
                        for (byte[] p : parts.values()) {
                            assembled.write(p);
                        }
                    }
                    objects.put(objPath, assembled.toByteArray());
                    completedUploads.add(uploadId);
                    send(ex, 200, "application/xml",
                            "<CompleteMultipartUploadResult><ETag>\"complete-" + uploadId + "\"</ETag></CompleteMultipartUploadResult>");
                    return;
                }

                if ("DELETE".equals(method) && query.contains("uploadId=")) {
                    String uploadId = queryParam(query, "uploadId");
                    multipartParts.remove(uploadId);
                    multipartPaths.remove(uploadId);
                    abortedUploads.add(uploadId);
                    ex.sendResponseHeaders(204, -1);
                    ex.close();
                    return;
                }

                if ("PUT".equals(method)) {
                    objects.put(path, reqBody);
                    ex.getResponseHeaders().add("ETag", "\"single-" + actualSha.substring(0, 8) + "\"");
                    ex.sendResponseHeaders(200, -1);
                    ex.close();
                    return;
                }

                if ("GET".equals(method) && query.contains("list-type=2")) {
                    String prefix = java.net.URLDecoder.decode(queryParam(query, "prefix"), StandardCharsets.UTF_8);
                    String token = java.net.URLDecoder.decode(queryParam(query, "continuation-token"), StandardCharsets.UTF_8);
                    String bucketPrefix = path.endsWith("/") ? path : path + "/";
                    List<Map.Entry<String, byte[]>> matching = new ArrayList<>();
                    for (Map.Entry<String, byte[]> entry : new TreeMap<>(objects).entrySet()) {
                        if (!entry.getKey().startsWith(bucketPrefix)) continue;
                        String objKey = entry.getKey().substring(bucketPrefix.length());
                        if (prefix.isEmpty() || objKey.startsWith(prefix)) {
                            matching.add(Map.entry(objKey, entry.getValue()));
                        }
                    }
                    int start = token.isEmpty() ? 0 : Integer.parseInt(token);
                    int end = Math.min(matching.size(), start + Math.max(1, listPageSize));
                    boolean truncated = end < matching.size();
                    StringBuilder xml = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?>");
                    xml.append("<ListBucketResult xmlns=\"http://s3.amazonaws.com/doc/2006-03-01/\">");
                    xml.append("<IsTruncated>").append(truncated).append("</IsTruncated>");
                    if (truncated) {
                        xml.append("<NextContinuationToken>").append(end).append("</NextContinuationToken>");
                    }
                    for (int i = start; i < end; i++) {
                        Map.Entry<String, byte[]> item = matching.get(i);
                        xml.append("<Contents><Key>").append(item.getKey())
                                .append("</Key><Size>").append(item.getValue().length)
                                .append("</Size><LastModified>2026-12-11T09:00:00Z</LastModified></Contents>");
                    }
                    xml.append("</ListBucketResult>");
                    send(ex, 200, "application/xml", xml.toString());
                    return;
                }

                if ("GET".equals(method)) {
                    byte[] data = objects.get(path);
                    if (data == null) {
                        send(ex, 404, "application/xml", "<Error><Code>NoSuchKey</Code></Error>");
                        return;
                    }
                    ex.getResponseHeaders().add("Content-Type", "application/octet-stream");
                    ex.sendResponseHeaders(200, data.length);
                    try (OutputStream out = ex.getResponseBody();
                         InputStream in = new ByteArrayInputStream(data)) {
                        in.transferTo(out);
                    }
                    return;
                }

                if ("DELETE".equals(method)) {
                    objects.remove(path);
                    ex.sendResponseHeaders(204, -1);
                    ex.close();
                    return;
                }

                send(ex, 405, "text/plain", "Method Not Allowed");
            } catch (Exception e) {
                send(ex, 500, "text/plain", e.getMessage() == null ? "error" : e.getMessage());
            }
        }

        private static String queryParam(String query, String name) {
            for (String pair : query.split("&")) {
                int eq = pair.indexOf('=');
                if (eq > 0 && pair.substring(0, eq).equals(name)) {
                    return pair.substring(eq + 1);
                }
            }
            return "";
        }

        private static void send(HttpExchange ex, int status, String contentType, String body) throws IOException {
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            ex.getResponseHeaders().add("Content-Type", contentType);
            ex.sendResponseHeaders(status, bytes.length);
            try (OutputStream out = ex.getResponseBody()) {
                out.write(bytes);
            }
        }

        @Override
        public void close() {
            server.stop(0);
        }
    }
}
