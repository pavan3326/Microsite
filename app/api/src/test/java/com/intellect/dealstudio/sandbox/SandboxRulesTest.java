package com.intellect.dealstudio.sandbox;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

class SandboxRulesTest {
    @Test
    void day0ReadinessNeedsEveryControlToPass() {
        List<Map<String, Object>> passed = List.of(
                Map.of("key", "scope", "passed", true), Map.of("key", "identity", "passed", true),
                Map.of("key", "data", "passed", true), Map.of("key", "security", "passed", true),
                Map.of("key", "day0", "passed", true));
        assertTrue(SandboxService.complete(passed));
        assertFalse(SandboxService.complete(passed.subList(0, 4)));
        assertFalse(SandboxService.complete(List.of(Map.of("key", "scope", "passed", false))));
    }
}
