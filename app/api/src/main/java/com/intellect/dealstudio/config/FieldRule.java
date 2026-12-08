package com.intellect.dealstudio.config;

/** One row of the field policy: for a field key and a role, the access and any condition on an edit. */
public record FieldRule(String fieldKey, String roleCode, FieldAccess access, EditCondition condition) {
}
