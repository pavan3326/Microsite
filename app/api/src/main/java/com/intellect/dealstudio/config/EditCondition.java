package com.intellect.dealstudio.config;

/** Narrows an EDIT rule to one relationship with the record. When the relationship does not hold, the rule reads. */
public enum EditCondition {
    NONE,
    /** Edit only when the person is the line's assigned owner. */
    LINE_OWNER,
    /** Edit only while the line waits on this person. */
    SIGNOFF_HOLDER,
    /** Edit only the records of the person's own side: a deal room plan step, the bank's or ours (V150). */
    OWN_SIDE
}
