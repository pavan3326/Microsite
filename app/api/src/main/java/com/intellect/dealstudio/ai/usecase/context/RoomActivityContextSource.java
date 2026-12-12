package com.intellect.dealstudio.ai.usecase.context;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;

/**
 * ROOM_ACTIVITY: Deal Room activity metrics for the opportunity's pursuit rooms, aggregated in SQL (DS_PUR_ROOM_EVENT).
 * Added for A12 (branch feat/ai-usecases-delivery, 12-Dec-2026).
 *
 * Spec v0.2 DE-08 "aggregate permitted events deterministically; interpret patterns with limitations" and AI-43
 * "reconcile counts to analytics": each item IS a metric (room, event kind, label, count, distinct visitors, first and
 * last time), so a model can only cite and interpret counts, never invent them. Visitor names are not returned.
 * Job input periodStart / periodEnd (ISO dates) bound the window (AI-43 input "period_start / period_end").
 * Provenance DS_PUR_ROOM_EVENT:&lt;first event no&gt; of the group; the locator names the room, kind and label.
 */
@Component
public class RoomActivityContextSource implements ContextSource {

    private final DeliveryContextDao dao;

    public RoomActivityContextSource(DeliveryContextDao dao) {
        this.dao = dao;
    }

    @Override
    public String code() {
        return "ROOM_ACTIVITY";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        if (scope.oppRef() == null) return List.of();
        Timestamp from = day(scope, "periodStart");
        Timestamp to = day(scope, "periodEnd");
        List<ContextItem> out = new ArrayList<>();
        int n = 0;
        for (Map<String, Object> m : dao.roomActivity(scope.oppRef(), from, to)) {
            Map<String, Object> d = new LinkedHashMap<>(m);
            d.remove("firstEventNo");
            n++;
            out.add(new ContextItem(code() + "#" + n, code(), "DS_PUR_ROOM_EVENT", String.valueOf(m.get("firstEventNo")),
                    "Room " + m.get("pursuitRoomId") + " / " + m.get("eventKind") + " / " + m.get("label"), d));
        }
        return out;
    }

    private static Timestamp day(UseCaseScope scope, String name) {
        Object v = scope.parameters() == null ? null : scope.parameters().get(name);
        if (v instanceof String s && s.matches("\\d{4}-\\d{2}-\\d{2}")) {
            return Timestamp.valueOf(LocalDate.parse(s).atStartOfDay());
        }
        return null;
    }
}
