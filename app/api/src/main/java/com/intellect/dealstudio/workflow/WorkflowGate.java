package com.intellect.dealstudio.workflow;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.FieldPolicyService;
import com.intellect.dealstudio.iam.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import java.util.*;

/** Screen + permission + scope + explicit deal-team checks for the new workflow aggregates. */
@Component
public class WorkflowGate {
    private final FieldPolicyService policy;
    private final AccessService access;
    private final JdbcClient jdbc;

    public WorkflowGate(FieldPolicyService policy, AccessService access, JdbcClient jdbc) {
        this.policy = policy; this.access = access; this.jdbc = jdbc;
    }

    public Set<String> require(Caller caller, String screen) {
        policy.requireScreen(screen, caller.roles());
        return caller.roles();
    }

    public Set<String> requireAny(Caller caller, String... screens) {
        policy.requireAnyScreen(List.of(screens), caller.roles());
        return caller.roles();
    }

    public void role(Caller caller, String... allowed) {
        if (Arrays.stream(allowed).noneMatch(caller.roles()::contains))
            throw new ApiException(ErrorCode.ACCESS_ROLE, "Your role cannot perform this action.");
    }

    public void version(String ifMatch, Map<String, Object> record) {
        String expected = Objects.toString(record.get("version"), "1");
        if (ifMatch == null || !ifMatch.replace("\"", "").equals(expected))
            throw new ApiException(ErrorCode.VERSION_STALE, "Refresh this record before saving.", "version");
    }

    public void resource(Caller caller, Map<String, Object> record) {
        String id = Objects.toString(record.get("roomId"), "");
        if (id.isBlank()) id = Objects.toString(record.get("ref"), Objects.toString(record.get("id"), ""));
        var row = jdbc.sql("SELECT BU_CODE,PRODUCT_LINE,REGION_CODE,OPP_TYPE FROM DS_WF_RESOURCE WHERE RESOURCE_ID=:id")
                .param("id", id).query((rs, n) -> new ScopedRecord(rs.getString(1), rs.getString(2),
                        rs.getString(3), rs.getString(4), null)).optional();
        if (row.isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND, "This record is not available in your scope.");
        final String resourceId = id;
        access.require(caller, "WORKFLOW_ACCESS", row.get(), () ->
                jdbc.sql("SELECT COUNT(*) FROM DS_WF_TEAM WHERE RESOURCE_ID=:id AND USER_ID=:user")
                        .param("id", resourceId).param("user", caller.userId()).query(Long.class).single() > 0);
    }
}
