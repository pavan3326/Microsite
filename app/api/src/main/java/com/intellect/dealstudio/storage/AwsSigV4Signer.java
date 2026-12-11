package com.intellect.dealstudio.storage;

import java.net.URI;
import java.net.http.HttpRequest;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * AWS Signature Version 4 request signer for S3-compatible endpoints (AWS S3, OCI Object Storage S3-compat, MinIO).
 */
final class AwsSigV4Signer {

    static final String EMPTY_PAYLOAD_SHA256 =
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    private static final String ALGORITHM = "AWS4-HMAC-SHA256";
    private static final String SERVICE = "s3";
    private static final DateTimeFormatter AMZ_DATE_FMT =
            DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter DATE_STAMP_FMT =
            DateTimeFormatter.ofPattern("yyyyMMdd").withZone(ZoneOffset.UTC);

    private final String accessKey;
    private final String secretKey;
    private final String sessionToken;
    private final String region;
    private final Clock clock;

    AwsSigV4Signer(String accessKey, String secretKey, String sessionToken, String region, Clock clock) {
        this.accessKey = accessKey;
        this.secretKey = secretKey;
        this.sessionToken = sessionToken == null ? "" : sessionToken.trim();
        this.region = region;
        this.clock = clock;
    }

    /**
     * Signs {@code builder} in-place by adding {@code x-amz-date}, {@code x-amz-content-sha256},
     * optional {@code x-amz-security-token}, and {@code Authorization}.
     */
    void sign(HttpRequest.Builder builder, String method, URI uri, Map<String, String> extraHeaders, String payloadSha256) {
        ZonedDateTime now = clock.instant().atZone(ZoneOffset.UTC);
        String amzDate = AMZ_DATE_FMT.format(now);
        String dateStamp = DATE_STAMP_FMT.format(now);

        TreeMap<String, String> canonicalHeaders = new TreeMap<>();
        canonicalHeaders.put("host", hostHeader(uri));
        canonicalHeaders.put("x-amz-content-sha256", payloadSha256);
        canonicalHeaders.put("x-amz-date", amzDate);
        if (!sessionToken.isEmpty()) {
            canonicalHeaders.put("x-amz-security-token", sessionToken);
        }
        if (extraHeaders != null) {
            for (Map.Entry<String, String> e : extraHeaders.entrySet()) {
                if (e.getKey() != null && e.getValue() != null) {
                    canonicalHeaders.put(e.getKey().toLowerCase(Locale.ROOT).trim(), normalizeWhitespace(e.getValue()));
                }
            }
        }

        StringBuilder canonicalHeaderBlock = new StringBuilder();
        StringBuilder signedHeaderList = new StringBuilder();
        for (Map.Entry<String, String> e : canonicalHeaders.entrySet()) {
            canonicalHeaderBlock.append(e.getKey()).append(':').append(e.getValue()).append('\n');
            if (!signedHeaderList.isEmpty()) {
                signedHeaderList.append(';');
            }
            signedHeaderList.append(e.getKey());
        }

        String canonicalUri = canonicalUri(uri.getRawPath());
        String canonicalQuery = canonicalQueryString(uri.getRawQuery());

        String canonicalRequest = method.toUpperCase(Locale.ROOT) + "\n"
                + canonicalUri + "\n"
                + canonicalQuery + "\n"
                + canonicalHeaderBlock + "\n"
                + signedHeaderList + "\n"
                + payloadSha256;

        String credentialScope = dateStamp + "/" + region + "/" + SERVICE + "/aws4_request";
        String stringToSign = ALGORITHM + "\n"
                + amzDate + "\n"
                + credentialScope + "\n"
                + sha256Hex(canonicalRequest.getBytes(StandardCharsets.UTF_8));

        byte[] signingKey = deriveSigningKey(dateStamp);
        String signature = HexFormat.of().formatHex(hmacSha256(signingKey, stringToSign));

        String authorization = ALGORITHM
                + " Credential=" + accessKey + "/" + credentialScope
                + ", SignedHeaders=" + signedHeaderList
                + ", Signature=" + signature;

        builder.header("x-amz-date", amzDate);
        builder.header("x-amz-content-sha256", payloadSha256);
        if (!sessionToken.isEmpty()) {
            builder.header("x-amz-security-token", sessionToken);
        }
        if (extraHeaders != null) {
            for (Map.Entry<String, String> e : extraHeaders.entrySet()) {
                if (e.getKey() != null && e.getValue() != null) {
                    builder.header(e.getKey(), e.getValue());
                }
            }
        }
        builder.header("Authorization", authorization);
    }

    static String uriEncode(String value, boolean encodeSlash) {
        byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
        StringBuilder out = new StringBuilder(bytes.length);
        for (byte b : bytes) {
            int c = b & 0xFF;
            if ((c >= 'A' && c <= 'Z')
                    || (c >= 'a' && c <= 'z')
                    || (c >= '0' && c <= '9')
                    || c == '_' || c == '-' || c == '~' || c == '.') {
                out.append((char) c);
            } else if (c == '/' && !encodeSlash) {
                out.append('/');
            } else {
                out.append('%');
                out.append(Character.toUpperCase(Character.forDigit((c >> 4) & 0xF, 16)));
                out.append(Character.toUpperCase(Character.forDigit(c & 0xF, 16)));
            }
        }
        return out.toString();
    }

    static String sha256Hex(byte[] data) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(data));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private byte[] deriveSigningKey(String dateStamp) {
        byte[] kSecret = ("AWS4" + secretKey).getBytes(StandardCharsets.UTF_8);
        byte[] kDate = hmacSha256(kSecret, dateStamp);
        byte[] kRegion = hmacSha256(kDate, region);
        byte[] kService = hmacSha256(kRegion, SERVICE);
        return hmacSha256(kService, "aws4_request");
    }

    private static byte[] hmacSha256(byte[] key, String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HmacSHA256 unavailable", e);
        }
    }

    private static String hostHeader(URI uri) {
        String host = uri.getHost();
        int port = uri.getPort();
        if (port == -1
                || ("http".equalsIgnoreCase(uri.getScheme()) && port == 80)
                || ("https".equalsIgnoreCase(uri.getScheme()) && port == 443)) {
            return host;
        }
        return host + ":" + port;
    }

    private static String canonicalUri(String rawPath) {
        if (rawPath == null || rawPath.isEmpty()) {
            return "/";
        }
        return rawPath.startsWith("/") ? rawPath : "/" + rawPath;
    }

    private static String canonicalQueryString(String rawQuery) {
        if (rawQuery == null || rawQuery.isEmpty()) {
            return "";
        }
        String[] pairs = rawQuery.split("&");
        List<String[]> parsed = new ArrayList<>(pairs.length);
        for (String pair : pairs) {
            if (pair.isEmpty()) continue;
            int eq = pair.indexOf('=');
            if (eq >= 0) {
                parsed.add(new String[] { pair.substring(0, eq), pair.substring(eq + 1) });
            } else {
                parsed.add(new String[] { pair, "" });
            }
        }
        parsed.sort(Comparator.comparing((String[] p) -> p[0]).thenComparing(p -> p[1]));
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < parsed.size(); i++) {
            if (i > 0) sb.append('&');
            sb.append(parsed.get(i)[0]).append('=').append(parsed.get(i)[1]);
        }
        return sb.toString();
    }

    private static String normalizeWhitespace(String value) {
        return value.trim().replaceAll("\\s+", " ");
    }
}
