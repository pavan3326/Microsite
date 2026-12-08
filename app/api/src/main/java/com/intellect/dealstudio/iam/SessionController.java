package com.intellect.dealstudio.iam;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;
import com.intellect.dealstudio.config.WebConfig;

/** Who is signed in, which roles they hold, and which screens they reach. */
@RestController
@RequestMapping(WebConfig.API + "/session")
public class SessionController {

    private final CallerService callers;
    private final IamDao dao;

    public SessionController(CallerService callers, IamDao dao) {
        this.callers = callers;
        this.dao = dao;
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

    private Map<String, Object> session(Caller c) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("user", Map.of("login", c.login(), "name", c.displayName(),
                "jobTitle", c.jobTitle() == null ? "" : c.jobTitle()));
        out.put("roles", c.roles());
        List<Map<String, String>> screens = new ArrayList<>();
        for (IamDao.ScreenRow s : dao.screens(c.roles())) {
            screens.add(Map.of("screenId", s.screenId(), "scopeItem", s.scopeItem(), "role", s.roleCode(),
                    "mode", s.mode().toLowerCase(), "purpose", s.purpose()));
        }
        out.put("screens", screens);
        return out;
    }
}
