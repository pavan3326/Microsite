package com.intellect.dealstudio.commercial;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.Grant;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

class CommercialResponseTest {
    @Test
    void createAndDiscountRequestReturnMockCompatibleProposalShapes() {
        WorkflowStore store = mock(WorkflowStore.class);
        WorkflowGate gate = mock(WorkflowGate.class);
        Map<String, Map<String, Object>> documents = new HashMap<>();
        when(store.fixture("pursuit")).thenReturn(Map.of("rooms", List.of(), "opportunities", List.of()));
        when(store.read(anyString(), any())).thenAnswer(invocation -> {
            String name = invocation.getArgument(0);
            Supplier<Map<String, Object>> seed = invocation.getArgument(1);
            return documents.computeIfAbsent(name, ignored -> seed.get());
        });
        doAnswer(invocation -> {
            documents.put(invocation.getArgument(0), invocation.getArgument(1));
            return null;
        }).when(store).save(anyString(), any());
        when(store.idempotent(any(), anyString(), anyString(), any(), any())).thenAnswer(invocation -> {
            Supplier<Map<String, Object>> work = invocation.getArgument(4);
            return work.get();
        });
        when(gate.require(any(), anyString())).thenReturn(Set.of("COM"));

        Caller caller = new Caller(7, "com.user", "Commercial User", "Commercial", List.of(
                new Grant("COM", "GLOBAL", null, null, null, null, null, false, Set.of())));
        CommercialService service = new CommercialService(store, gate, new ObjectMapper(),
                Clock.fixed(Instant.ofEpochMilli(123456), ZoneOffset.UTC));
        Map<String, Object> build = Map.of(
                "roomId", "RM-1", "roomName", "Ashcombe & Hale", "currency", "GBP",
                "features", List.of(Map.of("id", "O-SUIT", "name", "Suitability", "kind", "optional",
                        "weeks", 4, "price", 18000)),
                "infrastructure", Map.of("monthlyHosting", 10000, "annualPlatform", 200000,
                        "implementationOnce", 145000, "region", "uk-london"));

        Map<String, Object> created = service.create(caller, "create-key", build);

        assertEquals("PROP-1-123456", created.get("id"));
        assertEquals(1, created.get("version"));
        assertEquals("draft", created.get("status"));
        assertEquals(465000.0, created.get("subtotal"));
        assertEquals(465000.0, created.get("yearOneTotal"));
        assertEquals(Map.of("edit", true, "approveDiscount", false, "redline", false, "viewMargin", true), created.get("access"));
        assertEquals(1, ((List<?>) created.get("versions")).size());

        Map<String, Object> pending = service.requestDiscount(caller, "PROP-1-123456", "\"1\"", "discount-key",
                Map.of("discountPct", 10, "reason", "Strategic account pricing"));

        assertEquals(2, pending.get("version"));
        assertEquals("awaiting-approval", pending.get("status"));
        assertEquals(0, pending.get("discountPct"));
        Map<?, ?> request = (Map<?, ?>) ((List<?>) pending.get("discounts")).get(0);
        assertEquals("DISC-1", request.get("id"));
        assertEquals(10.0, request.get("discountPct"));
        assertEquals("pending", request.get("status"));
        assertEquals("business-unit", request.get("approvalLevel"));
        assertTrue(((Map<?, ?>) pending.get("access")).containsKey("approveDiscount"));
        assertFalse(((Map<?, ?>) pending.get("access")).containsKey("operate"));
        assertTrue(pending.containsKey("marginPct"));
        verify(gate).resource(caller, Map.of("roomId", "RM-1"));

        Caller seller = new Caller(8, "sel.user", "Sales Lead", "Sales", List.of(
                new Grant("SEL", "GLOBAL", null, null, null, null, null, false, Set.of())));
        when(gate.require(seller, "DS-DSK-02")).thenReturn(Set.of("SEL"));
        Map<String, Object> sellerList = service.list(seller);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> sellerItems = (List<Map<String, Object>>) sellerList.get("items");
        assertEquals(1, sellerItems.size());
        assertEquals(false, ((Map<?, ?>) sellerItems.get(0).get("access")).get("viewMargin"));
        assertFalse(sellerItems.get(0).containsKey("marginPct"), "SEL must not receive marginPct in proposal payload");
    }
}
