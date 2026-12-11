package com.intellect.dealstudio.iam;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.BusinessDate;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.WebConfig;

/**
 * Who is signed in, which roles they hold and where each is granted, which screens they reach, and the business date.
 * Sign-out ends the session.
 */
@RestController
@RequestMapping(WebConfig.API + "/session")
public class SessionController {

    /** Scope types as the web app names them. */
    static final Map<String, String> SCOPE_KIND = Map.of("GLOBAL", "global", "BU", "businessUnit",
            "PRODUCT_LINE", "productLine", "REGION", "region", "OPP_TYPE", "opportunityType", "TEMPLATE", "template",
            "ROOM", "dealRoom", "DEAL", "deal");

    private final CallerService callers;
    private final IamDao dao;
    private final BusinessDate businessDate;

    public SessionController(CallerService callers, IamDao dao, BusinessDate businessDate) {
        this.callers = callers;
        this.dao = dao;
        this.businessDate = businessDate;
    }

    public record DemoSignIn(String login) {
    }

    @PostMapping("/actions/demo-sign-in")
    public Map<String, Object> demoSignIn(@RequestBody DemoSignIn body) {
        if (body == null || body.login() == null || body.login().isBlank()) {
            throw new ApiException(ErrorCode.VAL_REQ, "Say which demo person to sign in as.", "login");
        }
        String token = callers.signInDemo(body.login().trim());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("token", token);
        out.put("session", session(callers.load(body.login().trim())));
        return out;
    }

    @GetMapping
    public Map<String, Object> get(Caller caller) {
        return session(caller);
    }

    /** Ends this session: the token is refused from now on. Audited. 204 with no body. */
    @PostMapping("/actions/sign-out")
    public ResponseEntity<Void> signOut(Caller caller, @RequestHeader(value = "Authorization", required = false) String auth) {
        callers.signOut(caller, auth);
        return ResponseEntity.noContent().build();
    }

    private Map<String, Object> session(Caller c) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("user", Map.of("login", c.login(), "name", c.displayName(),
                "jobTitle", c.jobTitle() == null ? "" : c.jobTitle()));
        out.put("roles", c.roles());
        // Where each role is granted: a bid belongs to a product line within a business unit, so a line owner's grant
        // reads productLine, commercial's businessUnit, a platform role's global.
        Map<String, String> names = dao.scopeNames();
        List<Map<String, Object>> grants = new ArrayList<>();
        for (Grant g : c.grants()) {
            String code = switch (g.scopeType()) {
                case "BU" -> g.buCode();
                case "PRODUCT_LINE" -> g.productLine();
                case "REGION" -> g.regionCode();
                case "OPP_TYPE" -> g.oppType();
                case "ROOM" -> g.roomId() == null ? null : String.valueOf(g.roomId());
                case "DEAL" -> g.scopeValue();
                default -> null;
            };
            Map<String, Object> scope = new LinkedHashMap<>();
            scope.put("kind", SCOPE_KIND.getOrDefault(g.scopeType(), g.scopeType()));
            scope.put("code", code);
            scope.put("name", "GLOBAL".equals(g.scopeType()) ? "Everything"
                    : code == null ? null : names.getOrDefault(g.scopeType() + ":" + code, code));
            if (g.buCode() != null && !"BU".equals(g.scopeType())) {
                scope.put("businessUnit", g.buCode());
            }
            grants.add(Map.of("role", g.roleCode(), "scope", scope));
        }
        out.put("grants", grants);
        out.put("businessDate", businessDate.today().toString());
        List<Map<String, String>> screens = new ArrayList<>();
        for (IamDao.ScreenRow s : dao.screens(c.roles())) {
            screens.add(Map.of("screenId", s.screenId(), "scopeItem", s.scopeItem(), "role", s.roleCode(),
                    "mode", s.mode().toLowerCase(), "purpose", s.purpose()));
        }
        out.put("screens", screens);
        return out;
    }
}
