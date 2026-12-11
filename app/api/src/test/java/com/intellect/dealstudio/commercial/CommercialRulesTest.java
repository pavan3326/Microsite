package com.intellect.dealstudio.commercial;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

class CommercialRulesTest {
    @Test
    void assignsDiscountApprovalBandsAtGuidanceBoundaries() {
        assertEquals("within-guidance", CommercialService.approvalLevel(5));
        assertEquals("business-unit", CommercialService.approvalLevel(9.5));
        assertEquals("executive", CommercialService.approvalLevel(12.5));
    }

    @Test
    void enforcesMarginFloorAfterDiscount() {
        assertTrue(CommercialService.preservesMargin(10, 46.8));
        assertFalse(CommercialService.preservesMargin(18, 32));
        assertFalse(CommercialService.preservesMargin(0, 27.9));
    }

    @Test
    void assignsBandsAndMarginFloorUsingPriceBookLimits() {
        CommercialService.DiscountLimits corp = new CommercialService.DiscountLimits(5, 10, 15, 30, "GBP");
        assertEquals("within-guidance", CommercialService.approvalLevel(5, corp));
        assertEquals("business-unit", CommercialService.approvalLevel(10, corp));
        assertEquals("executive", CommercialService.approvalLevel(10.5, corp));
        assertTrue(CommercialService.preservesMargin(10, 34, corp.marginFloorPct()));
        assertFalse(CommercialService.preservesMargin(10, 32.5, corp.marginFloorPct()));
    }

    @Test
    void matchesRoomProductLinesToApprovedPriceBooks() {
        List<Map<String, Object>> books = List.of(
                Map.of("id", "PB-WEALTH-UK", "productLine", "iGCB / Wealth"),
                Map.of("id", "PB-CORP-UK", "productLine", "iGTB / Corporate Liquidity"));

        assertEquals("PB-WEALTH-UK", CommercialService.matchPriceBook("iGCB / Wealth", books).orElseThrow().get("id"));
        assertEquals("PB-WEALTH-UK", CommercialService.matchPriceBook("Intellect Wealth", books).orElseThrow().get("id"));
        assertEquals("PB-CORP-UK", CommercialService.matchPriceBook("iGTB / Corporate Liquidity", books).orElseThrow().get("id"));
        assertEquals("PB-CORP-UK", CommercialService.matchPriceBook("Intellect GTB", books).orElseThrow().get("id"));
        assertTrue(CommercialService.matchPriceBook("Intellect Digital Core", books).isEmpty());
    }
}
