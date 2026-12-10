package com.intellect.dealstudio.admin;

import static com.intellect.dealstudio.admin.AdminGovernanceDao.GRANT;
import static com.intellect.dealstudio.admin.AdminGovernanceDao.LIST_VALUE;
import static com.intellect.dealstudio.admin.AdminGovernanceDao.PRODUCT_LINE;
import static com.intellect.dealstudio.admin.AdminGovernanceDao.RELEASE;
import static com.intellect.dealstudio.admin.AdminGovernanceDao.SCALE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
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

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.Grant;

/**
 * The admin governance tables (V202, V203), read and written through the DAO and the service.
 * 9 Dec 2026: written when the console moved off its JSON document.
 */
@SpringBootTest
@ActiveProfiles("local")
class AdminGovernanceDaoTest {

    @Autowired AdminGovernanceDao dao;
    @Autowired AdminGovernanceService service;
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;

    @BeforeEach
    void reset() {
        AdminGovernanceTestData.reset(jdbc);
    }

    private Caller casey(String... roles) {
        long id = jdbc.queryForObject("SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = 'casey.morgan'", Long.class);
        return new Caller(id, "casey.morgan", "Casey Morgan", "Platform administrator", java.util.Arrays.stream(roles)
                .map(r -> new Grant(r, "GLOBAL", null, null, null, null, null, true, Set.of())).toList());
    }

    @Test
    void demoRowsReadBackInTheirOrderWithOnlyTheKeysTheyHad() {
        List<Map<String, Object>> grants = dao.list(GRANT);
        assertThat(grants).extracting(m -> m.get("id")).containsExactly("GRT-1", "GRT-2", "GRT-3");
        assertThat(grants.get(0).keySet()).containsExactly("id", "version", "login", "displayName", "roleCode", "scope",
                "status", "lastReviewedBy", "lastReviewedAt");
        assertThat(grants.get(0).get("lastReviewedAt")).isEqualTo("2027-01-05T10:00:00Z");
        assertThat(grants.get(1)).doesNotContainKeys("lastReviewedBy", "grantedBy");
        assertThat(dao.list(LIST_VALUE).get(0).get("value")).isEqualTo("P3 — Proposal & Commercial");
        assertThat(dao.list(RELEASE).get(0).keySet()).containsExactly("id", "version", "tag", "summary", "impactedAreas",
                "status", "approvedBy", "promotedBy");
        assertThat(dao.list(SCALE).get(0).get("moneyConfirmed")).isEqualTo(true);
    }

    @Test
    void aStaleUpdateChangesNothing() {
        Instant at = Instant.parse("2027-01-11T10:00:00Z");
        assertThat(dao.update(SCALE, "SCL-1", 3, Map.of("confirmedBy", "x"), "sofia.costa", at)).isZero();
        assertThat(dao.find(SCALE, "SCL-1").orElseThrow().get("confirmedBy")).isEqualTo("Sofia Costa");
    }

    @Test
    void securityConfirmsAReviewAndItPersists() {
        Map<String, Object> reviewed = service.confirmAccessReview(casey("SEC"), "GRT-2", "\"1\"");
        assertThat(reviewed.get("version")).isEqualTo(2);
        assertThat(reviewed.get("lastReviewedBy")).isEqualTo("Casey Morgan");
        assertThat(reviewed.keySet()).containsExactly("id", "version", "login", "displayName", "roleCode", "scope",
                "status", "lastReviewedBy", "lastReviewedAt");
        assertThatThrownBy(() -> service.confirmAccessReview(casey("SEC"), "GRT-2", "\"1\""))
                .isInstanceOf(ApiException.class);

        // The product line endpoint is shadowed by the access admin's own POST /admin/product-lines for JSON bodies,
        // so we exercise the governance service directly.
        Map<String, Object> line = service.registerProductLine(casey("ADM"), Map.of("code", "EMACH_CUSTODY", "name", "Custody"));
        assertThat(line.get("id")).isEqualTo("PL-3");

        AdminGovernanceDao fresh = new AdminGovernanceDao(JdbcClient.create(dataSource));
        assertThat(fresh.find(GRANT, "GRT-2").orElseThrow()).isEqualTo(reviewed);
        assertThat(fresh.list(PRODUCT_LINE)).extracting(m -> m.get("id")).containsExactly("PL-3", "PL-1", "PL-2");
        assertThat(jdbc.queryForObject("SELECT UPDATED_BY FROM DS_ADMG_ROLE_GRANT WHERE GRANT_REF = 'GRT-2'", String.class))
                .isEqualTo("casey.morgan");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM DS_WF_DOCUMENT WHERE DOC_NAME = 'admin-governance'", Long.class))
                .isZero();
    }
}
