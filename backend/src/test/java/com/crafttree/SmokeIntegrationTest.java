package com.crafttree;

import com.crafttree.dto.MarketHubStatsDto;
import com.crafttree.dto.MarketItemStatsDto;
import com.crafttree.service.MarketService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Kontekstni to'liq ko'taradigan yagona integratsiya testi — real PostgreSQL (Testcontainers) bilan.
 * Bu unit testlar tuta olmaydigan butun bir sinf xatolarni qamrab oladi:
 * security filtr zanjirining noto'g'ri qurilishi (filtr-tartibi boot bug), Flyway migratsiyalarining
 * yaroqsizligi, {@code ddl-auto: validate} nomuvofiqligi, bean DI muammolari, security qoidalari.
 * <p>
 * {@code disabledWithoutDocker = true}: Docker bo'lmagan muhitda (masalan, lokal, daemon o'chiq)
 * avtomatik o'tkazib yuboriladi; CI'da (Docker mavjud) to'liq ishlaydi.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers(disabledWithoutDocker = true)
class SmokeIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    TestRestTemplate rest;

    @Autowired
    MarketService marketService;

    @Autowired
    JdbcTemplate jdbc;

    @Test
    void contextLoads() {
        // Kontekst ko'tarilishining o'zi sinov: SecurityFilterChain, barcha bean'lar,
        // Flyway V1..V22 real PostgreSQL'da, Hibernate validate.
    }

    @Test
    void healthIsUp() {
        var res = rest.getForEntity("/actuator/health", String.class);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void publicItemListAccessible() {
        var res = rest.getForEntity("/api/items", String.class);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void adminEndpointBlockedWithoutAuth() {
        var res = rest.getForEntity("/api/admin/stats", String.class);
        assertThat(res.getStatusCode()).isIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
    }

    @Test
    void favoritesRequireAuth() {
        var res = rest.getForEntity("/api/favorites", String.class);
        assertThat(res.getStatusCode()).isIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
    }

    @Test
    void contractsRequireAuth() {
        var res = rest.getForEntity("/api/contracts", String.class);
        assertThat(res.getStatusCode()).isIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
    }

    @Test
    void loginWithBadCredentialsReturns401() {
        var res = rest.postForEntity("/api/auth/login",
                Map.of("username", "nosuchuser", "password", "wrong"), String.class);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void marketReadRequiresLogin() {
        var res = rest.getForEntity("/api/market/bases", String.class);
        assertThat(res.getStatusCode()).isIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
    }

    @Test
    void marketIngestRejectsMissingToken() {
        var body = Map.of(
                "baseId", "d1a00000-0000-4000-8000-000000000003",
                "capturedAt", "2026-01-01T00:00:00Z",
                "source", "capture",
                "items", java.util.List.of(Map.of(
                        "code", "Zircon",
                        "asks", java.util.List.of(Map.of("price", 65.0)),
                        "bids", java.util.List.of())));
        var res = rest.postForEntity("/api/market/snapshots", body, String.class);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void marketStatsRequiresLogin() {
        var res = rest.getForEntity("/api/market/stats", String.class);
        assertThat(res.getStatusCode()).isIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
    }

    /** Statistika SQL'i real PostgreSQL'da: davrdan oldingi holat, bo'sh snapshot, oxirgi kuzatuv. */
    @Test
    void marketStatsReadsSnapshotsFromDatabase() {
        String base = "57a75000-0000-4000-8000-000000000001";
        Instant now = Instant.now();
        jdbc.update("INSERT INTO market_bases (id, name, last_seen_at) VALUES (?, 'Stats', ?)", base, ts(now));
        long before = snapshot(base, now.minus(Duration.ofDays(10)));
        long inside = snapshot(base, now.minus(Duration.ofDays(2)));
        snapshot(base, now.minus(Duration.ofDays(1))); // bo'sh: narxlar shu yerda tugaydi
        price(before, base, now.minus(Duration.ofDays(10)), 100.0, 90.0);
        price(inside, base, now.minus(Duration.ofDays(2)), 120.0, 90.0);

        MarketHubStatsDto hub = marketService.stats(7).stream()
                .filter(h -> h.baseId().equals(base)).findFirst().orElseThrow();
        assertThat(hub.snapshots()).isEqualTo(2);
        assertThat(hub.hours()).isBetween(167.9, 168.1);
        MarketItemStatsDto zircon = hub.items().get(0);
        // Davr boshidan 5 kun 100, keyin 1 kun 120 — mediana snapshotlar soni emas, vaqt bo'yicha
        assertThat(zircon.typicalAsk()).isEqualTo(100.0);
        assertThat(zircon.hours()).isBetween(143.9, 144.1);
        assertThat(zircon.askMoves()).isEqualTo(1);
        assertThat(zircon.bidMoves()).isZero();
    }

    private long snapshot(String base, Instant at) {
        return jdbc.queryForObject("INSERT INTO market_snapshots (base_id, captured_at, source) "
                + "VALUES (?, ?, 'capture') RETURNING id", Long.class, base, ts(at));
    }

    private void price(long snapshot, String base, Instant at, double ask, double bid) {
        jdbc.update("INSERT INTO market_prices (snapshot_id, base_id, captured_at, item_code, best_ask, best_bid, "
                + "ask_volume_kg, bid_volume_kg) VALUES (?, ?, ?, 'Zircon', ?, ?, 10, 10)",
                snapshot, base, ts(at), ask, bid);
    }

    private static OffsetDateTime ts(Instant i) {
        return OffsetDateTime.ofInstant(i, ZoneOffset.UTC);
    }
}
