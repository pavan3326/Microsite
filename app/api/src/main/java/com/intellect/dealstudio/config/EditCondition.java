package com.intellect.dealstudio.config;

/** Narrows an EDIT rule to one relationship with the record. When the relationship does not hold, the rule reads. */
public enum EditCondition {
    NONE,
    /** Edit only when the person is the line's assigned owner. */
    LINE_OWNER,
    /** Edit only while the line waits on this person. */
    SIGNOFF_HOLDER
}
