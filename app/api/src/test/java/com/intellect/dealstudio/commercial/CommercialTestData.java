package com.intellect.dealstudio.commercial;

import org.springframework.jdbc.core.JdbcTemplate;

/** Resets commercial tables back to their seeded V222 baseline between integration tests. */
public final class CommercialTestData {
    private CommercialTestData() {}

    public static void reset(JdbcTemplate jdbc) {
        jdbc.update("DELETE FROM DS_COM_PROPOSAL_VERSION");
        jdbc.update("DELETE FROM DS_COM_DISCOUNT_REQUEST");
        jdbc.update("DELETE FROM DS_COM_REDLINE");
        jdbc.update("DELETE FROM DS_COM_PROPOSAL");
        jdbc.update("DELETE FROM DS_COM_PRICE_BOOK");
        jdbc.update("""
                INSERT INTO DS_COM_PRICE_BOOK (
                    BOOK_ID, SORT_ORDER, VERSION_NO, PRODUCT_LINE, CURRENCY, PRICING_MODEL,
                    BASE_PLATFORM_ANNUAL, OPTIONAL_FEATURE_ANNUAL,
                    STANDARD_LIMIT_PCT, BUSINESS_UNIT_LIMIT_PCT, EXECUTIVE_LIMIT_PCT, MARGIN_FLOOR_PCT,
                    LIMITS_STATUS, UPDATED_BY_NAME, UPDATED_AT, TIERS_JSON, CREATED_BY
                ) VALUES (
                    'PB-WEALTH-UK', 1, 1, 'iGCB / Wealth', 'GBP', 'AUM & Adviser Tiered',
                    180000.00, 18000.00, 5.00, 12.00, 18.00, 28.00,
                    'approved', 'Commercial Ops', TIMESTAMP '2027-01-05 09:00:00',
                    '[{"tier":"Up to 150 advisers / £15B AUM","multiplier":1.0},{"tier":"151–400 advisers / £40B AUM","multiplier":1.25},{"tier":"400+ advisers / Enterprise","multiplier":1.55}]',
                    'SEED'
                )""");
        jdbc.update("""
                INSERT INTO DS_COM_PRICE_BOOK (
                    BOOK_ID, SORT_ORDER, VERSION_NO, PRODUCT_LINE, CURRENCY, PRICING_MODEL,
                    BASE_PLATFORM_ANNUAL, OPTIONAL_FEATURE_ANNUAL,
                    STANDARD_LIMIT_PCT, BUSINESS_UNIT_LIMIT_PCT, EXECUTIVE_LIMIT_PCT, MARGIN_FLOOR_PCT,
                    LIMITS_STATUS, UPDATED_BY_NAME, UPDATED_AT, TIERS_JSON, CREATED_BY
                ) VALUES (
                    'PB-CORP-UK', 2, 1, 'iGTB / Corporate Liquidity', 'GBP', 'Entity & Transaction Tiered',
                    240000.00, 24000.00, 5.00, 10.00, 15.00, 30.00,
                    'approved', 'Commercial Ops', TIMESTAMP '2027-01-05 09:00:00',
                    '[{"tier":"Up to 150 advisers / £15B AUM","multiplier":1.0},{"tier":"151–400 advisers / £40B AUM","multiplier":1.25},{"tier":"400+ advisers / Enterprise","multiplier":1.55}]',
                    'SEED'
                )""");
    }
}
