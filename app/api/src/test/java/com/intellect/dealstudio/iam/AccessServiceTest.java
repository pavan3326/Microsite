package com.intellect.dealstudio.iam;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;

/** The three access checks: role permission, scope containment and deal team, with each refusal. */
class AccessServiceTest {

    final AccessService access = new AccessService();
    final ScopedRecord wealthBid = new ScopedRecord("WEALTH", "EMACH_WEALTH", "UK", "NEW_LOGO", null);

    static Grant grant(String role, String bu, String line, String region, boolean whole, String... perms) {
        return new Grant(role, "PRODUCT_LINE", bu, line, region, null, null, whole, Set.of(perms));
    }

    static Caller caller(Grant... g) {
        return new Caller(7, "someone", "Someone", null, List.of(g));
    }

    @Test
    void allowsWhenOneGrantPassesAllThree() {
        Caller c = caller(grant("FNL", "WEALTH", "EMACH_WEALTH", null, false, "BID_READ", "BID_LINE_EDIT"));
        AccessService.Decision d = access.decide(c, "BID_READ", wealthBid, () -> true);
        assertThat(d.allowed()).isTrue();
        assertThat(d.passing()).hasSize(1);
    }

    @Test
    void refusesWithoutThePermission() {
        Caller c = caller(grant("PLA", "WEALTH", "EMACH_WEALTH", null, false, "KNOWLEDGE_EDIT"));
        assertThat(access.decide(c, "BID_READ", wealthBid, () -> true).refusal()).isEqualTo(ErrorCode.NO_PERMISSION);
    }

    @Test
    void refusesOutsideTheGrantsScope() {
        Caller c = caller(grant("FNL", "WEALTH", "EMACH_LENDING", null, false, "BID_READ"));
        assertThat(access.decide(c, "BID_READ", wealthBid, () -> true).refusal()).isEqualTo(ErrorCode.OUT_OF_SCOPE);
        Caller otherRegion = caller(grant("SEL", "WEALTH", null, "UAE", false, "BID_READ"));
        assertThat(access.decide(otherRegion, "BID_READ", wealthBid, () -> true).refusal()).isEqualTo(ErrorCode.OUT_OF_SCOPE);
    }

    @Test
    void refusesWhenNotOnTheDealTeam() {
        Caller c = caller(grant("FNL", "WEALTH", "EMACH_WEALTH", null, false, "BID_READ"));
        assertThat(access.decide(c, "BID_READ", wealthBid, () -> false).refusal()).isEqualTo(ErrorCode.NOT_ON_DEAL_TEAM);
        assertThatThrownBy(() -> access.require(c, "BID_READ", wealthBid, () -> false))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).code()).isEqualTo(ErrorCode.NOT_ON_DEAL_TEAM));
    }

    @Test
    void wholeScopeRoleSkipsTheDealTeam() {
        Caller c = caller(grant("BUH", "WEALTH", null, null, true, "BID_READ"));
        assertThat(access.decide(c, "BID_READ", wealthBid, () -> false).allowed()).isTrue();
    }

    @Test
    void permissionFromOneGrantAndScopeFromAnotherIsNotEnough() {
        Caller c = caller(grant("FNL", "WEALTH", "EMACH_LENDING", null, false, "BID_READ"),
                grant("PLA", "WEALTH", "EMACH_WEALTH", null, false, "KNOWLEDGE_EDIT"));
        assertThat(access.decide(c, "BID_READ", wealthBid, () -> true).refusal()).isEqualTo(ErrorCode.OUT_OF_SCOPE);
    }

    @Test
    void rolesOnListsOnlyGrantsThatContainTheRecordAndPassTheTeam() {
        Caller c = caller(grant("FNL", "WEALTH", "EMACH_WEALTH", null, false, "BID_READ"),
                grant("PRV", "WEALTH", "EMACH_LENDING", null, false, "BID_READ"),
                grant("BUH", "WEALTH", null, null, true, "BID_READ"));
        assertThat(access.rolesOn(c, wealthBid, () -> true)).containsExactly("BUH", "FNL");
        assertThat(access.rolesOn(c, wealthBid, () -> false)).containsExactly("BUH");
    }
}
