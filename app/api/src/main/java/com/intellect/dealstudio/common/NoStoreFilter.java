package com.intellect.dealstudio.common;

import java.io.IOException;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Every API answer is shaped for the person asking: fields are hidden, read-only or editable by role, and the
 * access map differs per person. The ETag is the record's version, which is the same for everyone. Without this
 * filter a browser keeps a copy, revalidates it with If-None-Match, gets 304 and shows the next person signed in
 * on that browser the previous person's fields. Found on the bid set-up screens on 8 Dec 2026 (the commercial
 * reviewer saw the bid manager's read-only scale mapping); the same exposure existed on lines, line actions and
 * meetings.
 *
 * So every response under the API path carries Cache-Control: no-store (no browser copy, so no revalidation) and
 * Vary: Authorization (no shared cache may serve one person's answer to another). ETags still work for If-Match
 * on writes, which is what they are for here. Set before the chain so a controller can still choose otherwise.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class NoStoreFilter extends OncePerRequestFilter {

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().startsWith("/api/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        response.addHeader(HttpHeaders.VARY, HttpHeaders.AUTHORIZATION);
        chain.doFilter(request, response);
    }
}
