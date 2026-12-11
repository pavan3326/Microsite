package com.intellect.dealstudio.workflow;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Install workflow fixtures once, before serving newly linked proposal/sandbox records. */
@Component
public class WorkflowBootstrap implements ApplicationRunner {
    private final WorkflowStore store;
    public WorkflowBootstrap(WorkflowStore store) { this.store = store; }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        // "pursuit", "engagement", and "commercial" left this list; their records live in relational tables seeded by migrations.
        for (String name : java.util.List.of("sandbox")) {
            store.read(name, () -> store.fixture(name));
        }
    }
}
