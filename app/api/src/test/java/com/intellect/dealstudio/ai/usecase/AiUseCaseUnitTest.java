package com.intellect.dealstudio.ai.usecase;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.Budget;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.MaskingPolicy;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ReviewPolicy;
import com.intellect.dealstudio.ai.usecase.provider.FixtureUseCaseProvider;
import com.intellect.dealstudio.ai.usecase.provider.OpenAiCompatibleUseCaseProvider;
import com.intellect.dealstudio.ai.usecase.provider.ProviderRouter;
import com.intellect.dealstudio.ai.usecase.provider.PurpleFabricUseCaseProvider;

/**
 * Plain unit tests of the AI use-case framework (12-Dec-2026), no Spring context, no network, no database:
 *  - provider routing per use case (spec v0.2 6.4 "Fallback"): PURPLE_FABRIC reports NOT_CONFIGURED and falls back
 *    to the internal fixture with the reason recorded; AUTO without a key is the fixture; NOT_ALLOWED never routes
 *    to an external provider;
 *  - masking (BR-08): the map round-trips, regex catches unknown e-mails / phones, and a short dictionary term can
 *    never corrupt a token that is already in place.
 */
class AiUseCaseUnitTest {

    private final ObjectMapper json = new ObjectMapper();

    private UseCaseDefinition def(MaskingPolicy policy) {
        JsonNode schema = json.createObjectNode().put("type", "object");
        return new UseCaseDefinition("A07", "1.0.0", "RFP_EXTRACTION", "t", "spec", "p", "instr",
                List.of(new ContextSourceSpec("RFP_ROWS", 10, true, java.util.Map.of())), schema, List.of(),
                "EXTRACTION", policy, new Budget(1000, 1000, 2), new ReviewPolicy(true, "queue"));
    }

    private ProviderRouter router(MockEnvironment env, String apiKey) {
        return new ProviderRouter(List.of(
                new FixtureUseCaseProvider(List.of(), json),
                new OpenAiCompatibleUseCaseProvider(json, apiKey, "https://example.invalid/v1", "m", "max_completion_tokens"),
                new PurpleFabricUseCaseProvider()), env);
    }

    @Test
    void purpleFabricIsSelectablePerUseCaseButFallsBackToTheFixtureWhileNotConfigured() {
        MockEnvironment env = new MockEnvironment().withProperty("dealstudio.ai.usecases.A07.provider", "purple_fabric");
        ProviderRouter.Route r = router(env, "").route(def(MaskingPolicy.MASK));
        assertThat(r.configured()).isEqualTo("PURPLE_FABRIC");
        assertThat(r.provider().code()).isEqualTo("FIXTURE");
        assertThat(r.provider().mode()).isEqualTo(ExecutionMode.DETERMINISTIC_FIXTURE);
        assertThat(r.reason()).contains("PURPLE_FABRIC NOT_CONFIGURED");
    }

    @Test
    void autoWithoutAKeyUsesTheFixtureAndWithAKeyUsesTheLiveProvider() {
        assertThat(router(new MockEnvironment(), "").route(def(MaskingPolicy.MASK)).provider().code()).isEqualTo("FIXTURE");
        // A key only changes the ROUTE; nothing is called here.
        ProviderRouter.Route live = router(new MockEnvironment(), "sk-test-not-real").route(def(MaskingPolicy.MASK));
        assertThat(live.provider().code()).isEqualTo("OPENAI");
        assertThat(live.provider().mode()).isEqualTo(ExecutionMode.LIVE_MODEL);
    }

    @Test
    void notAllowedIsRoutedInternallyEvenWhenALiveProviderIsConfigured() {
        ProviderRouter.Route r = router(new MockEnvironment(), "sk-test-not-real").route(def(MaskingPolicy.NOT_ALLOWED));
        assertThat(r.provider().external()).isFalse();
        assertThat(r.provider().code()).isEqualTo("FIXTURE");
        assertThat(r.reason()).startsWith("POLICY_BLOCK");
    }

    @Test
    void maskingRoundTripsAndCatchesUnknownEmailsAndPhones() {
        Masker.Session s = new Masker.Session();
        s.addTerm("ORG", "Ashcombe & Hale");
        s.addPerson("Jonathan Reeve");
        String original = "Ashcombe & Hale contact Jonathan Reeve (other.person@elsewhere.example, +62 21 555 0199); "
                + "ask Reeve. Account 123456789012.";
        String masked = s.mask(original);
        assertThat(masked).doesNotContain("Ashcombe").doesNotContain("Reeve").doesNotContain("elsewhere.example")
                .doesNotContain("555 0199").doesNotContain("123456789012");
        assertThat(s.unmask(masked)).isEqualTo(original);
    }

    @Test
    void aShortDictionaryTermNeverCorruptsATokenAlreadyInPlace() {
        Masker.Session s = new Masker.Session();
        s.addTerm("ORG", "Northwind Bank");
        // Aliases that equal token kinds: before the 12-Dec fix "Org" matched inside "[[ORG_1]]".
        s.addTerm("ORG", "Org");
        s.addPerson("Ana Email");
        String original = "Northwind Bank requires it; Org and Email sign off.";
        String masked = s.mask(original);
        assertThat(masked).contains("[[ORG_1]]").doesNotContain("Northwind");
        assertThat(Masker.TOKEN.matcher(masked).results().count()).isGreaterThanOrEqualTo(3);
        assertThat(s.unmask(masked)).isEqualTo(original);
    }
}
