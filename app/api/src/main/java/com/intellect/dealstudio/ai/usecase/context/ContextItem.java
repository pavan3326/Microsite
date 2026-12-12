package com.intellect.dealstudio.ai.usecase.context;

import java.util.Map;

/**
 * One item of context with its provenance (AI use-case framework, 11-Dec-2026).
 *
 * Spec v0.2 section 02 output envelope "evidence[] (source_id, version, locator ...)" and BR-03 "validate result
 * schema and source references": every item carries the table and primary key it came from, so a model output
 * can cite it by {@link #key()} and the output handler can link the persisted result back to the source row.
 *
 * @param key     stable key inside one pack, e.g. {@code RFP_ROWS#3}; outputs cite this in {@code source_ref}
 * @param source  ContextSource code that produced it
 * @param table   source table, e.g. DS_BID_IMPORT_ROW
 * @param id      primary key value in that table
 * @param locator human locator, e.g. "RFP.xlsx / Requirements / row 14"
 * @param data    the fields given to the model (only what the recipe needs; never secrets)
 */
public record ContextItem(String key, String source, String table, String id, String locator, Map<String, Object> data) {

    /** Provenance reference persisted in the pack: TABLE:ID. */
    public String ref() {
        return table + ":" + id;
    }
}
