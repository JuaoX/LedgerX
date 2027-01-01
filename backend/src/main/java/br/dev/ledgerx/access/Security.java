package br.dev.ledgerx.access;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CsrfFilter;

@Configuration
class Security {
    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    UserDetailsService users(PasswordEncoder encoder, @Value("${demo.ana}") String ana, @Value("${demo.leo}") String leo,
                             @Value("${demo.admin}") String admin) {
        if (List.of(ana,leo,admin).stream().anyMatch(p -> p.length()<12 || p.length()>72))
            throw new IllegalStateException("Credenciais de demonstração inválidas");
        return new InMemoryUserDetailsManager(
            User.withUsername("ana").password(encoder.encode(ana)).roles("USER").build(),
            User.withUsername("leo").password(encoder.encode(leo)).roles("USER").build(),
            User.withUsername("admin").password(encoder.encode(admin)).roles("ADMIN").build());
    }

    @Bean
    SecurityFilterChain web(HttpSecurity http) throws Exception {
        return http
            .addFilterBefore(new Throttle(), CsrfFilter.class)
            .requestCache(c -> c.disable())
            .headers(h -> h.contentSecurityPolicy(p -> p.policyDirectives(
                "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")))
            .authorizeHttpRequests(a -> a
                .requestMatchers("/api/session","/api/login","/actuator/health","/actuator/prometheus").permitAll()
                .requestMatchers("/api/transfers/*/reversal").hasRole("ADMIN")
                .requestMatchers("/api/**").authenticated()
                .anyRequest().permitAll())
            .exceptionHandling(e -> e
                .authenticationEntryPoint((req,res,ex) -> reject(res,401,"SESSION"))
                .accessDeniedHandler((req,res,ex) -> reject(res,403,"FORBIDDEN")))
            .formLogin(f -> f.loginProcessingUrl("/api/login")
                .successHandler((req,res,auth) -> res.setStatus(204))
                .failureHandler((req,res,err) -> reject(res,401,"CREDENTIALS")))
            .logout(l -> l.logoutUrl("/api/logout")
                .logoutSuccessHandler((req,res,auth) -> res.setStatus(204)))
            .build();
    }

    static void reject(HttpServletResponse res, int status, String code) throws IOException {
        res.setStatus(status);
        res.setContentType("application/json");
        res.getWriter().write("{\"code\":\"" + code + "\"}");
    }
}
