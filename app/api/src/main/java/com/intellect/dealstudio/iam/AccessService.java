package com.intellect.dealstudio.iam;

import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.BooleanSupplier;

import org.springframework.stereotype.Service;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;

/**
 * The three access checks, in order. A person may act on a record only when one grant passes all three:
 * <ol>
 *   <li>role permission: the grant's role carries the permission the action needs;</li>
 *   <li>scope containment: the grant's scope contains the record (business unit, product line, region, type, room);</li>
 *   <li>deal team: the person is on the record's deal team, unless the role reads its whole scope (leadership, admin).</li>
 * </ol>
 * The first check that no grant passes names the refusal, so the person is told what is actually missing.
 */
@Service
public class AccessService {

    public record Decision(boolean allowed, ErrorCode refusal, List<Grant> passing) {
    }

    public Decision decide(Caller caller, String permission, ScopedRecord record, BooleanSupplier onTeam) {
        List<Grant> withPermission = caller.grants().stream()
                .filter(g -> g.permissions().contains(permission))
                .toList();
        if (withPermission.isEmpty()) {
            return new Decision(false, ErrorCode.NO_PERMISSION, List.of());
        }
        List<Grant> inScope = withPermission.stream().filter(g -> g.contains(record)).toList();
        if (inScope.isEmpty()) {
            return new Decision(false, ErrorCode.OUT_OF_SCOPE, List.of());
        }
        List<Grant> passing = teamFilter(inScope, onTeam);
        if (passing.isEmpty()) {
            return new Decision(false, ErrorCode.NOT_ON_DEAL_TEAM, List.of());
        }
        return new Decision(true, null, passing);
    }

    /** Throws the refusal when the decision is no; returns the grants that passed otherwise. */
    public List<Grant> require(Caller caller, String permission, ScopedRecord record, BooleanSupplier onTeam) {
        Decision d = decide(caller, permission, record, onTeam);
        if (!d.allowed()) {
            throw new ApiException(d.refusal(), message(d.refusal()));
        }
        return d.passing();
    }

    /**
     * The roles a person acts in on this record: every grant that contains it and passes the deal-team check,
     * whatever its permissions. Screen access and field policy are decided from these roles.
     */
    public Set<String> rolesOn(Caller caller, ScopedRecord record, BooleanSupplier onTeam) {
        List<Grant> inScope = caller.grants().stream().filter(g -> g.contains(record)).toList();
        Set<String> roles = new TreeSet<>();
        teamFilter(inScope, onTeam).forEach(g -> roles.add(g.roleCode()));
        return roles;
    }

    private static List<Grant> teamFilter(List<Grant> grants, BooleanSupplier onTeam) {
        if (grants.stream().anyMatch(Grant::readsWholeScope)) {
            boolean team = !grants.stream().allMatch(Grant::readsWholeScope) && onTeam.getAsBoolean();
            return grants.stream().filter(g -> g.readsWholeScope() || team).toList();
        }
        return grants.isEmpty() || !onTeam.getAsBoolean() ? List.of() : grants;
    }

    static String message(ErrorCode code) {
        return switch (code) {
            case NO_PERMISSION -> "None of your roles allows this.";
            case OUT_OF_SCOPE -> "This record is outside the business unit, product line or region your roles cover.";
            case NOT_ON_DEAL_TEAM -> "You are not on this deal's team. Ask the bid manager to add you.";
            default -> "You cannot do this.";
        };
    }
}
