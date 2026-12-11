package com.intellect.dealstudio.room;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * The room's own tokens. Guests are never in the company directory, so whatever signs staff in (demo or single sign-on)
 * does not sign guests in: the room issues opaque tokens and keeps only their SHA-256.
 *
 * - A session token is 32 random bytes.
 * - An invite token is an HMAC of the link's id under the room's key, so a retried invite (same Idempotency-Key) can
 *   answer the same link again without the link ever being stored. With no key configured a fresh key is made at each
 *   start: links then end with the process, which suits a local demo and nothing else.
 */
@Component
public class GuestTokens {

    private static final Base64.Encoder ENC = Base64.getUrlEncoder().withoutPadding();
    private static final SecureRandom RANDOM = new SecureRandom();

    private final byte[] key;

    public GuestTokens(@Value("${dealstudio.room.link-secret:}") String secret) {
        if (secret == null || secret.isBlank()) {
            this.key = new byte[32];
            RANDOM.nextBytes(this.key);
        } else {
            this.key = secret.getBytes(StandardCharsets.UTF_8);
        }
    }

    public String newSessionToken() {
        byte[] b = new byte[32];
        RANDOM.nextBytes(b);
        return ENC.encodeToString(b);
    }

    public String inviteToken(long inviteId) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return ENC.encodeToString(mac.doFinal(("invite:" + inviteId).getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC-SHA256 is not available", e);
        }
    }

    public static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static String bearer(String header) {
        return header != null && header.regionMatches(true, 0, "Bearer ", 0, 7) ? header.substring(7).trim() : null;
    }
}
