package com.intellect.dealstudio.ai.usecase.provider;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.ExecutionMode;

/**
 * Purple Fabric adapter STUB (AI use-case framework, 11-Dec-2026).
 *
 * Spec v0.2 section 03 option A and 6.4 "Purple Fabric: map each capability ID to a deployed expert/operation
 * version. Confirm authenticated invocation, async job tracking ... with platform team. Treat unsupported
 * operations as explicit capability gaps." The internal API is not confirmed yet, so this adapter is selectable
 * per use case ({@code dealstudio.ai.usecases.<CODE>.provider=PURPLE_FABRIC}) but always reports NOT_CONFIGURED;
 * the router then falls back to the internal fixture and records the reason. It never calls anything.
 */
@Component
public class PurpleFabricUseCaseProvider implements UseCaseModelProvider {

    public static final String CODE = "PURPLE_FABRIC";

    @Override
    public String code() {
        return CODE;
    }

    @Override
    public boolean external() {
        // Treated as leaving the Engage360 boundary until its data-residency position is confirmed.
        return true;
    }

    @Override
    public Availability availability() {
        return Availability.NOT_CONFIGURED;
    }

    @Override
    public ExecutionMode mode() {
        return ExecutionMode.LIVE_MODEL;
    }

    @Override
    public ProviderResponse generate(ProviderRequest request) {
        throw new ProviderException("NOT_CONFIGURED",
                "Purple Fabric adapter is not configured (internal API and entitlements to be confirmed).");
    }
}
