package com.intellect.dealstudio.iam;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/** The signed-in person for one request, with every grant they hold today. */
public record Caller(long userId, String login, String displayName, String jobTitle, List<Grant> grants) {

    public Set<String> roles() {
        return grants.stream().map(Grant::roleCode).collect(Collectors.toCollection(java.util.TreeSet::new));
    }
}
