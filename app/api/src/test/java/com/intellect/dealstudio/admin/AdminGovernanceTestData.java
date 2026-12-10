package com.intellect.dealstudio.admin;

import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

/**
 * Puts the admin governance tables back to the demo rows, so each test starts from what the console shows.
 *
 * 9 Dec 2026: the console moved from one JSON document to the DS_ADMG_ tables. Tests used to wipe the document and
 * let the service re-seed it; now we clear the tables and re-run the demo migration.
 */
final class AdminGovernanceTestData {

    static final String[] TABLES = {"DS_ADMG_ROLE_GRANT", "DS_ADMG_OWNER_GROUP", "DS_ADMG_LIST_VALUE",
            "DS_ADMG_APPROVAL_CHAIN", "DS_ADMG_TERM", "DS_ADMG_MESSAGE_TEMPLATE", "DS_ADMG_CONNECTED_SYSTEM",
            "DS_ADMG_CONFIG_RELEASE", "DS_ADMG_RESPONSE_SCALE", "DS_ADMG_PRODUCT_LINE"};

    private AdminGovernanceTestData() {
    }

    static void reset(JdbcTemplate jdbc) {
        for (String table : TABLES) jdbc.update("DELETE FROM " + table);
        new ResourceDatabasePopulator(false, false, "UTF-8",
                new ClassPathResource("db/migration/demo/V203__demo_admin_governance.sql")).execute(jdbc.getDataSource());
    }
}
