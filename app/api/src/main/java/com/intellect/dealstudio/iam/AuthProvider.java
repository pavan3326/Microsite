package com.intellect.dealstudio.iam;

import java.util.Optional;

/**
 * The seam to whoever proves identity. The demo provider signs its own tokens; single sign-on replaces it later
 * without any change to the services, which only ever see the login the provider vouches for.
 */
public interface AuthProvider {

    /** The provider's name, shown on the health page. */
    String mode();

    /**
     * Returns the login a bearer token proves, or empty when there is no token. Throws an ApiException with
     * AUTH-INVALID when a token is present but not accepted.
     */
    Optional<String> verify(String bearerToken);

    /** Signs in a named demo person. Providers other than the demo one refuse. */
    String issueDemoToken(String login);
}
