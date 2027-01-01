package br.dev.ledgerx.access;

import java.util.UUID;
import br.dev.ledgerx.ledger.BankApi;
import br.dev.ledgerx.ledger.Ledger;
import jakarta.servlet.Filter;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Bean;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockServletContext;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AccessTest {
    // Este contexto isolado não deve substituir o Ledger real no BankTest.
    @TestConfiguration
    @EnableWebMvc
    @EnableWebSecurity
    @Import({Security.class, BankApi.class})
    static class Web {
        // Nenhuma destas rotas pode abrir uma conexão. A fonte sem URL falha se for usada.
        @Bean Ledger ledger() {
            return new Ledger(JdbcClient.create(new DriverManagerDataSource()));
        }
    }

    @Test
    void loginCsrfScopeAndLogout() throws Exception {
        String password = UUID.randomUUID().toString();
        var environment = new MockEnvironment().withProperty("demo.ana", password)
                .withProperty("demo.leo", UUID.randomUUID().toString())
                .withProperty("demo.admin", UUID.randomUUID().toString());
        try (var context = new AnnotationConfigWebApplicationContext()) {
            context.setEnvironment(environment);
            context.setServletContext(new MockServletContext());
            context.register(Web.class);
            context.refresh();
            MockMvc api = MockMvcBuilders.webAppContextSetup(context)
                    .addFilters(context.getBean("springSecurityFilterChain", Filter.class)).build();
            var mapper = new ObjectMapper();
            api.perform(get("/api/accounts")).andExpect(status().isUnauthorized());
            var guest = api.perform(get("/api/session")).andExpect(status().isOk()).andReturn();
            var session = (MockHttpSession) guest.getRequest().getSession(false);
            String csrf = mapper.readTree(guest.getResponse().getContentAsString()).get("csrf").asString();
            api.perform(post("/api/login").session(session).param("username","ana").param("password",password))
                    .andExpect(status().isForbidden());
            api.perform(post("/api/login").session(session).header("X-CSRF-TOKEN",csrf)
                    .param("username","ana").param("password",UUID.randomUUID().toString()))
                    .andExpect(status().isUnauthorized());
            var logged = api.perform(post("/api/login").session(session).header("X-CSRF-TOKEN",csrf)
                    .param("username","ana").param("password",password))
                    .andExpect(status().isNoContent()).andReturn();
            session = (MockHttpSession) logged.getRequest().getSession(false);
            var current = api.perform(get("/api/session").session(session)).andExpect(status().isOk()).andReturn();
            var info = mapper.readTree(current.getResponse().getContentAsString());
            assertEquals("ana", info.get("login").asString());
            assertFalse(info.get("admin").asBoolean());
            String token = info.get("csrf").asString();
            api.perform(post("/api/transfers/{id}/reversal", UUID.randomUUID()).session(session)
                    .header("Idempotency-Key",UUID.randomUUID().toString()).header("X-CSRF-TOKEN",token))
                    .andExpect(status().isForbidden());
            api.perform(post("/api/logout").session(session).header("X-CSRF-TOKEN",token))
                    .andExpect(status().isNoContent());
            assertTrue(session.isInvalid());
        }
    }
}
