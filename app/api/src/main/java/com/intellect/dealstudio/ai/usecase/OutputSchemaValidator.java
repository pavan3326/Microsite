package com.intellect.dealstudio.ai.usecase;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;

/**
 * Small JSON-Schema subset validator for use-case outputs (AI use-case framework, 11-Dec-2026).
 *
 * Spec v0.2 BR-03 "Validate result schema and source references" and 6.2 SCHEMA_INVALID. No JSON-Schema library
 * is on the classpath and the brief forbids new dependencies, so this supports exactly the keywords the use-case
 * definitions use (and {@link #checkSchema} rejects any other keyword at startup so a definition cannot silently
 * rely on an unsupported one):
 *   type (object|array|string|integer|number|boolean|null, or an array of these), required, properties,
 *   additionalProperties (boolean), items, enum, minItems, maxItems, minLength, maxLength, description, title.
 */
@Component
public class OutputSchemaValidator {

    private static final List<String> SUPPORTED = List.of("type", "required", "properties", "additionalProperties",
            "items", "enum", "minItems", "maxItems", "minLength", "maxLength", "description", "title", "$schema");

    /** Validates a value; returns human-readable errors with JSON paths (empty list = valid). */
    public List<String> validate(JsonNode schema, JsonNode value) {
        List<String> errors = new ArrayList<>();
        check(schema, value, "$", errors);
        return errors;
    }

    /** Startup check of a definition's schema: only supported keywords, sane types. */
    public List<String> checkSchema(JsonNode schema) {
        List<String> errors = new ArrayList<>();
        checkSchemaNode(schema, "$", errors);
        return errors;
    }

    private void checkSchemaNode(JsonNode s, String path, List<String> errors) {
        if (s == null || !s.isObject()) {
            errors.add(path + ": schema must be an object");
            return;
        }
        Iterator<String> names = s.fieldNames();
        while (names.hasNext()) {
            String k = names.next();
            if (!SUPPORTED.contains(k)) errors.add(path + ": unsupported schema keyword '" + k + "'");
        }
        if (s.has("properties")) {
            s.get("properties").fields().forEachRemaining(e -> checkSchemaNode(e.getValue(), path + "." + e.getKey(), errors));
        }
        if (s.has("items")) checkSchemaNode(s.get("items"), path + "[]", errors);
    }

    private void check(JsonNode s, JsonNode v, String path, List<String> errors) {
        if (s == null || !s.isObject()) return;
        if (s.has("type") && !typeMatches(s.get("type"), v)) {
            errors.add(path + ": expected " + s.get("type") + " but was " + kind(v));
            return;
        }
        if (s.has("enum")) {
            boolean ok = false;
            for (JsonNode e : s.get("enum")) {
                if (e.equals(v)) {
                    ok = true;
                    break;
                }
            }
            if (!ok) errors.add(path + ": value " + v + " not in enum " + s.get("enum"));
        }
        if (v != null && v.isTextual()) {
            int len = v.asText().length();
            if (s.has("minLength") && len < s.get("minLength").asInt()) errors.add(path + ": shorter than minLength");
            if (s.has("maxLength") && len > s.get("maxLength").asInt()) errors.add(path + ": longer than maxLength");
        }
        if (v != null && v.isArray()) {
            if (s.has("minItems") && v.size() < s.get("minItems").asInt()) errors.add(path + ": fewer than minItems " + s.get("minItems"));
            if (s.has("maxItems") && v.size() > s.get("maxItems").asInt()) errors.add(path + ": more than maxItems " + s.get("maxItems"));
            if (s.has("items")) {
                for (int i = 0; i < v.size(); i++) check(s.get("items"), v.get(i), path + "[" + i + "]", errors);
            }
        }
        if (v != null && v.isObject()) {
            if (s.has("required")) {
                for (JsonNode r : s.get("required")) {
                    if (!v.has(r.asText())) errors.add(path + ": missing required '" + r.asText() + "'");
                }
            }
            JsonNode props = s.get("properties");
            if (props != null) {
                Iterator<Map.Entry<String, JsonNode>> it = v.fields();
                while (it.hasNext()) {
                    Map.Entry<String, JsonNode> e = it.next();
                    JsonNode ps = props.get(e.getKey());
                    if (ps != null) {
                        check(ps, e.getValue(), path + "." + e.getKey(), errors);
                    } else if (s.has("additionalProperties") && !s.get("additionalProperties").asBoolean(true)) {
                        errors.add(path + ": unexpected property '" + e.getKey() + "'");
                    }
                }
            }
        }
    }

    private static boolean typeMatches(JsonNode type, JsonNode v) {
        if (type.isArray()) {
            for (JsonNode t : type) if (typeMatches(t, v)) return true;
            return false;
        }
        String t = type.asText();
        if (v == null || v.isNull() || v.isMissingNode()) return "null".equals(t);
        return switch (t) {
            case "object" -> v.isObject();
            case "array" -> v.isArray();
            case "string" -> v.isTextual();
            case "integer" -> v.isIntegralNumber();
            case "number" -> v.isNumber();
            case "boolean" -> v.isBoolean();
            case "null" -> false;
            default -> false;
        };
    }

    private static String kind(JsonNode v) {
        if (v == null || v.isNull() || v.isMissingNode()) return "null";
        return v.getNodeType().name().toLowerCase();
    }
}
