package com.intellect.dealstudio.iam;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;

/**
 * Demo sign-in: a token naming a demo person, with an expiry, signed with HMAC-SHA256.
 * Token form: base64url(login|nonce|expiresEpochSeconds) "." base64url(signature). The random nonce makes every
 * sign-in a distinct token, so signing out of one session never ends another issued in the same second.
 * A token without the nonce (issued before it was added) is still read.
 * The token proves only which demo person was chosen. Whether that person exists, is a demo person and is active
 * is checked by the caller lookup on every request.
 */
public class DemoAuthProvider implements AuthProvider {

    private static final Base64.Encoder ENC = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder DEC = Base64.getUrlDecoder();

    private static final SecureRandom RANDOM = new SecureRandom();

    private final byte[] key;
    private final Duration ttl;
    private final Clock clock;

    public DemoAuthProvider(String secret, Duration ttl, Clock clock) {
        if (secret == null || secret.isBlank()) {
            this.key = new byte[32];
            new SecureRandom().nextBytes(this.key);
        } else {
            this.key = secret.getBytes(StandardCharsets.UTF_8);
        }
        this.ttl = ttl;
        this.clock = clock;
    }

    @Override
    public String mode() {
        return "demo";
    }

    @Override
    public String issueDemoToken(String login) {
        long expires = clock.instant().plus(ttl).getEpochSecond();
        byte[] nonce = new byte[12];
        RANDOM.nextBytes(nonce);
        byte[] body = (login + "|" + ENC.encodeToString(nonce) + "|" + expires).getBytes(StandardCharsets.UTF_8);
        return ENC.encodeToString(body) + "." + ENC.encodeToString(sign(body));
    }

    @Override
    public Optional<String> verify(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        Signed s = parse(token);
        if (clock.instant().getEpochSecond() >= s.expires()) {
            throw new ApiException(ErrorCode.AUTH_INVALID, "Your sign-in has expired. Sign in again.");
        }
        return Optional.of(s.login());
    }

    @Override
    public Optional<Instant> expiresAt(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        return Optional.of(Instant.ofEpochSecond(parse(token).expires()));
    }

    private record Signed(String login, long expires) {
    }

    /** Checks the signature and reads the token; throws AUTH-INVALID for anything that is not a token we signed. */
    private Signed parse(String token) {
        int dot = token.indexOf('.');
        if (dot < 1) {
            throw invalid();
        }
        byte[] body;
        byte[] sig;
        try {
            body = DEC.decode(token.substring(0, dot));
            sig = DEC.decode(token.substring(dot + 1));
        } catch (IllegalArgumentException e) {
            throw invalid();
        }
        // Only the exact form we issue is accepted (no padding, no spare bits), so one token has one spelling and a
        // signed-out token cannot come back re-spelt.
        if (!ENC.encodeToString(body).equals(token.substring(0, dot)) || !ENC.encodeToString(sig).equals(token.substring(dot + 1))) {
            throw invalid();
        }
        if (!MessageDigest.isEqual(sign(body), sig)) {
            throw invalid();
        }
        String text = new String(body, StandardCharsets.UTF_8);
        int bar = text.lastIndexOf('|');
        if (bar < 1) {
            throw invalid();
        }
        long expires;
        try {
            expires = Long.parseLong(text.substring(bar + 1));
        } catch (NumberFormatException e) {
            throw invalid();
        }
        String head = text.substring(0, bar);
        int first = head.indexOf('|');
        return new Signed(first < 0 ? head : head.substring(0, first), expires);
    }

    private byte[] sign(byte[] body) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(body);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC-SHA256 is not available", e);
        }
    }

    private static ApiException invalid() {
        return new ApiException(ErrorCode.AUTH_INVALID, "The sign-in token was not accepted. Sign in again.");
    }
}
