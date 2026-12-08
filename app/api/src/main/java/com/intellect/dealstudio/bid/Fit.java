package com.intellect.dealstudio.bid;

import java.util.Arrays;
import java.util.Optional;
import java.util.Set;

/** Our six fits. The API speaks the labels the workbench shows; the database keeps the codes. */
public enum Fit {
    STANDARD("Standard"),
    CONFIGURE("Configure"),
    EXTEND("Extend"),
    ROADMAP("Roadmap"),
    PARTNER("Partner"),
    NOT_SUPPORTED("Not supported");

    /** Moving away from one of these changes the price, the contract or a partner cost, so it needs a reason. */
    public static final Set<Fit> GUARDED = Set.of(EXTEND, ROADMAP, PARTNER);

    private final String label;

    Fit(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }

    public static Optional<Fit> fromLabel(String s) {
        return Arrays.stream(values()).filter(f -> f.label.equalsIgnoreCase(s) || f.name().equalsIgnoreCase(s)).findFirst();
    }

    public static String labelOf(String code) {
        return code == null ? null : valueOf(code).label;
    }

    /** The money flag a fit raises: Extend is priced, Roadmap dated, Partner a partner cost. */
    public String moneyFlag() {
        return switch (this) {
            case EXTEND -> "COSTED";
            case ROADMAP -> "DATED";
            case PARTNER -> "PARTNER";
            default -> null;
        };
    }
}
