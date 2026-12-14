package com.soundboard.web;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

import org.springframework.web.servlet.HandlerInterceptor;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Only the window that started this backend may use it: header X-Soundboard-Token, or ?token= for media the page loads
 * by URL (images). No token configured (started by hand with mvn spring-boot:run): open, it listens on 127.0.0.1 only.
 */
class TokenInterceptor implements HandlerInterceptor {

    private final byte[] token;

    TokenInterceptor(String token) {
        this.token = token == null || token.isBlank() ? null : token.getBytes(StandardCharsets.UTF_8);
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (token == null || "OPTIONS".equals(request.getMethod())) return true;
        String given = request.getHeader("X-Soundboard-Token");
        if (given == null) given = request.getParameter("token");
        if (given != null && MessageDigest.isEqual(token, given.getBytes(StandardCharsets.UTF_8))) return true;
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        return false;
    }
}
