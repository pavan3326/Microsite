package com.intellect.dealstudio.config;

import java.time.Clock;
import java.time.Duration;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.MethodParameter;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import com.intellect.dealstudio.iam.AuthInterceptor;
import com.intellect.dealstudio.iam.AuthProvider;
import com.intellect.dealstudio.iam.Caller;
import com.intellect.dealstudio.iam.DemoAuthProvider;
import com.intellect.dealstudio.iam.OidcAuthProvider;

/** Wiring: which sign-in provider runs, the auth interceptor on /api, and Caller as a controller argument. */
@Configuration
public class WebConfig implements WebMvcConfigurer {

    public static final String API = "/api/ds/v1";

    private final AuthInterceptor auth;

    public WebConfig(AuthInterceptor auth) {
        this.auth = auth;
    }

    @Bean
    public static Clock clock() {
        return Clock.systemUTC();
    }

    @Bean
    public static AuthProvider authProvider(@Value("${dealstudio.auth.mode:demo}") String mode,
                                            @Value("${dealstudio.auth.demo-secret:}") String secret,
                                            @Value("${dealstudio.auth.token-hours:8}") long hours) {
        return switch (mode) {
            case "demo" -> new DemoAuthProvider(secret, Duration.ofHours(hours), Clock.systemUTC());
            case "oidc" -> new OidcAuthProvider();
            default -> throw new IllegalStateException("dealstudio.auth.mode must be demo or oidc, not " + mode);
        };
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(auth)
                .addPathPatterns("/api/**")
                .excludePathPatterns(API + "/session/actions/demo-sign-in",
                        // The deal room's guests sign in by link; the room package resolves them (V150).
                        API + "/rooms/**", API + "/guest-session", API + "/guest-session/**");
        // DEF-003 (11-Dec-2026): two staff endpoints live under /rooms/** (the editorial template list and
        // compose-editorial, QuickPursuitAndComposerController). The guest exclusion above skipped them too, so their
        // Caller was always null and every staff persona got 403. We resolve the staff caller on exactly these two
        // paths and nowhere else under /rooms: no guest route gains staff access, and a guest token on these paths is
        // refused by CallerService (401) because only staff tokens verify there. No guest route is named
        // "templates" or "compose-editorial", so the patterns cannot catch a guest page.
        registry.addInterceptor(auth)
                .addPathPatterns(STAFF_ROOM_PATHS);
    }

    /** DEF-003: staff-only endpoints that share the guest /rooms prefix. Keep this list exact, never a wildcard. */
    public static final String[] STAFF_ROOM_PATHS = {API + "/rooms/templates", API + "/rooms/*/compose-editorial"};

    @Override
    public void addArgumentResolvers(List<HandlerMethodArgumentResolver> resolvers) {
        resolvers.add(new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter p) {
                return Caller.class.equals(p.getParameterType());
            }

            @Override
            public Object resolveArgument(MethodParameter p, ModelAndViewContainer m, NativeWebRequest req,
                                          WebDataBinderFactory b) {
                return req.getAttribute(AuthInterceptor.CALLER, RequestAttributes.SCOPE_REQUEST);
            }
        });
    }
}
