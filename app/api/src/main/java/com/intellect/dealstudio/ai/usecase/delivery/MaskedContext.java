package com.intellect.dealstudio.ai.usecase.delivery;

import java.util.ArrayList;
import java.util.List;

import com.fasterxml.jackson.databind.JsonNode;

/**
 * Read helper over the masked context a fixture strategy receives ({"items":[{key, source, locator, data}]}).
 * Branch feat/ai-usecases-delivery, 12-Dec-2026. A fixture sees exactly what a live model would see.
 */
public final class MaskedContext {

    private final JsonNode root;

    public MaskedContext(JsonNode root) {
        this.root = root;
    }

    public List<JsonNode> from(String source) {
        List<JsonNode> out = new ArrayList<>();
        for (JsonNode i : root.path("items")) if (source.equals(i.path("source").asText())) out.add(i);
        return out;
    }

    public JsonNode first(String source) {
        List<JsonNode> l = from(source);
        return l.isEmpty() ? null : l.get(0);
    }

    public static String key(JsonNode item) {
        return item.path("key").asText();
    }

    public static String text(JsonNode item, String field) {
        JsonNode v = item.path("data").path(field);
        return v.isMissingNode() || v.isNull() ? "" : v.asText("");
    }
}
