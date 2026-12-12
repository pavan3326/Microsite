package com.intellect.dealstudio.ai.usecase.context;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.ai.usecase.UseCaseDefinition.ContextSourceSpec;
import com.intellect.dealstudio.ai.usecase.UseCaseScope;
import com.intellect.dealstudio.common.BusinessDate;
import com.intellect.dealstudio.spine.SpineDao;

/**
 * LIBRARY_ANSWERS: APPROVED answer-library entries (DS_LIB_ANSWER) for the opportunity's products in scope.
 * Added for A08 / A09 (branch feat/ai-usecases-delivery, 12-Dec-2026).
 *
 * Spec v0.2 DE-04 knowledge "product capability IDs, release notes, prior approved responses" and AI-23 "retrieve
 * capability documents ... missing release evidence means unknown". Only APPROVED answers are evidence. Each item
 * carries its product code, the release it was written for, the product's candidate release (so a later release is
 * never read as available now - AI-23 "roadmap does not mean available"), and a reviewOverdue flag when the
 * answer's review date has passed. Filter {"kind": "SECURITY"} narrows to one answer kind.
 */
@Component
public class LibraryAnswersContextSource implements ContextSource {

    private final DeliveryContextDao dao;
    private final SpineDao spine;
    private final BusinessDate businessDate;

    public LibraryAnswersContextSource(DeliveryContextDao dao, SpineDao spine, BusinessDate businessDate) {
        this.dao = dao;
        this.spine = spine;
        this.businessDate = businessDate;
    }

    @Override
    public String code() {
        return "LIBRARY_ANSWERS";
    }

    @Override
    public List<ContextItem> fetch(UseCaseScope scope, ContextSourceSpec spec) {
        List<String> products = ScopeProducts.codes(spine, scope.oppRef());
        if (products.isEmpty()) return List.of();
        Object kind = spec.filters() == null ? null : spec.filters().get("kind");
        LocalDate today = businessDate.today();
        List<ContextItem> out = new ArrayList<>();
        int n = 0;
        for (Map<String, Object> a : dao.approvedAnswers(products)) {
            if (kind != null && !String.valueOf(kind).equals(a.get("kind"))) continue;
            String product = String.valueOf(a.get("productLine"));
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("answerRef", a.get("answerRef"));
            d.put("productCode", product);
            d.put("kind", a.get("kind"));
            d.put("topic", a.get("topic"));
            d.put("question", a.get("question"));
            d.put("answerText", a.get("answerText"));
            d.put("sourceRelease", a.get("sourceRelease"));
            d.put("candidateRelease", ScopeProducts.candidateVersion(spine, scope.oppRef(), product));
            Object due = a.get("reviewDue");
            d.put("reviewOverdue", due != null && LocalDate.parse(String.valueOf(due)).isBefore(today));
            n++;
            out.add(new ContextItem(code() + "#" + n, code(), "DS_LIB_ANSWER", String.valueOf(a.get("answerId")),
                    "Answer library " + a.get("answerRef") + (a.get("sourceText") == null ? "" : " / " + a.get("sourceText")), d));
        }
        return out;
    }
}
