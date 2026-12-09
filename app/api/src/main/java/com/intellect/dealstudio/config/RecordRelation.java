package com.intellect.dealstudio.config;

/** How the person stands to the record being read or written, for the conditional rules. */
public record RecordRelation(boolean lineOwner, boolean signoffHolder) {

    public static final RecordRelation NONE = new RecordRelation(false, false);

    boolean satisfies(EditCondition c) {
        return switch (c) {
            case NONE -> true;
            case LINE_OWNER -> lineOwner;
            case SIGNOFF_HOLDER -> signoffHolder;
            // The room's plan steps are served by the room package, which applies the side itself.
            case OWN_SIDE -> false;
        };
    }
}
