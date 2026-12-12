package com.intellect.dealstudio.pursuit;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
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
 *
 * <p>11 Dec 2026 (DEF-005): V246 added the engagement record family. DS_ENG_RECORD has FK_ENG_ORG to
 * DS_ORG_ORGANISATION and DS_ENG_STAKEHOLDER has FK_ENGS_CON to DS_ORG_CONTACT, so deleting the organisation failed
 * with a referential-integrity error and every test that reset through here errored (PursuitDaoTest,
 * StudioToRoomLoopTest) and left later classes on a half-reset database. The family is now emptied children first
 * (outcome, schedule history, stakeholder, product, opportunity link, record) before the contact and organisation,
 * following the foreign keys declared in V246. DS_ENG_TYPE_CONFIG is reference data with no FK to the spine and is
 * kept. V246 is a common migration (not a demo script) that also seeds the Ashcombe &amp; Hale engagement history, so
 * after the demo scripts run again we replay only its DS_ENG_* INSERT statements, read from the migration file itself
 * so the seed has one home.
 */
public final class PursuitTestData {

    private static final List<String> TABLES = List.of(
            "DS_AI_CLAIM_EVIDENCE", "DS_AI_REVIEW_TASK",
            "DS_CHG_IMPACT", "DS_KNW_FACT", "DS_OPP_STAKEHOLDER", "DS_OPP_PRODUCT",
            "DS_PUR_ROOM_EVENT", "DS_PUR_CAMPAIGN_LEAD", "DS_PUR_CAMPAIGN_INVITE", "DS_PUR_CAMPAIGN",
            "DS_PUR_HANDOVER_CHECK", "DS_PUR_HANDOVER", "DS_PUR_OPPORTUNITY",
            "DS_PUR_ROOM_GUEST", "DS_PUR_ROOM_DOC", "DS_PUR_ROOM_SECTION", "DS_PUR_ROOM_VERSION",
            "DS_PUR_ROOM_GUARD", "DS_PUR_ROOM",
            // DEF-005: V246 children of DS_ENG_RECORD first, then the record (FK_ENG_ORG), all before contact/org.
            "DS_ENG_OUTCOME", "DS_ENG_SCHEDULE_HIST", "DS_ENG_STAKEHOLDER", "DS_ENG_PRODUCT", "DS_ENG_OPPORTUNITY",
            "DS_ENG_RECORD",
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
        replayEngagementSeed(jdbc);
    }

    /**
     * DEF-005: put back the V246 engagement seed (records, opportunity links, products, schedule history, outcomes)
     * by replaying the migration's own DS_ENG_* INSERT statements, skipping DS_ENG_TYPE_CONFIG which the reset keeps.
     * The inserts select the organisation by ORG_REF, so they bind to the organisation V232 has just re-created.
     */
    private static void replayEngagementSeed(JdbcTemplate jdbc) {
        String script;
        try {
            script = new ClassPathResource("db/migration/common/V246__engagement_relationship_intelligence.sql")
                    .getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        // Split on ";" only outside single-quoted literals (a seed string contains "; ").
        splitStatements(script).stream()
                .filter(sql -> sql.startsWith("INSERT INTO DS_ENG_") && !sql.startsWith("INSERT INTO DS_ENG_TYPE_CONFIG"))
                .forEach(jdbc::update);
    }

    /** Statements of a migration script: "--" comment lines dropped, split on ";" outside '...' literals. */
    static List<String> splitStatements(String script) {
        StringBuilder noComments = new StringBuilder();
        for (String line : script.split("\\R")) {
            if (!line.trim().startsWith("--")) noComments.append(line).append('\n');
        }
        List<String> out = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        boolean inQuote = false;
        for (char ch : noComments.toString().toCharArray()) {
            if (ch == '\'') inQuote = !inQuote; // '' escapes toggle twice, so they stay inside the literal
            if (ch == ';' && !inQuote) {
                if (!current.toString().isBlank()) out.add(current.toString().trim());
                current.setLength(0);
            } else {
                current.append(ch);
            }
        }
        if (!current.toString().isBlank()) out.add(current.toString().trim());
        return out;
    }
}
