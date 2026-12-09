package com.intellect.dealstudio.commercial;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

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
}
