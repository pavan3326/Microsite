package com.intellect.dealstudio.knowledge;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import com.intellect.dealstudio.commercial.CommercialService;

/**
 * DS-KNW-11: the product line's readiness check, worked out from what is loaded for the line, never typed in.
 *
 * <p>Spec (design/03_persona_journeys.md, product line setup): "The line shows a readiness check, and sales leads can
 * only generate rooms for it once the minimum set is in place (registration, knowledge, journeys, features,
 * commercials, sandbox mapping)." UJ-B13: the product line admin runs the check and fixes gaps; the publisher opens the
 * line. EV-KNW-05 productline.ready: the line passes its readiness check.
 *
 * <p>Each check names the screen that fixes it, so a gap is one click from its fix. The minimum for each area is a
 * product assumption, kept here in one place: one item of each kind is enough to open a line.
 *
 * <p>10-Dec-2026: added. Before this the screen showed a stored count that nothing worked out, and publish did not look
 * at it.
 */
@Component
public class ReadinessCheck {

    private final JdbcClient jdbc;
    private final CommercialService commercial;

    public ReadinessCheck(JdbcClient jdbc, CommercialService commercial) {
        this.jdbc = jdbc;
        this.commercial = commercial;
    }

    /** The six checks for a line, in the spec's order. Each: code, label, passed, detail, fixScreen. */
    public List<Map<String, Object>> run(String line) {
        List<Map<String, Object>> out = new ArrayList<>();
        int registered = count("SELECT COUNT(*) FROM DS_KNW_LINE WHERE PRODUCT_LINE = :l", line);
        out.add(check("registration", "Registration", registered > 0,
                registered > 0 ? "The line is registered in the studio." : "The line is not registered yet.", "DS-ADM-11"));

        // Knowledge: canonical answers, and the newest upload (for a line without an MSOCK) is not waiting on a fix.
        // A rejected batch is fixed by uploading a corrected one on DS-KNW-02, which then becomes the newest (by id, the
        // order rows were made: demo upload times are set on the demo calendar, ahead of a real clock).
        int answers = count("SELECT COUNT(*) FROM DS_KNW_ANSWER WHERE PRODUCT_LINE = :l", line);
        String newest = jdbc.sql("SELECT STATUS FROM DS_KNW_UPLOAD WHERE PRODUCT_LINE = :l ORDER BY UPLOAD_ID DESC")
                .param("l", line).query(String.class).list().stream().findFirst().orElse(null);
        boolean uploadOk = newest == null || "validated".equals(newest);
        out.add(check("knowledge", "Knowledge", answers > 0 && uploadOk,
                !uploadOk ? "The latest knowledge upload has rejected rows. Upload a corrected batch."
                        : answers == 0 ? "No canonical answers yet."
                        : plural(answers, "canonical answer") + (newest == null ? "." : ", and the latest upload is validated."),
                !uploadOk ? "DS-KNW-02" : "DS-KNW-06"));

        int journeys = count("SELECT COUNT(*) FROM DS_KNW_JOURNEY WHERE PRODUCT_LINE = :l AND STATUS = 'published'", line);
        out.add(check("journeys", "Journeys", journeys > 0,
                journeys > 0 ? plural(journeys, "published journey") + "." : "No published journey yet.", "DS-KNW-04"));

        int features = count("SELECT COUNT(*) FROM DS_KNW_FEATURE WHERE PRODUCT_LINE = :l AND STATUS = 'active'", line);
        out.add(check("features", "Features", features > 0,
                features > 0 ? plural(features, "active feature") + " in the catalogue." : "No active feature in the catalogue yet.",
                "DS-KNW-05"));

        boolean priced = commercial.hasApprovedPriceBook(line);
        out.add(check("commercials", "Commercials", priced,
                priced ? "An approved price book with discount limits." : "No price book with approved discount limits yet.",
                "DS-DSK-01"));

        int mapped = count("SELECT COUNT(*) FROM DS_ENB_SANDBOX_MAPPING WHERE PRODUCT_LINE = :l", line);
        out.add(check("sandbox", "Sandbox mapping", mapped > 0,
                mapped > 0 ? plural(mapped, "feature") + " mapped to the sandbox." : "No feature mapped to the sandbox yet.",
                "DS-SBX-01"));
        return out;
    }

    public static int passed(List<Map<String, Object>> checks) {
        return (int) checks.stream().filter(m -> Boolean.TRUE.equals(m.get("passed"))).count();
    }

    private int count(String sql, String line) {
        return jdbc.sql(sql).param("l", line).query(Integer.class).single();
    }

    private static Map<String, Object> check(String code, String label, boolean passed, String detail, String fix) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", code);
        m.put("label", label);
        m.put("passed", passed);
        m.put("detail", detail);
        m.put("fixScreen", fix);
        return m;
    }

    private static String plural(int n, String what) {
        return n + " " + what + (n == 1 ? "" : "s");
    }
}
