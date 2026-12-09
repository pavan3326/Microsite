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
    }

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
