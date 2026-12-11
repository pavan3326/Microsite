package com.intellect.dealstudio.ai;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Configurable live OpenAI-compatible HTTP LLM provider (AI-01 / INT-01).
 *
 * Activated automatically when `DEALSTUDIO_AI_API_KEY` (or `dealstudio.ai.api-key`) is configured.
 * When unconfigured, delegates transparently to {@link DeterministicFixtureModelProvider} and
 * reports `isLiveModelConfigured() == false` and `fixtureMode == true` — never masquerading
 * fixture responses as live LLM output.
 */
@Component
@Primary
public class HttpLlmModelProvider implements AiModelProvider {

    private static final Logger log = LoggerFactory.getLogger(HttpLlmModelProvider.class);

    private final DeterministicFixtureModelProvider fallback;
    private final ObjectMapper json;
    private final HttpClient http;
    private final String apiKey;
    private final String baseUrl;
    private final String model;

    public HttpLlmModelProvider(
            DeterministicFixtureModelProvider fallback,
            ObjectMapper json,
            @Value("${dealstudio.ai.api-key:${DEALSTUDIO_AI_API_KEY:}}") String apiKey,
            @Value("${dealstudio.ai.base-url:${DEALSTUDIO_AI_BASE_URL:https://api.openai.com/v1}}") String baseUrl,
            @Value("${dealstudio.ai.model:${DEALSTUDIO_AI_MODEL:gpt-5-mini}}") String model) {
        this.fallback = fallback;
        this.json = json;
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.baseUrl = (baseUrl == null || baseUrl.isBlank()) ? "https://api.openai.com/v1" : baseUrl.trim().replaceAll("/+$", "");
        this.model = (model == null || model.isBlank()) ? "gpt-5-mini" : model.trim();
        this.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    }

    @Override
    public String providerCode() {
        return isLiveModelConfigured() ? "LIVE_HTTP_LLM" : fallback.providerCode();
    }

    @Override
    public boolean isLiveModelConfigured() {
        return !apiKey.isBlank();
    }

    @Override
    public ModelSynthesisResult synthesise(TaskTier tier, String agentCode, String promptSummary, Map<String, Object> context) {
        if (!isLiveModelConfigured()) {
            return fallback.synthesise(tier, agentCode, promptSummary, context);
        }
        try {
            String payload = json.writeValueAsString(Map.of(
                    "model", model,
                    "messages", List.of(
                            Map.of("role", "system", "content",
                                    "You are Intellect eMACH.ai Deal Studio agent " + agentCode
                                            + ". Respond concisely with factual, grounded enterprise banking insights only. Never invent claims."),
                            Map.of("role", "user", "content", promptSummary + "\nContext: " + json.writeValueAsString(context)))));
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/chat/completions"))
                    .timeout(Duration.ofSeconds(20))
                    .header("Authorization", "Bearer " + apiKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(payload))
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                JsonNode root = json.readTree(resp.body());
                String content = root.path("choices").path(0).path("message").path("content").asText("");
                int tokens = root.path("usage").path("total_tokens").asInt(0);
                int units = Math.max(1, (tokens + 999) / 1000);
                if (!content.isBlank()) {
                    return new ModelSynthesisResult("LIVE_HTTP_LLM", model, tier, false, units, content.trim());
                }
            } else {
                log.warn("Live LLM provider returned HTTP {} for agent {}; falling back transparently to fixture.", resp.statusCode(), agentCode);
            }
        } catch (Exception e) {
            log.warn("Live LLM call failed for agent {} ({}); falling back transparently to fixture.", agentCode, e.getMessage());
        }
        return fallback.synthesise(tier, agentCode, promptSummary, context);
    }
}
