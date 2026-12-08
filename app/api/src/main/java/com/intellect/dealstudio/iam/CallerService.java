package com.intellect.dealstudio.iam;

import org.springframework.stereotype.Service;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;

/** Turns the login a provider vouches for into a Caller, refusing people who left or are disabled. */
@Service
public class CallerService {

    private final IamDao dao;
    private final AuthProvider auth;

    public CallerService(IamDao dao, AuthProvider auth) {
        this.dao = dao;
        this.auth = auth;
    }

    public Caller fromBearer(String header) {
        String token = header != null && header.regionMatches(true, 0, "Bearer ", 0, 7) ? header.substring(7).trim() : null;
        String login = auth.verify(token)
                .orElseThrow(() -> new ApiException(ErrorCode.AUTH_REQUIRED, "Sign in first."));
        return load(login);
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
