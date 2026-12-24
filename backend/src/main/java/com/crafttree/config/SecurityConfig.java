package com.crafttree.config;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.access.hierarchicalroles.RoleHierarchy;
import org.springframework.security.access.hierarchicalroles.RoleHierarchyImpl;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

import com.crafttree.repository.UserRepository;
import com.crafttree.service.RateLimiterService;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthFilter jwtAuthFilter;
    private final UserRepository userRepository;
    private final RateLimiterService rateLimiterService;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
            .csrf(csrf -> csrf.disable())
            .cors(Customizer.withDefaults())
            .authorizeHttpRequests(auth -> auth
                // Admin-only API surface (must come BEFORE the public GET rule below)
                .requestMatchers("/api/admin/**").hasRole("ADMIN")
                // Actuator: health ommaviy (uptime/probe), qolgan endpoint'lar faqat admin
                .requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info").permitAll()
                .requestMatchers("/actuator/**").hasRole("ADMIN")
                // Foydalanuvchi o'z "admin huquqi" arizasini boshqaradi — autentifikatsiya shart.
                // GET'lar ham himoyalanishi uchun quyidagi umumiy GET permitAll'dan OLDIN turadi.
                .requestMatchers("/api/access-requests/**").authenticated()
                // Foydalanuvchining shaxsiy bildirishnomalari — autentifikatsiya shart (GET ham).
                .requestMatchers("/api/notifications/**").authenticated()
                // Foydalanuvchining sevimlilari — autentifikatsiya shart (GET ham).
                .requestMatchers("/api/favorites/**").authenticated()
                // Foydalanuvchining narx bildirishnomalari shartlari — autentifikatsiya shart (GET ham).
                .requestMatchers("/api/price-alerts/**").authenticated()
                // Foydali yo'llar haqida bildirishnoma sozlamasi — autentifikatsiya shart (GET ham).
                .requestMatchers("/api/route-alerts/**").authenticated()
                .requestMatchers("/api/order-watch/**").authenticated()
                .requestMatchers("/api/bot-watch/**").authenticated()
                // Telegram webhook'i: Telegram JWT'siz chaqiradi — maxfiy sarlavha TelegramController'da
                // tekshiriladi. Material prevyu rasmlari ham ochiq (Telegram kesh/preview uchun).
                // Qolgan /api/telegram/** — foydalanuvchining o'zi (GET ham).
                .requestMatchers(HttpMethod.POST, "/api/telegram/webhook").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/telegram/media/**").permitAll()
                .requestMatchers("/api/telegram/**").authenticated()
                // Foydalanuvchining inventari — autentifikatsiya shart (GET ham).
                .requestMatchers("/api/inventory/**").authenticated()
                // Foydalanuvchining o'yin kontraktlari — autentifikatsiya shart (GET ham).
                .requestMatchers("/api/contracts/**").authenticated()
                // Market narxlari: recorder JWT emas, X-Market-Token bilan yuboradi — token
                // MarketController'da tekshiriladi. O'qish — faqat kirgan foydalanuvchilar uchun.
                .requestMatchers(HttpMethod.POST, "/api/market/snapshots").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/market/storage").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/market/bases/names").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/market/bases/seen").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/market/wallet").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/market/deals").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/market/recorder/heartbeat").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/market/map/chunks").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/market/map/bots").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/market/map/bots/live").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/market/map/mining").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/market/contracts").permitAll()
                .requestMatchers("/api/market/**").authenticated()
                // Public endpoints
                .requestMatchers(HttpMethod.GET, "/api/**").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/auth/**").permitAll()
                .requestMatchers("/swagger-ui/**", "/api-docs/**", "/swagger-ui.html").permitAll()
                .requestMatchers("/uploads/**").permitAll()
                // WebSocket + Chat
                .requestMatchers("/ws/**").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/chat/**").permitAll()
                // Kraft rejasi — autentifikatsiyalangan foydalanuvchi (admin-only POST items'dan OLDIN turishi shart)
                .requestMatchers(HttpMethod.POST, "/api/items/*/craft-plan").authenticated()
                // Admin endpoints — items
                .requestMatchers(HttpMethod.PUT, "/api/items/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.POST, "/api/items/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.DELETE, "/api/items/**").hasRole("ADMIN")
                // Admin endpoints — categories
                .requestMatchers(HttpMethod.POST, "/api/categories/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.PUT, "/api/categories/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.DELETE, "/api/categories/**").hasRole("ADMIN")
                // Admin endpoints — tags
                .requestMatchers(HttpMethod.POST, "/api/tags/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.PUT, "/api/tags/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.DELETE, "/api/tags/**").hasRole("ADMIN")
                // Admin endpoints — game versions
                .requestMatchers(HttpMethod.POST, "/api/game-versions/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.PUT, "/api/game-versions/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.PATCH, "/api/game-versions/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.DELETE, "/api/game-versions/**").hasRole("ADMIN")
                .anyRequest().authenticated()
            )
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authenticationProvider(authenticationProvider())
            // Ikkala custom filter ham standart UsernamePasswordAuthenticationFilter'dan oldin.
            // (addFilterBefore'ning 2-argumenti Spring Security'ning ro'yxatdan o'tgan filtri
            //  bo'lishi shart — custom JwtAuthFilter.class bo'la olmaydi.)
            .addFilterBefore(new RateLimitFilter(rateLimiterService), UsernamePasswordAuthenticationFilter.class)
            .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public AuthenticationProvider authenticationProvider() {
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider();
        provider.setUserDetailsService(userDetailsService());
        provider.setPasswordEncoder(passwordEncoder());
        return provider;
    }

    @Bean
    public UserDetailsService userDetailsService() {
        return username -> userRepository.findByUsername(username)
                .orElseThrow(() -> new org.springframework.security.core.userdetails.UsernameNotFoundException("User not found"));
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }

    /**
     * Rol ierarxiyasi: SUPER_ADMIN > ADMIN > USER.
     * Spring Security 6.3+ da e'lon qilingan RoleHierarchy bean web (hasRole) va
     * method (@PreAuthorize) xavfsizligiga avtomatik qo'llaniladi — shuning uchun mavjud
     * hasRole("ADMIN") qoidalari SUPER_ADMIN uchun ham ishlaydi.
     */
    @Bean
    public RoleHierarchy roleHierarchy() {
        return RoleHierarchyImpl.withDefaultRolePrefix()
                .role("SUPER_ADMIN").implies("ADMIN")
                .role("ADMIN").implies("USER")
                .build();
    }
}
