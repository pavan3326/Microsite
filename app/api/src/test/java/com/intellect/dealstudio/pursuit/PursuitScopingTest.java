package com.intellect.dealstudio.pursuit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.Grant;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

class PursuitScopingTest {

    @Test
    void roomsAndOpportunitiesFilterOutOfScopeRecordsInsteadOfFailingList() {
        // 9 Dec 2026: rooms and opportunities come from PursuitDao now (they left the "pursuit" workflow document).
        PursuitDao dao = mock(PursuitDao.class);
        WorkflowStore store = mock(WorkflowStore.class);
        WorkflowGate gate = mock(WorkflowGate.class);

        Map<String, Object> inScopeRoom = Map.of(
                "id", "RM-IN-1", "version", 1, "accountName", "Visible Bank", "status", "draft",
                "guards", List.of(), "versions", List.of(), "guests", List.of());
        Map<String, Object> outOfScopeRoom = Map.of(
                "id", "RM-OUT-2", "version", 1, "accountName", "Hidden Bank", "status", "draft",
                "guards", List.of(), "versions", List.of(), "guests", List.of());
        Map<String, Object> inScopeOpp = Map.of(
                "ref", "OPP-IN-1", "version", 1, "accountName", "Visible Bank", "stage", "P2", "outcome", "open");
        Map<String, Object> outOfScopeOpp = Map.of(
                "ref", "OPP-OUT-2", "version", 1, "accountName", "Hidden Bank", "stage", "P2", "outcome", "open");

        when(dao.rooms()).thenReturn(List.of(inScopeRoom, outOfScopeRoom));
        when(dao.opportunities()).thenReturn(List.of(inScopeOpp, outOfScopeOpp));
        when(gate.require(any(), anyString())).thenReturn(Set.of("SEL"));
        doAnswer(inv -> {
            Map<?, ?> rec = inv.getArgument(1);
            Object id = rec.containsKey("id") ? rec.get("id") : rec.get("ref");
            if ("RM-OUT-2".equals(id) || "OPP-OUT-2".equals(id)) {
                throw new ApiException(ErrorCode.OUT_OF_SCOPE, "Outside your business unit.");
            }
            return null;
        }).when(gate).resource(any(), any());

        Caller caller = new Caller(1, "sel.uk", "Sam Okafor", "Sales lead", List.of(
                new Grant("SEL", "REGION", null, "UK", null, null, null, false, Set.of())));
        PursuitService service = new PursuitService(dao, store, gate,
                Clock.fixed(Instant.parse("2027-01-11T09:00:00Z"), ZoneOffset.UTC),
                mock(com.intellect.dealstudio.room.RoomDao.class),
                mock(com.intellect.dealstudio.room.RoomPublisher.class),
                mock(com.intellect.dealstudio.library.NameCheck.class),
                new com.fasterxml.jackson.databind.ObjectMapper(),
                mock(com.intellect.dealstudio.storage.DocumentObjectStorage.class),
                26_214_400L);

        List<Map<String, Object>> rooms = service.rooms(caller);
        assertEquals(1, rooms.size());
        assertEquals("RM-IN-1", rooms.get(0).get("id"));

        List<Map<String, Object>> opps = service.opportunities(caller);
        assertEquals(1, opps.size());
        assertEquals("OPP-IN-1", opps.get(0).get("ref"));
    }
}
