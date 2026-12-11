package com.intellect.dealstudio.pursuit;

import java.util.List;

import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.DatabasePopulatorUtils;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

/**
 * Puts the pursuit hub, unified spine, room visit log, lessons and pilot measures back to the demo, for tests that
 * used to wipe DS_WF_DOCUMENT to start from the seed documents.
 *
 * <p>9 Dec 2026: those documents became tables (V170, V172), and V220/V232 added the unified opportunity spine. We
 * clear nullable cross-table links, empty the dependent tables in foreign-key order, put the shared id counter back
 * to 100 and run the same demo migrations again (V171, V173, V232), whose access rows are guarded so a second run
 * adds nothing.
 */
public final class PursuitTestData {

    private static final List<String> TABLES = List.of(
            "DS_AI_CLAIM_EVIDENCE", "DS_AI_REVIEW_TASK",
            "DS_CHG_IMPACT", "DS_KNW_FACT", "DS_OPP_STAKEHOLDER", "DS_OPP_PRODUCT",
            "DS_PUR_ROOM_EVENT", "DS_PUR_CAMPAIGN_LEAD", "DS_PUR_CAMPAIGN_INVITE", "DS_PUR_CAMPAIGN",
            "DS_PUR_HANDOVER_CHECK", "DS_PUR_HANDOVER", "DS_PUR_OPPORTUNITY",
            "DS_PUR_ROOM_GUEST", "DS_PUR_ROOM_DOC", "DS_PUR_ROOM_SECTION", "DS_PUR_ROOM_VERSION",
            "DS_PUR_ROOM_GUARD", "DS_PUR_ROOM",
            "DS_ORG_CONTACT", "DS_ORG_ORGANISATION",
            "DS_ENG_LESSON", "DS_ENG_PILOT_MEASURE");

    private PursuitTestData() {
    }

    public static void reset(JdbcTemplate jdbc) {
        jdbc.update("UPDATE DS_BID_BID SET ORG_ID = NULL, OPP_REF = NULL");
        jdbc.update("UPDATE DS_ROOM_ROOM SET ORG_ID = NULL, OPP_REF = NULL");
        jdbc.update("UPDATE DS_PUR_ROOM SET ORG_ID = NULL, OPP_REF = NULL");
        TABLES.forEach(table -> jdbc.update("DELETE FROM " + table));
        jdbc.update("UPDATE DS_PUR_COUNTER SET LAST_NO = 100 WHERE COUNTER_CODE = 'SEQ'");
        ResourceDatabasePopulator demo = new ResourceDatabasePopulator(
                new ClassPathResource("db/migration/demo/V171__demo_pursuit.sql"),
                new ClassPathResource("db/migration/demo/V173__demo_engagement.sql"),
                new ClassPathResource("db/migration/demo/V232__demo_spine.sql"));
        demo.setSqlScriptEncoding("UTF-8");
        DatabasePopulatorUtils.execute(demo, jdbc.getDataSource());
    }
}
