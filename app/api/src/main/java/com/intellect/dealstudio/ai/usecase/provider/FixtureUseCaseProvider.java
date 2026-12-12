package com.intellect.dealstudio.ai.usecase.provider;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.ai.usecase.ExecutionMode;
import com.intellect.dealstudio.ai.usecase.context.ContextAssembler;

/**
 * FIXTURE provider: internal, deterministic, computed from the context pack by the use case's
 * {@link FixtureStrategy} (AI use-case framework, 11-Dec-2026). Always AVAILABLE; never leaves the platform.
 * Every output it produces is labelled {@link ExecutionMode#DETERMINISTIC_FIXTURE}.
 */
@Component
public class FixtureUseCaseProvider implements UseCaseModelProvider {

    public static final String CODE = "FIXTURE";

    private final Map<String, FixtureStrategy> strategies = new HashMap<>();
    private final ObjectMapper json;

    public FixtureUseCaseProvider(List<FixtureStrategy> beans, ObjectMapper json) {
        for (FixtureStrategy s : beans) {
            if (strategies.put(s.useCaseCode(), s) != null) {
                throw new IllegalStateException("Two FixtureStrategy beans for use case " + s.useCaseCode());
            }
        }
        this.json = json;
    }

    public Set<String> strategyCodes() {
        return strategies.keySet();
    }

    @Override
    public String code() {
        return CODE;
    }

    @Override
    public boolean external() {
        return false;
    }

    @Override
    public Availability availability() {
        return Availability.AVAILABLE;
    }

    @Override
    public ExecutionMode mode() {
        return ExecutionMode.DETERMINISTIC_FIXTURE;
    }

    @Override
    public ProviderResponse generate(ProviderRequest request) {
        FixtureStrategy s = strategies.get(request.definition().code());
        if (s == null) {
            throw new ProviderException("NOT_CONFIGURED", "No fixture strategy for use case " + request.definition().code());
        }
        JsonNode out = s.generate(request.definition(), request.maskedContext());
        String text;
        try {
            text = json.writeValueAsString(out);
        } catch (Exception e) {
            throw new ProviderException("FIXTURE_ERROR", "Fixture output not serialisable: " + e.getMessage());
        }
        return new ProviderResponse(text, "fixture-" + request.definition().code().toLowerCase() + "-v" + request.definition().version(),
                ExecutionMode.DETERMINISTIC_FIXTURE,
                ContextAssembler.estimateTokens(request.userPrompt()), ContextAssembler.estimateTokens(text));
    }
}
