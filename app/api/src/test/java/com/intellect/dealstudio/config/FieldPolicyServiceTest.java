package com.intellect.dealstudio.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.intellect.dealstudio.common.ErrorCode;

/** Field policy resolution in isolation: generous rule wins, conditions, hidden fields left out. */
class FieldPolicyServiceTest {

    static final List<FieldRule> RULES = List.of(
            new FieldRule("answer", "FNL", FieldAccess.EDIT, EditCondition.LINE_OWNER),
            new FieldRule("answer", "PRV", FieldAccess.READ, EditCondition.NONE),
            new FieldRule("costDays", "FNL", FieldAccess.EDIT, EditCondition.LINE_OWNER),
            new FieldRule("costDays", "COM", FieldAccess.EDIT, EditCondition.SIGNOFF_HOLDER),
            new FieldRule("returnNote", "COM", FieldAccess.EDIT, EditCondition.SIGNOFF_HOLDER));

    @Test
    void ownerEditsAndOtherFunctionalLeadReads() {
        assertThat(FieldPolicyService.resolve(RULES, Set.of("FNL"), new RecordRelation(true, false)))
                .containsEntry("answer", FieldAccess.EDIT);
        assertThat(FieldPolicyService.resolve(RULES, Set.of("FNL"), RecordRelation.NONE))
                .containsEntry("answer", FieldAccess.READ);
    }

    @Test
    void holderEditsOnlyWhileTheLineWaitsOnThem() {
        assertThat(FieldPolicyService.resolve(RULES, Set.of("COM"), new RecordRelation(false, true)))
                .containsEntry("costDays", FieldAccess.EDIT).containsEntry("returnNote", FieldAccess.EDIT)
                .doesNotContainKey("answer");
        assertThat(FieldPolicyService.resolve(RULES, Set.of("COM"), RecordRelation.NONE))
                .containsEntry("costDays", FieldAccess.READ);
    }

    @Test
    void mostGenerousRuleWinsAcrossRoles() {
        assertThat(FieldPolicyService.resolve(RULES, Set.of("FNL", "PRV"), new RecordRelation(true, false)))
                .containsEntry("answer", FieldAccess.EDIT);
    }

    @Test
    void personaWithNoRuleSeesNothing() {
        assertThat(FieldPolicyService.resolve(RULES, Set.of("SEL"), RecordRelation.NONE)).isEmpty();
    }

    @Test
    void visibleOmitsHiddenKeysRatherThanNullingThem() {
        Map<String, Object> full = new LinkedHashMap<>();
        full.put("ref", "B.52");
        full.put("answer", "text");
        full.put("costDays", 14);
        Map<String, Object> out = FieldPolicyService.visible(full,
                Map.of("answer", FieldAccess.READ), Set.of("ref"));
        assertThat(out).containsOnlyKeys("ref", "answer");
    }

    @Test
    void writesToReadOrHiddenFieldsAreRefusedWithTheirCode() {
        Map<String, FieldAccess> fa = Map.of("answer", FieldAccess.READ, "costDays", FieldAccess.EDIT);
        assertThat(FieldPolicyService.firstRefusal(List.of("costDays"), fa)).isNull();
        assertThat(FieldPolicyService.firstRefusal(List.of("answer"), fa).code()).isEqualTo(ErrorCode.FIELD_READ_ONLY);
        assertThat(FieldPolicyService.firstRefusal(List.of("owner"), fa).code()).isEqualTo(ErrorCode.FIELD_HIDDEN);
    }
}
