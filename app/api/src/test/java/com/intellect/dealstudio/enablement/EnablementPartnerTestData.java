package com.intellect.dealstudio.enablement;

import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

/**
 * Puts the enablement and partner tables back to the demo rows, so each test starts from what the screens show.
 *
 * 9 Dec 2026: the area moved from one JSON document to the DS_ENB_ and DS_PTR_ tables. Tests used to wipe the
 * document and let the service re-seed it; now we clear the tables and re-run the demo migration.
 */
public final class EnablementPartnerTestData {

    static final String[] TABLES = {"DS_ENB_SANDBOX_MAPPING", "DS_ENB_DEVELOPER_KEY", "DS_ENB_PLAYBOOK",
            "DS_ENB_PRACTICE_ROOM", "DS_PTR_DEAL_REGISTRATION"};

    private EnablementPartnerTestData() {
    }

    public static void reset(JdbcTemplate jdbc) {
        for (String table : TABLES) jdbc.update("DELETE FROM " + table);
        new ResourceDatabasePopulator(false, false, "UTF-8",
                new ClassPathResource("db/migration/demo/V201__demo_enablement_partner.sql")).execute(jdbc.getDataSource());
    }
}
