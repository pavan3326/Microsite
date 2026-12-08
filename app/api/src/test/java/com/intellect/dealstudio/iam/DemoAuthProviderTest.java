package com.intellect.dealstudio.iam;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;

import com.intellect.dealstudio.common.ApiException;

class DemoAuthProviderTest {

    final Clock now = Clock.fixed(Instant.parse("2027-01-11T09:00:00Z"), ZoneOffset.UTC);

    @Test
    void signedTokenNamesTheDemoPerson() {
        DemoAuthProvider p = new DemoAuthProvider("test-secret", Duration.ofHours(1), now);
        assertThat(p.verify(p.issueDemoToken("asha.rao"))).contains("asha.rao");
        assertThat(p.verify(null)).isEmpty();
    }

    @Test
    void tamperedOrForeignTokensAreRefused() {
        DemoAuthProvider p = new DemoAuthProvider("test-secret", Duration.ofHours(1), now);
        String t = p.issueDemoToken("asha.rao");
        String forged = java.util.Base64.getUrlEncoder().withoutPadding()
                .encodeToString("casey.morgan|9999999999".getBytes()) + t.substring(t.indexOf('.'));
        assertThatThrownBy(() -> p.verify(forged)).isInstanceOf(ApiException.class);
        DemoAuthProvider other = new DemoAuthProvider("another-secret", Duration.ofHours(1), now);
        assertThatThrownBy(() -> other.verify(t)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> p.verify("not-a-token")).isInstanceOf(ApiException.class);
    }

    @Test
    void twoSignInsInTheSameSecondAreTwoTokensAndCarryTheirExpiry() {
        DemoAuthProvider p = new DemoAuthProvider("test-secret", Duration.ofHours(1), now);
        String a = p.issueDemoToken("asha.rao");
        String b = p.issueDemoToken("asha.rao");
        assertThat(a).isNotEqualTo(b);
        assertThat(p.verify(b)).contains("asha.rao");
        assertThat(p.expiresAt(a)).contains(now.instant().plus(Duration.ofHours(1)));
    }

    @Test
    void aTokenHasOneSpellingSoASignedOutTokenCannotComeBackPadded() {
        DemoAuthProvider p = new DemoAuthProvider("test-secret", Duration.ofHours(1), now);
        String t = p.issueDemoToken("asha.rao");
        assertThatThrownBy(() -> p.verify(t + "=")).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> p.verify(t.replace(".", "=."))).isInstanceOf(ApiException.class);
    }

    @Test
    void expiredTokenIsRefused() {
        String t = new DemoAuthProvider("s", Duration.ofHours(1), now).issueDemoToken("asha.rao");
        DemoAuthProvider later = new DemoAuthProvider("s", Duration.ofHours(1), Clock.offset(now, Duration.ofHours(2)));
        assertThatThrownBy(() -> later.verify(t)).isInstanceOf(ApiException.class).hasMessageContaining("expired");
    }

    @Test
    void oidcRefusesLoudly() {
        assertThatThrownBy(() -> new OidcAuthProvider().verify("x"))
                .isInstanceOf(ApiException.class).hasMessageContaining("not connected");
    }
}
