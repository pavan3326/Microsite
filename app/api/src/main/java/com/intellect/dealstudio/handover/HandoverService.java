package com.intellect.dealstudio.handover;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.jobs.OutboxService;
import com.intellect.dealstudio.spine.SpineService;

/**
 * Wave 4A: Immutable Solution Baselines & P5 Delivery Handover Package (F32, F33, S12).
 *
 * Freezing a baseline captures a tamper-evident SHA-256 snapshot of the live pursuit spine
 * (organisation, mapped products, confirmed stakeholders, verified Knowledge Book facts,
 * linked rooms/bids, and change impacts). Once frozen, a baseline snapshot is immutable;
 * any subsequent scope change requires freezing a new version while preserving prior history.
 */
@Service
public class HandoverService {

    private static final Set<String> WRITE_ROLES = Set.of("SEL", "FNL", "TCH", "BMG", "FAP", "ADM", "SOP");
    private static final Set<String> COMMITMENT_CATEGORIES = Set.of("SCOPE", "COMMERCIAL", "SECURITY", "INTEGRATION", "TIMELINE");

    private final HandoverDao dao;
    private final SpineService spine;
    private final OutboxService outbox;
    private final FieldPolicyService policy;
    private final ObjectMapper json;

    public HandoverService(HandoverDao dao, SpineService spine, OutboxService outbox,
                           FieldPolicyService policy, ObjectMapper json) {
        this.dao = dao;
        this.spine = spine;
        this.outbox = outbox;
        this.policy = policy;
        this.json = json;
    }

    public List<Map<String, Object>> baselines(Caller c, String oppRef) {
        requireRead(c);
        List<Map<String, Object>> list = dao.baselines(oppRef);
        for (Map<String, Object> b : list) {
            long id = ((Number) b.get("id")).longValue();
            b.put("commitments", dao.commitments(id));
        }
        return list;
    }

    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> freezeBaseline(Caller c, String oppRef, Map<String, Object> body) {
        requireWrite(c);
        String deliveryLead = required(body, "deliveryLead", "Assign a delivery lead before freezing the solution baseline.");
        String kickoffDate = blankNull(body.get("kickoffDate"));
        String handoverNotes = blankNull(body.get("handoverNotes"));
        String overrideReason = blankNull(body.get("overrideReason"));

        Map<String, Object> ctx = spine.opportunityContext(c, oppRef);
        int openImpacts = ((Number) ctx.getOrDefault("openImpactCount", 0)).intValue();
        if (openImpacts > 0 && overrideReason == null) {
            throw new ApiException(ErrorCode.GUARD_OPEN,
                    "Resolve " + openImpacts + " open change impact(s) before freezing the baseline, or provide an override reason.",
                    "overrideReason");
        }

        List<?> products = (List<?>) ctx.getOrDefault("products", List.of());
        List<?> stakeholders = (List<?>) ctx.getOrDefault("stakeholders", List.of());
        List<?> facts = (List<?>) ctx.getOrDefault("facts", List.of());

        String snapshotJson;
        try {
            snapshotJson = json.writeValueAsString(ctx);
        } catch (Exception e) {
            throw new ApiException(ErrorCode.UNEXPECTED, "Could not serialise solution baseline snapshot.");
        }
        String sha256 = sha256Hex(snapshotJson);

        int versionNo = dao.nextVersion(oppRef);
        dao.supersedeActive(oppRef);
        String ref = "BL-" + oppRef + "-V" + versionNo;

        long baselineId = dao.insertBaseline(
                ref, oppRef, versionNo, deliveryLead, kickoffDate, handoverNotes, overrideReason,
                openImpacts, products.size(), stakeholders.size(), facts.size(),
                snapshotJson, sha256, c.login());

        if (body.get("commitments") instanceof List<?> rawCommitments) {
            for (Object item : rawCommitments) {
                if (item instanceof Map<?, ?> cm) {
                    String cat = String.valueOf(cm.get("category") == null ? "SCOPE" : cm.get("category")).trim().toUpperCase(Locale.ROOT);
                    if (!COMMITMENT_CATEGORIES.contains(cat)) {
                        throw new ApiException(ErrorCode.VAL_RANGE, "Choose a valid commitment category.", "commitments");
                    }
                    String stmt = cm.get("statement") == null ? null : String.valueOf(cm.get("statement")).trim();
                    if (stmt == null || stmt.isEmpty()) {
                        throw new ApiException(ErrorCode.VAL_REQ, "Each commitment needs a statement.", "commitments");
                    }
                    dao.insertCommitment(
                            baselineId, cat, stmt,
                            blankNull(cm.get("ownerName")),
                            blankNull(cm.get("dueDate")),
                            c.login());
                }
            }
        }

        outbox.publish("SolutionBaselineFrozen", "OPPORTUNITY", oppRef, Map.of(
                "baselineRef", ref,
                "versionNo", versionNo,
                "sha256Hash", sha256,
                "deliveryLead", deliveryLead));

        Map<String, Object> out = new LinkedHashMap<>(dao.baseline(baselineId).orElseThrow());
        out.put("commitments", dao.commitments(baselineId));
        return out;
    }

