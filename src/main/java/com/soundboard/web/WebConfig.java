package com.soundboard.web;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * The window loads its page from disk (origin "null") and talks to this backend on 127.0.0.1: CORS lets it, the token
 * (from the window, SOUNDBOARD_TOKEN) keeps every other page in a browser out.
 */
@Configuration
public class WebConfig implements WebMvcConfigurer {

    private final String token;

    public WebConfig(@Value("${soundboard.token:${SOUNDBOARD_TOKEN:}}") String token) {
        this.token = token;
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/**")
                .allowedOriginPatterns("*")
                .allowedMethods("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
                .allowedHeaders("*")
                .maxAge(3600);
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new TokenInterceptor(token)).addPathPatterns("/api/**");
    }
}
