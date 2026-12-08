package com.intellect.dealstudio.iam;

/** Where a record sits on the scope ladder: what a grant must contain before the person can touch it. */
public record ScopedRecord(String buCode, String productLine, String regionCode, String oppType, Long roomId) {
}
