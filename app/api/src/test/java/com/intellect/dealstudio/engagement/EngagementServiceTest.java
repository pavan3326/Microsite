package com.intellect.dealstudio.engagement;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.InputStream;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.pursuit.PursuitDao;
import com.intellect.dealstudio.workflow.WorkflowGate;
import com.intellect.dealstudio.workflow.WorkflowStore;

class EngagementServiceTest {
    private final PursuitDao pursuit = mock(PursuitDao.class);
    private final EngagementDao dao = mock(EngagementDao.class);
    private final WorkflowStore store = mock(WorkflowStore.class);
    private final WorkflowGate gate = mock(WorkflowGate.class);
    private final Caller caller = new Caller(1, "seller", "Seller", "Sales", List.of());
    private EngagementService service;

    // 9 Dec 2026: the pursuit records and lessons now come from their DAOs (they left the workflow documents). The
    // demo records below are the former seed documents, kept as test fixtures; they match the demo migrations.
    @BeforeEach
    void setUp() throws Exception {
        when(pursuit.opportunities()).thenAnswer(i -> records(fixture("/engagement/pursuit-demo.json").get("opportunities")));
        when(pursuit.rooms()).thenAnswer(i -> records(fixture("/engagement/pursuit-demo.json").get("rooms")));
        List<Map<String, Object>> lessons = records(fixture("/engagement/lessons-demo.json").get("lessons"));
        when(dao.lessons()).thenReturn(lessons);
        when(dao.lockLesson(anyString())).thenAnswer(i -> lessons.stream()
                .filter(l -> l.get("id").equals(i.getArgument(0))).findFirst());
        when(dao.updateLesson(any(), anyLong(), any())).thenReturn(true);
        when(gate.require(eq(caller), anyString())).thenReturn(Set.of("SEL", "SOP"));
        service = new EngagementService(pursuit, dao, store, gate,
                Clock.fixed(Instant.parse("2027-01-11T10:00:00Z"), ZoneOffset.UTC));
    }

    private static Map<String, Object> fixture(String path) throws java.io.IOException {
        try (InputStream in = EngagementServiceTest.class.getResourceAsStream(path)) {
            return new ObjectMapper().readValue(in, new TypeReference<java.util.LinkedHashMap<String, Object>>() { });
        }
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> records(Object raw) {
        return (List<Map<String, Object>>) raw;
    }

    @Test
    void leadershipAggregatesComeFromCurrentPursuitRecords() {
        when(pursuit.roomEvents("RM-AH-2027")).thenReturn(List.of(
                Map.of("id", "EV-1", "kind", "section_visit", "label", "Executive overview", "occurredAt", "2027-01-11T09:15:00Z", "person", "Harriet Cole"),
                Map.of("id", "EV-2", "kind", "section_visit", "label", "Requirements fit", "occurredAt", "2027-01-11T09:14:00Z", "person", "Harriet Cole"),
                Map.of("id", "EV-3", "kind", "download", "label", "Downloaded Brief", "occurredAt", "2027-01-11T09:12:00Z", "person", "Priyanka Shah"),
                Map.of("id", "EV-4", "kind", "download", "label", "Downloaded Security Pack", "occurredAt", "2027-01-11T09:10:00Z", "person", "Priyanka Shah")));
        Map<String, Object> result = service.pipeline(caller);

        assertEquals(918600d, result.get("totalOpenValue"));
        assertEquals(1, result.get("activeRooms"));
        assertEquals(List.of(
                Map.of("stage", "P0", "count", 1, "value", 0d),
                Map.of("stage", "P1", "count", 0, "value", 0d),
                Map.of("stage", "P2", "count", 1, "value", 340000d),
                Map.of("stage", "P3", "count", 1, "value", 578600d),
                Map.of("stage", "P4", "count", 0, "value", 0d),
                Map.of("stage", "P5", "count", 0, "value", 0d)), result.get("stages"));
        assertEquals(List.of(
                Map.of("label", "active", "count", 1),
                Map.of("label", "warming", "count", 0),
                Map.of("label", "quiet", "count", 2)), result.get("engagement"));
        assertEquals(2, ((List<?>) result.get("alerts")).size());
    }

    @Test
    void prospectIntelligenceUsesOnlyLiveTelemetryWithNoSeededDemoEvents() {
        when(pursuit.roomEvents("RM-AH-2027")).thenReturn(List.of());
        Map<String, Object> quiet = service.prospect(caller, "OPP-2027-014");
        assertEquals(List.of(), quiet.get("events"));

        when(pursuit.roomEvents("RM-AH-2027")).thenReturn(List.of(
                Map.of("id", "EV-LIVE-1", "kind", "section_visit", "label", "Executive overview", "occurredAt", "2027-01-11T09:30:00Z", "person", "Harriet Cole"),
                Map.of("id", "EV-LIVE-2", "kind", "download", "label", "Downloaded Brief", "occurredAt", "2027-01-11T09:31:00Z", "person", "Harriet Cole")));
        Map<String, Object> active = service.prospect(caller, "OPP-2027-014");
        assertEquals(2, ((List<?>) active.get("events")).size());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> sections = (List<Map<String, Object>>) active.get("sections");
        Map<String, Object> overview = sections.stream().filter(s -> "Executive overview".equals(s.get("name"))).findFirst().orElseThrow();
        assertEquals(1, overview.get("visits"));
    }

    @Test
    void learningActionPersistsAndAuditsTheUpdatedLesson() {
        Map<String, Object> result = service.recordLearningAction(caller, "LESSON-LOSS-01", "\"1\"",
                Map.of("destination", "answer-library", "note", "Capture the pricing insight."));

        assertEquals(2, result.get("version"));
        assertEquals(true, result.get("applied"));
        assertEquals("answer-library", result.get("destination"));
        assertEquals("Capture the pricing insight.", result.get("note"));
        verify(dao).updateLesson(any(), eq(1L), eq("seller"));
        verify(store).changed(eq(caller), eq("engagement.learning.action.recorded"),
                eq("ENGAGEMENT_LESSON"), eq("LESSON-LOSS-01"), any());
    }

    @Test
    void missingOrStaleLessonVersionIsA412VersionStaleRefusal() {
        for (String ifMatch : new String[] {null, "\"2\""}) {
            ApiException error = assertThrows(ApiException.class, () ->
                    service.recordLearningAction(caller, "LESSON-LOSS-01", ifMatch,
                            Map.of("destination", "answer-library", "note", "Capture the pricing insight.")));
            assertEquals(ErrorCode.VERSION_STALE, error.code());
            assertEquals("This lesson changed while you were editing. Refresh and try again.", error.getMessage());
        }
    }
}
