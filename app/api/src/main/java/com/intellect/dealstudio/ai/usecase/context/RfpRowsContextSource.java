package com.intellect.dealstudio.ai.usecase.context;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;

/**
 * RFP_ROWS: the rows of the bid's RFP import (DS_BID_IMPORT_ROW), one item per row, in the bank's order.
 * AI use-case framework, 11-Dec-2026 - the input to A07 (spec v0.2 AI-18 "every extracted item has source
 * locator"; AI-18 acceptance "a merged Excel row ... retain[s] original sheet/row").
 *
 * The import is the one named by job parameter {@code importId} (must belong to the resolved bid) or else the
 * bid's current non-REPLACED import. Each item's locator is "file / sheet / row(s)" and its provenance is
 * DS_BID_IMPORT_ROW:IMPORT_ROW_ID. The import id, file name and sha are carried in data so an output handler
 * can tie results to the exact file version.
 */
@Component
public class RfpRowsContextSource implements ContextSource {

    private final UseCaseContextDao dao;

    public RfpRowsContextSource(UseCaseContextDao dao) {
        this.dao = dao;
    }

    @Override
    public String code() {
        return "RFP_ROWS";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.bidId() == null) return List.of();
        Optional<Map<String, Object>> imp = dao.rfpImport(scope.bidId(), scope.longParam("importId"));
        if (imp.isEmpty()) return List.of();
        Map<String, Object> im = imp.get();
        long importId = ((Number) im.get("importId")).longValue();
        String file = String.valueOf(im.get("fileName"));
        String sheet = im.get("sheetName") == null ? null : String.valueOf(im.get("sheetName"));
        List<ContextItem> out = new ArrayList<>();
        int n = 0;
        for (Map<String, Object> r : dao.rfpRows(importId)) {
            n++;
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("importId", importId);
            d.put("rowKey", r.get("rowKey"));
            d.put("sheet", sheet);
            d.put("sourceRows", r.get("sourceRows"));
            d.put("lineRef", r.get("lineRef"));
            d.put("sectionText", r.get("sectionText"));
            d.put("sectionCode", r.get("sectionCode"));
            d.put("priority", r.get("priority"));
            d.put("requirementText", r.get("requirementText"));
            d.put("origin", r.get("origin"));
            String locator = file + (sheet == null ? "" : " / " + sheet) + " / row " + r.get("sourceRows");
            out.add(new ContextItem(code() + "#" + n, code(), "DS_BID_IMPORT_ROW", String.valueOf(r.get("importRowId")),
                    locator, d));
        }
        return out;
    }
}
