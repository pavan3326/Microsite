package com.intellect.dealstudio.ai.usecase.provider;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.MaskingPolicy;

/**
 * Chooses the provider for one use case (AI use-case framework, 11-Dec-2026).
 *
 * Config: {@code dealstudio.ai.usecases.<CODE>.provider} = AUTO (default) | OPENAI | PURPLE_FABRIC | FIXTURE | any
 * other registered provider code. Rules, from spec v0.2 6.4 "Fallback":
 *   1. AUTO picks OPENAI when it is configured, else FIXTURE.
 *   2. A NOT_CONFIGURED provider falls back to the INTERNAL fixture only - never to another external provider
 *      ("a runtime may fall back only to a preapproved provider for the same data class").
 *   3. maskingPolicy NOT_ALLOWED never reaches an external provider: routed to the fixture, reason POLICY_BLOCK
 *      ("do not automatically send restricted inputs externally").
 * The reason is persisted on the context pack and run so the route is auditable.
 */
@Component
public class ProviderRouter {

    private final Map<String, UseCaseModelProvider> providers = new LinkedHashMap<>();
    private final Environment env;

    public ProviderRouter(List<UseCaseModelProvider> beans, Environment env) {
        for (UseCaseModelProvider p : beans) {
            if (providers.put(p.code(), p) != null) {
                throw new IllegalStateException("Two UseCaseModelProvider beans share code " + p.code());
            }
        }
        if (!providers.containsKey(FixtureUseCaseProvider.CODE)) {
            throw new IllegalStateException("The FIXTURE use-case provider must be registered.");
        }
        this.env = env;
    }

    public record Route(UseCaseModelProvider provider, String configured, String reason) {}

    public String configuredFor(String useCaseCode) {
        return env.getProperty("dealstudio.ai.usecases." + useCaseCode + ".provider", "AUTO").trim().toUpperCase(Locale.ROOT);
    }

    public Route route(UseCaseDefinition def) {
        String configured = configuredFor(def.code());
        UseCaseModelProvider fixture = providers.get(FixtureUseCaseProvider.CODE);
        UseCaseModelProvider chosen;
        String reason;
        if ("AUTO".equals(configured)) {
            UseCaseModelProvider live = providers.get(OpenAiCompatibleUseCaseProvider.CODE);
            if (live != null && live.availability() == UseCaseModelProvider.Availability.AVAILABLE) {
                chosen = live;
                reason = "AUTO: live OpenAI-compatible provider configured.";
            } else {
                chosen = fixture;
                reason = "AUTO: no live provider configured; internal deterministic fixture used.";
            }
        } else {
            UseCaseModelProvider p = providers.get(configured);
            if (p == null) {
                chosen = fixture;
                reason = "Configured provider " + configured + " is not registered; internal deterministic fixture used.";
            } else if (p.availability() != UseCaseModelProvider.Availability.AVAILABLE) {
                chosen = fixture;
                reason = configured + " NOT_CONFIGURED; fell back to internal deterministic fixture (no external fallback).";
            } else {
                chosen = p;
                reason = "Configured provider " + configured + ".";
            }
        }
        if (def.maskingPolicy() == MaskingPolicy.NOT_ALLOWED && chosen.external()) {
            reason = "POLICY_BLOCK: maskingPolicy NOT_ALLOWED - " + chosen.code()
                    + " is external, so the request stayed internal (deterministic fixture).";
            chosen = fixture;
        }
        return new Route(chosen, configured, reason);
    }

    public Map<String, UseCaseModelProvider> providers() {
        return Map.copyOf(providers);
    }
}