    @Transactional
    public Map<String, Object> acceptBaseline(Caller c, String oppRef, long baselineId, Map<String, Object> body) {
        requireWrite(c);
        Map<String, Object> current = dao.baseline(baselineId)
                .filter(b -> oppRef.equals(b.get("oppRef")))
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "Solution baseline not found for this opportunity."));

        if (!"FROZEN".equals(current.get("status"))) {
            throw new ApiException(ErrorCode.LIFECYCLE_STATE, "Only the current FROZEN baseline can be accepted for delivery.");
        }
        if (current.get("deliveryAcceptedBy") != null) {
            throw new ApiException(ErrorCode.LIFECYCLE_STATE, "This solution baseline has already been accepted for delivery.");
        }
        // Four-eyes governance: the person who froze the baseline cannot sign off delivery acceptance unless Admin.
        String frozenBy = String.valueOf(current.get("frozenBy"));
        boolean isAdmin = c.roles().contains("ADM");
        if (frozenBy.equalsIgnoreCase(c.login()) && !isAdmin) {
            throw new ApiException(ErrorCode.FOUR_EYES,
                    "A second reviewer (delivery or bid lead) must accept the handover baseline.");
        }

        String note = body == null ? null : blankNull(body.get("acceptanceNote"));
        int updated = dao.acceptBaseline(baselineId, c.login(), note);
        if (updated == 0) {
            throw new ApiException(ErrorCode.LIFECYCLE_STATE, "Baseline could not be accepted in its current state.");
        }

        outbox.publish("DeliveryHandoverAccepted", "OPPORTUNITY", oppRef, Map.of(
                "baselineRef", current.get("ref"),
                "acceptedBy", c.login()));

        Map<String, Object> out = new LinkedHashMap<>(dao.baseline(baselineId).orElseThrow());
        out.put("commitments", dao.commitments(baselineId));
        return out;
    }

    private void requireRead(Caller c) {
        if (c == null || c.roles().isEmpty()) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Sign in with an authorised Deal Studio role.");
        }
        policy.requireAnyScreen(List.of("DS-SEL-08", "DS-BID-01", "DS-STU-01"), c.roles());
    }

    private void requireWrite(Caller c) {
        requireRead(c);
        boolean allowed = c.roles().stream().anyMatch(WRITE_ROLES::contains);
        if (!allowed) {
            throw new ApiException(ErrorCode.NO_PERMISSION, "Your role has read-only access to solution baselines.");
        }
    }

    private static String required(Map<String, Object> body, String field, String detail) {
        String v = body == null ? null : blankNull(body.get(field));
        if (v == null) throw new ApiException(ErrorCode.VAL_REQ, detail, field);
        return v;
    }

    private static String blankNull(Object v) {
        if (v == null) return null;
        String s = String.valueOf(v).trim();
        return s.isEmpty() ? null : s;
    }

    private static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
