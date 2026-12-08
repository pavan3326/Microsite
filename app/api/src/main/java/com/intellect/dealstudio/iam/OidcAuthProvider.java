package com.intellect.dealstudio.iam;

import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;

/**
 * Single sign-on through the company directory. Not connected yet: it refuses every request, loudly, so nobody
 * mistakes a misconfigured server for an open one. Replace the body when the identity provider is agreed.
 */
public class OidcAuthProvider implements AuthProvider {

    private static final Logger LOG = LoggerFactory.getLogger(OidcAuthProvider.class);
    private static final String WHY = "Single sign-on is not connected yet. Every request is refused.";

    public OidcAuthProvider() {
        LOG.error("dealstudio.auth.mode=oidc: {} Use mode=demo until it is built.", WHY);
    }

    @Override
    public String mode() {
        return "oidc (not connected)";
    }

    @Override
    public Optional<String> verify(String bearerToken) {
        throw new ApiException(ErrorCode.AUTH_NOT_CONFIGURED, WHY);
    }

    @Override
    public String issueDemoToken(String login) {
        throw new ApiException(ErrorCode.DEMO_SIGN_IN_OFF, "Demo sign-in is off on this server.");
    }
}
