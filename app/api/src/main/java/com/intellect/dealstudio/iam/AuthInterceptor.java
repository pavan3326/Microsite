package com.intellect.dealstudio.iam;

import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Resolves the caller for every /api request except the demo sign-in. An interceptor rather than a servlet filter,
 * so a refusal goes through the same problem handler as every other error.
 */
@Component
public class AuthInterceptor implements HandlerInterceptor {

    public static final String CALLER = AuthInterceptor.class.getName() + ".caller";

    private final CallerService callers;

    public AuthInterceptor(CallerService callers) {
        this.callers = callers;
    }

    @Override
    public boolean preHandle(HttpServletRequest req, HttpServletResponse res, Object handler) {
        req.setAttribute(CALLER, callers.fromBearer(req.getHeader("Authorization")));
        return true;
    }
}
