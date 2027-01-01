package br.dev.ledgerx.access;

import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import org.springframework.web.filter.OncePerRequestFilter;

final class Throttle extends OncePerRequestFilter {
    private final Map<String,Integer> counters = new HashMap<>();
    private long minute;

    private synchronized boolean allowed(String address, boolean login) {
        long current = System.currentTimeMillis() / 60000;
        if (minute != current) {
            counters.clear();
            minute = current;
        }
        String key = (login ? "login:" : "api:") + address;
        if (counters.size() >= 10000 && !counters.containsKey(key)) return false;
        return counters.merge(key, 1, Integer::sum) <= (login ? 30 : 6000);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        if (req.getRequestURI().startsWith("/api/")) {
            if (!allowed(req.getRemoteAddr(),req.getRequestURI().equals("/api/login"))) {
                res.setHeader("Retry-After","60");
                Security.reject(res,429,"LIMIT");
                return;
            }
            if ("POST".equals(req.getMethod()) && (req.getContentLengthLong()>4096 ||
                    req.getHeader("Transfer-Encoding") != null)) {
                Security.reject(res,413,"INVALID");
                return;
            }
        }
        chain.doFilter(req,res);
    }
}
