package com.intellect.dealstudio.bid;

import javax.sql.DataSource;

import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

/**
 * Puts the bid workbench extras back to the demo rows, so each test starts from what the screens show.
 *
 * 9 Dec 2026: the area moved from one JSON document to the DS_BIDX_ tables. Tests used to wipe the document and
 * let the service re-seed it; now we clear the tables and re-run the demo migration.
 */
final class BidWorkbenchExtTestData {

    static final String[] TABLES = {"DS_BIDX_CLARIFICATION", "DS_BIDX_KIT_PART", "DS_BIDX_PREBID_QUESTION",
            "DS_BIDX_DEVIATION", "DS_BIDX_SIZING", "DS_BIDX_TECHNICAL", "DS_BIDX_EXPERT_QUERY", "DS_BIDX_CHASE",
            "DS_BIDX_COCKPIT_SECTION", "DS_BIDX_WORKBENCH"};

    private BidWorkbenchExtTestData() {
    }

    static void reset(JdbcTemplate jdbc) {
        for (String table : TABLES) jdbc.update("DELETE FROM " + table);
        DataSource ds = jdbc.getDataSource();
        new ResourceDatabasePopulator(false, false, "UTF-8",
                new ClassPathResource("db/migration/demo/V211__demo_bid_workbench_extras.sql")).execute(ds);
    }
}
