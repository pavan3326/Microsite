package com.intellect.dealstudio.config;

/** What a field is for one person on one record. Ordered from least to most generous. */
public enum FieldAccess {
    HIDDEN, READ, EDIT;

    public FieldAccess max(FieldAccess other) {
        return other.ordinal() > ordinal() ? other : this;
    }
}
