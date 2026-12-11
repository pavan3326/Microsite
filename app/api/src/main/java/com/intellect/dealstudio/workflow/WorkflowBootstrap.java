package com.intellect.dealstudio.workflow;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Retired workflow fixture bootstrapper.
 *
 * <p>All workflow areas ("pursuit", "engagement", "commercial", and "sandbox") now persist in dedicated relational
 * tables managed by Flyway migrations rather than single JSON documents in DS_WF_DOCUMENT.
 */
@Component
public class WorkflowBootstrap implements ApplicationRunner {
    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        // No workflow documents remain to seed in DS_WF_DOCUMENT.
    }
}
