package com.intellect.dealstudio.pursuit;

import java.util.List;

import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.DatabasePopulatorUtils;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

/**
 * Puts the pursuit hub, the room visit log, lessons and pilot measures back to the demo, for tests that used to wipe
 * DS_WF_DOCUMENT to start from the seed documents.
 *
 * <p>9 Dec 2026: those documents became tables (V170, V172). We empty the tables, put the shared id counter back to 100
 * and run the same demo migrations again (V171, V173), whose access rows are guarded so a second run adds nothing.
 */
public final class PursuitTestData {

    private static final List<String> TABLES = List.of("DS_PUR_ROOM_EVENT", "DS_PUR_CAMPAIGN_LEAD", "DS_PUR_CAMPAIGN_INVITE",
            "DS_PUR_CAMPAIGN", "DS_PUR_HANDOVER_CHECK", "DS_PUR_HANDOVER", "DS_PUR_OPPORTUNITY", "DS_PUR_ROOM_GUEST",
            "DS_PUR_ROOM_DOC", "DS_PUR_ROOM_SECTION", "DS_PUR_ROOM_VERSION", "DS_PUR_ROOM_GUARD", "DS_PUR_ROOM",
            "DS_ENG_LESSON", "DS_ENG_PILOT_MEASURE");

    private PursuitTestData() {
    }

    public static void reset(JdbcTemplate jdbc) {
        TABLES.forEach(table -> jdbc.update("DELETE FROM " + table));
        jdbc.update("UPDATE DS_PUR_COUNTER SET LAST_NO = 100 WHERE COUNTER_CODE = 'SEQ'");
        ResourceDatabasePopulator demo = new ResourceDatabasePopulator(
                new ClassPathResource("db/migration/demo/V171__demo_pursuit.sql"),
                new ClassPathResource("db/migration/demo/V173__demo_engagement.sql"));
        demo.setSqlScriptEncoding("UTF-8");
        DatabasePopulatorUtils.execute(demo, jdbc.getDataSource());
    }
}
