package com.intellect.dealstudio.ai.usecase;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.Budget;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.MaskingPolicy;
import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ReviewPolicy;
import com.intellect.dealstudio.ai.usecase.context.ContextAssembler;
import com.intellect.dealstudio.ai.usecase.provider.FixtureUseCaseProvider;

/**
 * Loads and validates every use-case definition at startup; fails fast on a bad one (AI use-case framework,
 * 11-Dec-2026).
 *
 * Spec v0.2 6.3 "Registry: store capability_id, capability_version, ... output_schema_ref, prompt_version, ...
 * data_classification, model_policy, max_steps, cost_limit, ... owner and enabled flag." Definitions are files
 * {@code classpath*:ai/usecases/<CODE>.json}. Startup refuses (IllegalStateException => the context does not
 * start) when a definition:
 *   - is not valid JSON, or its file name is not {@code <code>.json};
 *   - misses code / version / jobType / title / specRef / instructions / contextRecipe / outputSchema;
 *   - duplicates another definition's code or jobType;
 *   - names a context source with no {@link com.intellect.dealstudio.ai.usecase.context.ContextSource} bean,
 *     or a non-positive limit;
 *   - has an outputSchema that is not an object schema or uses an unsupported keyword;
 *   - has an unknown maskingPolicy / modelTier, or a budget below 1;
 *   - has no {@link OutputHandler} bean or no {@link com.intellect.dealstudio.ai.usecase.provider.FixtureStrategy}.
 */
@Component
public class UseCaseRegistry {

    private static final Logger log = LoggerFactory.getLogger(UseCaseRegistry.class);
    public static final String LOCATION = "classpath*:ai/usecases/*.json";
    private static final Set<String> TIERS = Set.of("PARSER", "EXTRACTION", "SYNTHESIS");

    private final Map<String, UseCaseDefinition> byCode = new TreeMap<>();
    private final Map<String, UseCaseDefinition> byJobType = new LinkedHashMap<>();
    private final ObjectMapper json;
    private final ContextAssembler assembler;
    private final OutputSchemaValidator schemaValidator;
    private final Set<String> handlerCodes;
    private final Set<String> fixtureCodes;

    public UseCaseRegistry(ObjectMapper json, ContextAssembler assembler, OutputSchemaValidator schemaValidator,
                           List<OutputHandler> handlers, FixtureUseCaseProvider fixture) {
        this.json = json;
        this.assembler = assembler;
        this.schemaValidator = schemaValidator;
        this.handlerCodes = handlers.stream().map(OutputHandler::useCaseCode).collect(Collectors.toSet());
        this.fixtureCodes = fixture.strategyCodes();
        load();
    }

    private void load() {
        Resource[] files;
        try {
            files = new PathMatchingResourcePatternResolver().getResources(LOCATION);
        } catch (Exception e) {
            throw new IllegalStateException("Cannot list AI use-case definitions at " + LOCATION, e);
        }
        List<String> problems = new ArrayList<>();
        for (Resource r : files) {
            String name = r.getFilename() == null ? "?" : r.getFilename();
            try (InputStream in = r.getInputStream()) {
                UseCaseDefinition def = parse(json.readTree(in), name);
                if (byCode.containsKey(def.code())) {
                    problems.add(name + ": duplicate use-case code " + def.code());
                    continue;
                }
                if (byJobType.containsKey(def.jobType())) {
                    problems.add(name + ": jobType " + def.jobType() + " already served by " + byJobType.get(def.jobType()).code());
                    continue;
                }
                byCode.put(def.code(), def);
                byJobType.put(def.jobType(), def);
            } catch (InvalidDefinitionException e) {
                problems.add(e.getMessage());
            } catch (Exception e) {
                problems.add(name + ": unreadable (" + e.getMessage() + ")");
            }
        }
        if (!problems.isEmpty()) {
            throw new IllegalStateException("Invalid AI use-case definition(s): " + String.join("; ", problems));
        }
        log.info("AI use-case registry loaded {} definition(s): {}", byCode.size(), byCode.keySet());
    }

