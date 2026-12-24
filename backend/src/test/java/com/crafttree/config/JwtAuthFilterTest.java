package com.crafttree.config;

import com.crafttree.entity.User;
import com.crafttree.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.CannotCreateTransactionException;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class JwtAuthFilterTest {

    private final JwtService jwtService = mock(JwtService.class);
    private final UserRepository userRepository = mock(UserRepository.class);
    private final JwtAuthFilter filter = new JwtAuthFilter(jwtService, userRepository);
    private final MockHttpServletResponse response = new MockHttpServletResponse();
    private final MockFilterChain chain = new MockFilterChain();

    @BeforeEach
    void setUp() {
        when(jwtService.extractUsername("yaroqli")).thenReturn("demo");
        when(jwtService.extractUsername("buzilgan")).thenThrow(new IllegalArgumentException("token"));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private void run(String token) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/auth/me");
        request.addHeader("Authorization", "Bearer " + token);
        filter.doFilter(request, response, chain);
    }

    @Test
    void databaseOutageIsNotRejectedToken() throws Exception {
        when(userRepository.findByUsername("demo")).thenThrow(new CannotCreateTransactionException("ulanish yo'q"));
        run("yaroqli");
        assertThat(response.getStatus()).isEqualTo(503);
        assertThat(response.getContentAsString()).contains("DATABASE_UNAVAILABLE");
        assertThat(chain.getRequest()).isNull();
    }

    @Test
    void queryFailureIsNotRejectedToken() throws Exception {
        when(userRepository.findByUsername("demo")).thenThrow(new DataAccessResourceFailureException("uzildi"));
        run("yaroqli");
        assertThat(response.getStatus()).isEqualTo(503);
        assertThat(chain.getRequest()).isNull();
    }

    @Test
    void invalidTokenContinuesAnonymously() throws Exception {
        run("buzilgan");
        assertThat(chain.getRequest()).isNotNull();
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
    }

    @Test
    void validTokenAuthenticates() throws Exception {
        User user = mock(User.class);
        when(user.isEnabled()).thenReturn(true);
        when(userRepository.findByUsername("demo")).thenReturn(Optional.of(user));
        when(jwtService.isTokenValid(any(), any())).thenReturn(true);
        run("yaroqli");
        assertThat(chain.getRequest()).isNotNull();
        assertThat(SecurityContextHolder.getContext().getAuthentication().getPrincipal()).isSameAs(user);
    }
}
