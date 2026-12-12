package com.intellect.dealstudio.ai.usecase.provider;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.ai.usecase.ExecutionMode;

/**
 * OPENAI provider: OpenAI-compatible chat completions with JSON response format (AI use-case framework,
 * 11-Dec-2026).
 *
 * Reuses the SAME configuration as the legacy {@code HttpLlmModelProvider} ({@code dealstudio.ai.api-key /
 * base-url / model}, or DEALSTUDIO_AI_*), so one key switches both paths on. Differences from the legacy path,
 * per spec v0.2 6.3: the use case's own system prompt (not one generic prompt), {@code response_format:
 * json_object}, a max-output-token cap from the definition's budget, and NO silent fallback - a failure is
 * thrown as {@link ProviderException} and the runner records it (spec 6.4 "avoid silent fallback").
 * Unconfigured (no key) => NOT_CONFIGURED and the router routes to the fixture with the reason recorded.
 * The key is read server-side only and never logged.
 */
@Component
public class OpenAiCompatibleUseCaseProvider implements UseCaseModelProvider {

    public static final String CODE = "OPENAI";

    private final ObjectMapper json;
    private final HttpClient http;
    private final String apiKey;
    private final String baseUrl;
    private final String model;
    private final String maxTokensField;

    public OpenAiCompatibleUseCaseProvider(
            ObjectMapper json,
            @Value("${dealstudio.ai.api-key:${DEALSTUDIO_AI_API_KEY:}}") String apiKey,
            @Value("${dealstudio.ai.base-url:${DEALSTUDIO_AI_BASE_URL:https://api.openai.com/v1}}") String baseUrl,
            @Value("${dealstudio.ai.model:${DEALSTUDIO_AI_MODEL:gpt-5-mini}}") String model,
            @Value("${dealstudio.ai.max-tokens-field:max_completion_tokens}") String maxTokensField) {
        this.json = json;
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.baseUrl = (baseUrl == null || baseUrl.isBlank()) ? "https://api.openai.com/v1" : baseUrl.trim().replaceAll("/+$", "");
        this.model = (model == null || model.isBlank()) ? "gpt-5-mini" : model.trim();
        this.maxTokensField = (maxTokensField == null || maxTokensField.isBlank()) ? "max_completion_tokens" : maxTokensField.trim();
        this.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    }

    @Override
    public String code() {
        return CODE;
    }

    @Override
    public boolean external() {
        return true;
    }

    @Override
    public Availability availability() {
        return apiKey.isBlank() ? Availability.NOT_CONFIGURED : Availability.AVAILABLE;
    }

    @Override
    public ExecutionMode mode() {
        return ExecutionMode.LIVE_MODEL;
    }

    @Override
    public ProviderResponse generate(ProviderRequest request) {
        if (apiKey.isBlank()) {
            throw new ProviderException("NOT_CONFIGURED", "OpenAI-compatible provider has no API key configured.");
        }
        String user = request.previousErrors() == null ? request.userPrompt()
                : request.userPrompt() + "\n\nYour previous answer failed validation: " + request.previousErrors()
                        + "\nReturn corrected JSON only.";
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("messages", List.of(
                Map.of("role", "system", "content", request.systemPrompt()),
                Map.of("role", "user", "content", user)));
        body.put("response_format", Map.of("type", "json_object"));
        body.put(maxTokensField, request.maxOutputTokens());
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/chat/completions"))
                    .timeout(Duration.ofSeconds(60))
                    .header("Authorization", "Bearer " + apiKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() == 429) throw new ProviderException("RATE_LIMIT", "Provider rate limit (HTTP 429).");
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                throw new ProviderException("PROVIDER_ERROR", "Provider returned HTTP " + resp.statusCode() + ".");
            }
            JsonNode root = json.readTree(resp.body());
            String content = root.path("choices").path(0).path("message").path("content").asText("");
            int in = root.path("usage").path("prompt_tokens").asInt(0);
            int out = root.path("usage").path("completion_tokens").asInt(0);
            return new ProviderResponse(content.trim(), model, ExecutionMode.LIVE_MODEL, in, out);
        } catch (ProviderException e) {
            throw e;
        } catch (java.net.http.HttpTimeoutException e) {
            throw new ProviderException("TIMEOUT", "Provider call timed out.");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ProviderException("TIMEOUT", "Provider call interrupted.");
        } catch (Exception e) {
            throw new ProviderException("PROVIDER_ERROR", "Provider call failed: " + e.getClass().getSimpleName());
        }
    }
}
