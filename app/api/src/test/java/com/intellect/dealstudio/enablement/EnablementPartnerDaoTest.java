package com.intellect.dealstudio.enablement;

import static com.intellect.dealstudio.enablement.EnablementPartnerDao.DEAL;
import static com.intellect.dealstudio.enablement.EnablementPartnerDao.KEY;
import static com.intellect.dealstudio.enablement.EnablementPartnerDao.MAPPING;
import static com.intellect.dealstudio.enablement.EnablementPartnerDao.PLAYBOOK;
import static com.intellect.dealstudio.enablement.EnablementPartnerDao.PRACTICE;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import javax.sql.DataSource;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;

import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.Grant;

/**
 * The enablement and partner tables (V200, V201), read and written through the DAO and the service.
 * 9 Dec 2026: written when the area moved off its JSON document.
 */
@SpringBootTest
@ActiveProfiles("local")
class EnablementPartnerDaoTest {

    @Autowired EnablementPartnerDao dao;
    @Autowired EnablementPartnerService service;
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;

    @BeforeEach
    void reset() {
        EnablementPartnerTestData.reset(jdbc);
    }

    @Test
    void demoRowsReadBackExactlyAsTheDocumentHeldThem() {
        Map<String, Object> map1 = new LinkedHashMap<>();
        map1.put("id", "MAP-1");
        map1.put("version", 1);
        map1.put("productLine", "iGCB / Wealth");
        map1.put("featureName", "Client Onboarding & Digital KYC");
        map1.put("featureFlag", "wealth.onboarding.v2");
        map1.put("demoPersona", "UK Private Banker + HNW Client");
        map1.put("dataPack", "uk-hnw-synthetic-500");
        map1.put("maxDays", 45);
        map1.put("dailyCostCapGbp", 22);
        map1.put("updatedBy", "Sandbox Owner");
        map1.put("updatedAt", "2027-01-09T10:00:00Z");
        List<Map<String, Object>> mappings = dao.list(MAPPING);
        assertThat(mappings).hasSize(2);
        assertThat(mappings.get(0)).containsExactlyEntriesOf(map1);
        assertThat(mappings.get(1).get("id")).isEqualTo("MAP-2");

        Map<String, Object> key = dao.list(KEY).get(0);
        assertThat(key.keySet()).containsExactly("id", "label", "prefix", "scope", "status", "issuedBy", "issuedAt", "expiresAt");
        assertThat(key.get("prefix")).isEqualTo("sbx_live_84ac91ef02••••");
        assertThat(key.get("expiresAt")).isEqualTo("2027-02-28");

        assertThat(dao.list(PLAYBOOK)).extracting(m -> m.get("id")).containsExactly("PLB-1", "PLB-2");
        Map<String, Object> room = dao.list(PRACTICE).get(0);
        assertThat(room.get("prospectVisible")).isEqualTo(false);
        assertThat(room).doesNotContainKey("version");

        Map<String, Object> deal = dao.list(DEAL).get(0);
        assertThat(deal.keySet()).containsExactly("id", "version", "bankName", "partnerName", "productLine",
                "estimatedValueGbp", "status", "coBrandedRoom", "registeredAt");
        assertThat(deal.get("estimatedValueGbp")).isEqualTo(620000);
    }

    @Test
    void newRecordsGoToTheTopWithTheNextReference() {
        String ref = dao.insert(PLAYBOOK, Map.of("title", "T", "kind", "Playbook", "productLine", "L", "summary", "S",
                "publishedBy", "Lena Varga", "publishedAt", Instant.parse("2027-01-11T09:00:00.123456789Z")), Map.of(), "lena.varga");
        assertThat(ref).isEqualTo("PLB-3");
        List<Map<String, Object>> list = dao.list(PLAYBOOK);
        assertThat(list).extracting(m -> m.get("id")).containsExactly("PLB-3", "PLB-1", "PLB-2");
        // Nanoseconds survive the round trip, so the answer to a write equals what a later read shows.
        assertThat(list.get(0).get("publishedAt")).isEqualTo("2027-01-11T09:00:00.123456789Z");
        assertThat(jdbc.queryForObject("SELECT CREATED_BY FROM DS_ENB_PLAYBOOK WHERE PLAYBOOK_REF = 'PLB-3'", String.class))
                .isEqualTo("lena.varga");
    }

    @Test
    void anUpdateNeedsTheCurrentVersionAndMovesItOn() {
        Instant at = Instant.parse("2027-01-11T10:00:00Z");
        assertThat(dao.update(MAPPING, "MAP-2", 2, Map.of("featureFlag", "x"), "lucas.moreau", at)).isZero();
        assertThat(dao.update(MAPPING, "MAP-2", 1, Map.of("featureFlag", "x"), "lucas.moreau", at)).isEqualTo(1);
        Map<String, Object> row = dao.find(MAPPING, "MAP-2").orElseThrow();
        assertThat(row.get("version")).isEqualTo(2);
        assertThat(row.get("featureFlag")).isEqualTo("x");
        assertThat(dao.lock(MAPPING, "MAP-9")).isEmpty();
    }

    @Test
    void serviceWritesPersistAndReadBackThroughAFreshQuery() {
        long ivan = jdbc.queryForObject("SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = 'ivan.kowalski'", Long.class);
        Caller pit = new Caller(ivan, "ivan.kowalski", "Ivan Kowalski", "Platform operations",
                List.of(new Grant("PIT", "GLOBAL", null, null, null, null, null, false, Set.of())));
        Map<String, Object> issued = service.issueDeveloperKey(pit, Map.of("label", "Northgate eval"));
        assertThat(issued.get("id")).isEqualTo("KEY-2");
        assertThat((String) issued.get("prefix")).startsWith("sbx_live_").endsWith("••••");

        long maya = jdbc.queryForObject("SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = 'maya.fischer'", Long.class);
        Caller par = new Caller(maya, "maya.fischer", "Maya Fischer", "Partner or SI",
                List.of(new Grant("PAR", "BU", "WEALTH", null, null, null, null, false, Set.of())));
        Map<String, Object> deal = service.registerPartnerDeal(par, Map.of("bankName", "Harbour Trust"));
        assertThat(deal.get("partnerName")).isEqualTo("Maya Fischer");

        // A new DAO on its own connection, not the service's, reads what was written.
        EnablementPartnerDao fresh = new EnablementPartnerDao(JdbcClient.create(dataSource));
        assertThat(fresh.find(KEY, "KEY-2").orElseThrow()).isEqualTo(issued);
        assertThat(fresh.find(DEAL, "PTR-2").orElseThrow()).isEqualTo(deal);
        assertThat(fresh.registeredBy("PTR-2")).contains(maya);
        assertThat(fresh.registeredBy("PTR-1")).isEmpty();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM DS_WF_DOCUMENT WHERE DOC_NAME = 'studio-enablement-partner'",
                Long.class)).isZero();
    }
}
