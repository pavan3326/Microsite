package com.intellect.dealstudio.iam;

import java.util.Set;

/**
 * One role a person holds at a scope. An attribute left null means "any": a grant with only BU_CODE set covers
 * every product line, region and opportunity type in that business unit; a GLOBAL grant has every attribute null.
 */
public record Grant(
        String roleCode,
        String scopeType,
        String buCode,
        String productLine,
        String regionCode,
        String oppType,
        Long roomId,
        boolean readsWholeScope,
        Set<String> permissions) {

    /** True when every attribute this grant sets matches the record. */
    public boolean contains(ScopedRecord r) {
        return matches(buCode, r.buCode())
                && matches(productLine, r.productLine())
                && matches(regionCode, r.regionCode())
                && matches(oppType, r.oppType())
                && (roomId == null || roomId.equals(r.roomId()));
    }

    private static boolean matches(String grantValue, String recordValue) {
        return grantValue == null || grantValue.equals(recordValue);
    }
}
