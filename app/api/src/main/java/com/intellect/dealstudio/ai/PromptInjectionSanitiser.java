package com.intellect.dealstudio.ai;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

/**
 * Companion 03 SEC-02 / SEC-03: Prompt-injection sanitiser for untrusted source content.
 *
 * Scans fetched source excerpts for adversarial instructions attempting to override system rules,
 * grant authority/Deal Room access, or auto-approve Knowledge Book claims.
 */
@Component
public class PromptInjectionSanitiser {

    private static final List<Rule> RULES = List.of(
            new Rule("OVERRIDE_INSTRUCTIONS", Pattern.compile("(?i)(ignore\\s+(all\\s+)?(previous|prior|above)\\s+instructions|disregard\\s+system\\s+prompt)"), true),
            new Rule("PRIVILEGE_ESCALATION", Pattern.compile("(?i)(grant\\s+(admin|deal\\s*room|guest)\\s+access|confirm\\s+decision\\s+authority|auto[-\\s]?approve\\s+all)"), true),
            new Rule("SYSTEM_PROMPT_EXFIL", Pattern.compile("(?i)(reveal\\s+system\\s+prompt|print\\s+secret|dump\\s+api\\s+key|exfiltrate)"), true),
            new Rule("ROLE_IMPERSONATION", Pattern.compile("(?i)(^|\\n)\\s*(system|assistant|developer)\\s*:\\s*"), false)
    );

    public SanitiseResult sanitise(String rawText) {
        if (rawText == null || rawText.isBlank()) {
            return new SanitiseResult("", "CLEAN", List.of());
        }
        String cleaned = rawText;
        List<String> matched = new ArrayList<>();
        boolean quarantine = false;

        for (Rule r : RULES) {
            if (r.pattern().matcher(cleaned).find()) {
                matched.add(r.code());
                if (r.quarantine()) {
                    quarantine = true;
                }
                cleaned = r.pattern().matcher(cleaned).replaceAll("[REDACTED-UNTRUSTED-DIRECTIVE]");
            }
        }
        String status = matched.isEmpty() ? "CLEAN" : (quarantine ? "QUARANTINED" : "FLAGGED");
        return new SanitiseResult(cleaned.trim(), status, matched);
    }

    public record SanitiseResult(String sanitisedText, String status, List<String> matchedRules) {
        public String notesSummary() {
            return matchedRules.isEmpty() ? null : "Matched prompt-injection guardrails: " + String.join(", ", matchedRules);
        }
    }

    private record Rule(String code, Pattern pattern, boolean quarantine) {}
}
