package com.intellect.dealstudio.iam;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.intellect.dealstudio.audit.AuditService;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;

/** Turns the login a provider vouches for into a Caller, refusing people who left or are disabled. */
@Service
public class CallerService {

    /** A sign-out whose token expiry the provider cannot tell is kept, never purged: the token must stay refused. */
    static final Instant KEPT_FOR_GOOD = Instant.parse("2100-01-01T00:00:00Z");

    private final IamDao dao;
    private final AuthProvider auth;
    private final AuditService audit;
    private final Clock clock;

    public CallerService(IamDao dao, AuthProvider auth, AuditService audit, Clock clock) {
        this.dao = dao;
        this.auth = auth;
        this.audit = audit;
        this.clock = clock;
    }

    public Caller fromBearer(String header) {
        String token = bearer(header);
        String login = auth.verify(token)
                .orElseThrow(() -> new ApiException(ErrorCode.AUTH_REQUIRED, "Sign in first."));
        if (dao.signedOut(sha256(token))) {
            throw new ApiException(ErrorCode.AUTH_INVALID, "You signed out. Sign in again.");
        }
        return load(login);
    }

    /**
     * Ends the session the token belongs to: from now on the token is refused, even though it has not expired.
     * The caller was already checked with this token, so it is a live session of theirs. Audited.
     */
    @Transactional
    public void signOut(Caller c, String header) {
        String token = bearer(header);
        if (token == null || token.isEmpty()) {
            throw new ApiException(ErrorCode.AUTH_REQUIRED, "Sign in first.");
        }
        Instant now = clock.instant();
        Instant expires = auth.expiresAt(token).orElse(KEPT_FOR_GOOD);
        dao.purgeSignOuts(now);
        if (dao.recordSignOut(sha256(token), c.login(), expires) == 1) {
            audit.record(new AuditService.Entry(c.login(), "session.signed_out", "SESSION", c.login(), null, null, null,
                    Map.of("mode", auth.mode())));
        }
    }

    private static String bearer(String header) {
        return header != null && header.regionMatches(true, 0, "Bearer ", 0, 7) ? header.substring(7).trim() : null;
    }

    static String sha256(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public Caller load(String login) {
        IamDao.UserRow u = dao.findUser(login)
                .filter(r -> "ACTIVE".equals(r.status()))
                .orElseThrow(() -> new ApiException(ErrorCode.AUTH_INVALID, "This sign-in no longer has access."));
        if ("demo".equals(auth.mode()) && !"DEMO".equals(u.source())) {
            throw new ApiException(ErrorCode.AUTH_INVALID, "Demo sign-in is for demo people only.");
        }
        return new Caller(u.userId(), u.login(), u.displayName(), u.jobTitle(), dao.activeGrants(u.userId()));
    }

    /**
     * Demo sign-in. Checks the mode before looking anyone up, and gives one refusal for every reason (unknown,
     * not a demo person, disabled), so the endpoint does not tell anyone which logins exist.
     */
    public String signInDemo(String login) {
        if (!"demo".equals(auth.mode())) {
            throw new ApiException(ErrorCode.DEMO_SIGN_IN_OFF, "Demo sign-in is off on this server.");
        }
        boolean ok = dao.findUser(login)
                .filter(u -> "ACTIVE".equals(u.status()) && "DEMO".equals(u.source()))
                .isPresent();
        if (!ok) {
            throw new ApiException(ErrorCode.AUTH_INVALID, "That demo person cannot sign in.");
        }
        return auth.issueDemoToken(login);
    }
}
