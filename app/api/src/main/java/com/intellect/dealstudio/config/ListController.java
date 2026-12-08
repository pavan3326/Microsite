package com.intellect.dealstudio.config;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.iam.Caller;

/**
 * Reads one configuration list, such as the meeting types, meeting visibility, minutes sources or action statuses,
 * so screens take their choices from the service rather than from a copy. Signed-in staff only (the auth interceptor
 * covers every /api path); list values are configuration, not deal data, so no deal access check applies.
 */
@RestController
@RequestMapping(WebConfig.API + "/lists")
public class ListController {

    private final ListDao lists;

    public ListController(ListDao lists) {
        this.lists = lists;
    }

    @GetMapping("/{listCode}")
    public Map<String, Object> list(Caller c, @PathVariable String listCode) {
        ListDao.ListRow l = lists.list(listCode)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "There is no list " + listCode + "."));
        List<Map<String, Object>> values = new ArrayList<>();
        for (ListDao.ValueRow v : lists.activeValues(l.code())) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("code", v.code());
            m.put("label", v.label());
            if (!"GLOBAL".equals(v.scopeType())) {
                m.put("scope", Map.of("type", v.scopeType(), "value", v.scopeValue() == null ? "" : v.scopeValue()));
            }
            values.add(m);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("listCode", l.code());
        out.put("name", l.name());
        out.put("fixed", l.fixed());
        out.put("values", values);
        return out;
    }
}