    /** Parses and validates one definition. Public so tests can prove a bad definition is refused. */
    public UseCaseDefinition parse(JsonNode n, String fileName) {
        List<String> errs = new ArrayList<>();
        String code = text(n, "code", errs);
        String prefix = fileName + (code == null ? "" : " (" + code + ")") + ": ";
        if (code != null && !code.matches("[A-Z0-9_]{2,20}")) errs.add("code must match [A-Z0-9_]{2,20}");
        if (code != null && fileName != null && !fileName.equals(code + ".json")) errs.add("file must be named " + code + ".json");
        String version = text(n, "version", errs);
        String jobType = text(n, "jobType", errs);
        String title = text(n, "title", errs);
        String specRef = text(n, "specRef", errs);
        String purpose = n.path("purpose").asText("");
        String instructions = text(n, "instructions", errs);

        List<ContextSourceSpec> recipe = new ArrayList<>();
        JsonNode r = n.get("contextRecipe");
        if (r == null || !r.isArray() || r.isEmpty()) {
            errs.add("contextRecipe must be a non-empty array");
        } else {
            for (JsonNode s : r) {
                String src = s.path("source").asText("");
                int limit = s.path("limit").asInt(0);
                if (!assembler.hasSource(src)) errs.add("unknown context source '" + src + "' (registered: " + assembler.sourceCodes() + ")");
                if (limit < 1) errs.add("context source " + src + " needs limit >= 1");
                Map<String, Object> filters = s.has("filters") ? json.convertValue(s.get("filters"), Map.class) : Map.of();
                recipe.add(new ContextSourceSpec(src, limit, s.path("required").asBoolean(false), filters));
            }
        }

        JsonNode schema = n.get("outputSchema");
        if (schema == null || !schema.isObject() || !"object".equals(schema.path("type").asText())) {
            errs.add("outputSchema must be a JSON Schema with type object");
        } else {
            schemaValidator.checkSchema(schema).forEach(e -> errs.add("outputSchema " + e));
        }

        List<JsonNode> examples = new ArrayList<>();
        if (n.has("examples") && n.get("examples").isArray()) n.get("examples").forEach(examples::add);

        String tier = n.path("modelTier").asText("").toUpperCase(Locale.ROOT);
        if (!TIERS.contains(tier)) errs.add("modelTier must be one of " + TIERS);

        MaskingPolicy masking = null;
        try {
            masking = MaskingPolicy.valueOf(n.path("maskingPolicy").asText(""));
        } catch (IllegalArgumentException e) {
            errs.add("maskingPolicy must be NONE, MASK or NOT_ALLOWED");
        }

        JsonNode b = n.path("budget");
        Budget budget = new Budget(b.path("maxInputTokens").asInt(0), b.path("maxOutputTokens").asInt(0), b.path("maxCallsPerJob").asInt(0));
        if (budget.maxInputTokens() < 1 || budget.maxOutputTokens() < 1 || budget.maxCallsPerJob() < 1) {
            errs.add("budget.maxInputTokens, maxOutputTokens and maxCallsPerJob must all be >= 1");
        }

        JsonNode rp = n.path("reviewPolicy");
        if (!rp.has("humanReviewRequired") || rp.path("landsIn").asText("").isBlank()) {
            errs.add("reviewPolicy needs humanReviewRequired and landsIn");
        }
        ReviewPolicy review = new ReviewPolicy(rp.path("humanReviewRequired").asBoolean(true), rp.path("landsIn").asText(""));

        if (code != null && !handlerCodes.contains(code)) errs.add("no OutputHandler bean for " + code);
        if (code != null && !fixtureCodes.contains(code)) errs.add("no FixtureStrategy bean for " + code);

        if (!errs.isEmpty()) throw new InvalidDefinitionException(prefix + String.join(", ", errs));
        return new UseCaseDefinition(code, version, jobType, title, specRef, purpose, instructions, List.copyOf(recipe),
                schema, List.copyOf(examples), tier, masking, budget, review);
    }

    private static String text(JsonNode n, String field, List<String> errs) {
        String v = n.path(field).asText("").trim();
        if (v.isEmpty()) {
            errs.add("missing " + field);
            return null;
        }
        return v;
    }

    public Optional<UseCaseDefinition> find(String code) {
        return Optional.ofNullable(byCode.get(code));
    }

    /** The definition serving a DS_AI_JOB job type; empty => AiJobWorker keeps the legacy path. */
    public Optional<UseCaseDefinition> forJobType(String jobType) {
        return Optional.ofNullable(byJobType.get(jobType));
    }

    public Collection<UseCaseDefinition> all() {
        return byCode.values();
    }

    /** A definition failed validation. */
    public static class InvalidDefinitionException extends IllegalStateException {
        public InvalidDefinitionException(String message) {
            super(message);
        }
    }
}
