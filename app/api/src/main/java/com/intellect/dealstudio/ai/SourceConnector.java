package com.intellect.dealstudio.ai;

import java.util.List;
import java.util.Map;

/**
 * Enterprise Source Connector SPI (Companion 03 Section 7).
 *
 * Every internal or external intelligence source implements this contract with explicit
 * readiness status (`AVAILABLE`, `NOT_CONFIGURED`, `DEGRADED`, `RATE_LIMITED`, `DISABLED`).
 */
public interface SourceConnector {

    String code();

    String displayName();

    String trustTier();

    List<String> listCapabilities();

    ConnectorHealth health();

    String getAccessScope();

    List<SourceDocument> search(String oppRef, String query, Map<String, Object> filters);

    SourceDocument fetch(String externalRef);

    default void revoke() {
        // No-op for internal or stateless connectors
    }

    record ConnectorHealth(String code, String status, String detail) {}

    record SourceDocument(
            String connectorCode,
            String sourceType,
            String title,
            String externalUri,
            String trustTier,
            String locator,
            String rawContent) {}
}
