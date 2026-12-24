package com.crafttree;

import com.crafttree.dto.GameContractsRequest;
import com.crafttree.dto.MarketHubStatsDto;
import com.crafttree.dto.MarketItemStatsDto;
import com.crafttree.dto.MiningProfileDto;
import com.crafttree.dto.MiningProfileRequest;
import com.crafttree.entity.User;
import com.crafttree.migration.V48__Map_chunk_summaries;
import com.crafttree.service.GameContractService;
import com.crafttree.service.GameMiningProfileService;
import com.crafttree.service.MapBlockService;
import com.crafttree.service.MarketService;
import org.flywaydb.core.api.migration.Context;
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

import javax.sql.DataSource;
import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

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
    GameMiningProfileService miningService;

    @Autowired
    GameContractService contractStates;

    @Autowired
    MapBlockService blockService;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    DataSource dataSource;

    @Autowired
    V48__Map_chunk_summaries migration;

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

    @Test
    void miningProfileRequiresTokenOrLogin() {
        var read = rest.getForEntity("/api/market/map/mining", String.class);
        assertThat(read.getStatusCode()).isIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
        var body = Map.of("capturedAt", "2026-12-01T00:00:00Z",
                "skills", List.of(), "bots", List.of());
        var write = rest.postForEntity("/api/market/map/mining", body, String.class);
        assertThat(write.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    /** V49: real PostgreSQL'da saqlanib o'qiladi, eskirog'i yangisini bosmaydi. */
    @Test
    void miningProfileKeepsNewest() {
        Long id = jdbc.queryForObject("INSERT INTO users (username, password_hash, referral_code) "
                + "VALUES ('miner', 'x', 'MINER001') RETURNING id", Long.class);
        User user = User.builder().id(id).username("miner").build();
        assertThat(miningService.get(user)).isEqualTo(new MiningProfileDto(null, List.of(), List.of()));

        Instant at = Instant.parse("2026-12-01T10:00:00Z");
        var bot = new MiningProfileDto.Bot(UUID.randomUUID(), 4.0, 1.1, "Impactor", "BodyCargo",
                List.of(new MiningProfileDto.ItemMult("Quartz", 1.5)));
        var skill = new MiningProfileDto.Skill("Mining", 135, 2.0484);
        assertThat(miningService.ingest(user, new MiningProfileRequest(at, List.of(skill), List.of(bot))).saved())
                .isEqualTo(1);
        assertThat(miningService.ingest(user, new MiningProfileRequest(at.minusSeconds(60), List.of(), List.of()))
                .skipped()).isEqualTo(1);
        assertThat(miningService.get(user)).isEqualTo(new MiningProfileDto(at, List.of(skill), List.of(bot)));

        jdbc.update("DELETE FROM users WHERE id = ?", id);
        assertThat(miningService.get(user).capturedAt()).isNull();
    }

    @Test
    void gameContractsRequireTokenOrLogin() {
        var read = rest.getForEntity("/api/contracts/game", String.class);
        assertThat(read.getStatusCode()).isIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
        var body = Map.of("capturedAt", "2026-12-01T00:00:00Z", "offers", List.of(), "active", List.of(),
                "totals", List.of(), "mine", List.of());
        var write = rest.postForEntity("/api/market/contracts", body, String.class);
        assertThat(write.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    /** V50: real PostgreSQL'da saqlanadi, eskirog'i bosmaydi, muddati yaqini eslatma uchun topiladi. */
    @Test
    void gameContractsKeepNewestAndFindDeadlines() {
        Long id = jdbc.queryForObject("INSERT INTO users (username, password_hash, referral_code) "
                + "VALUES ('trader', 'x', 'TRADER01') RETURNING id", Long.class);
        User user = User.builder().id(id).username("trader").build();
        assertThat(contractStates.get(user).capturedAt()).isNull();

        Instant at = Instant.parse("2026-12-01T10:00:00Z");
        Instant deadline = at.plusSeconds(5 * 3600);
        var active = new GameContractsRequest.Active("Marex", "SolarFarm", "SetAnchors", 1, 2, UUID.randomUUID(),
                List.of(new GameContractsRequest.Amount("Quartz", 50)), List.of(), 2500, 1, 4, 10, 5, -7, at, deadline,
                0, 0, 3, true, "Base", 0, 0, List.of(), false);
        assertThat(contractStates.ingest(user, contracts(at, List.of(active))).saved()).isEqualTo(1);
        assertThat(contractStates.ingest(user, contracts(at.minusSeconds(60), List.of())).skipped()).isEqualTo(1);
        assertThat(contractStates.get(user).active()).singleElement()
                .satisfies(c -> assertThat(c.instanceId()).isEqualTo(active.instanceId()));

        assertThat(contractStates.upcoming(at, at.plusSeconds(24 * 3600))).singleElement()
                .satisfies(u -> assertThat(u.userId()).isEqualTo(id));
        assertThat(contractStates.upcoming(at, at.plusSeconds(3600))).isEmpty();

        assertThat(contractStates.ingest(user, contracts(at.plusSeconds(60), List.of())).saved()).isEqualTo(1);
        assertThat(contractStates.upcoming(at, at.plusSeconds(24 * 3600))).isEmpty();
        jdbc.update("DELETE FROM users WHERE id = ?", id);
        assertThat(contractStates.get(user).capturedAt()).isNull();
    }

    private static GameContractsRequest contracts(Instant at, List<GameContractsRequest.Active> active) {
        return new GameContractsRequest(at, List.of(), active, List.of(), List.of(), null, null, false, null, 0);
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

    /** V48: eski kodlar bilan yozilgan ustunlar real PostgreSQL'da hujayralardan qayta hisoblanadi. */
    @Test
    void mapSummariesAreRecomputed() throws Exception {
        byte[] terrain = new byte[1024];
        byte[] visible = new byte[1024];
        Arrays.fill(terrain, (byte) 24);
        Arrays.fill(visible, (byte) 24);
        Arrays.fill(visible, 0, 256, (byte) 1);
        Instant at = Instant.parse("2026-12-20T10:00:00.123456Z");
        for (int cx = 9000; cx < 9002; cx++) {
            jdbc.update("INSERT INTO game_map_chunks (cx, cy, terrain, visible, dominant, explored, rocks, captured_at) "
                    + "VALUES (?, 1, ?, ?, 0, 75, 0, ?)", cx, terrain, visible, ts(at));
            jdbc.update("INSERT INTO game_map_chunk_versions (cx, cy, captured_at, terrain, visible, dominant, explored, "
                    + "rocks) VALUES (?, 1, ?, ?, ?, 0, 75, 0)", cx, ts(at), terrain, visible);
        }
        assertThat(jdbc.queryForObject("SELECT count(version) FROM flyway_schema_history WHERE version = '48' AND success",
                Integer.class)).isEqualTo(1);

        try (Connection db = dataSource.getConnection()) {
            db.setAutoCommit(false);
            Context ctx = mock(Context.class);
            when(ctx.getConnection()).thenReturn(db);
            migration.migrate(ctx);
            db.commit();
        }

        for (String table : new String[]{"game_map_chunks", "game_map_chunk_versions"}) {
            assertThat(jdbc.queryForList("SELECT dominant || ',' || explored || ',' || rocks FROM " + table
                    + " WHERE cx IN (9000, 9001) AND cy = 1", String.class)).containsExactly("24,25,512", "24,25,512");
        }
    }

    /** Bloklar so'rovi haqiqiy PostgreSQL'da: jins maskasi (bit amali) va hudud chegarasi. */
    @Test
    void oreBlocksAreFound() {
        byte[] rock = new byte[1024];
        Arrays.fill(rock, (byte) 25);
        Instant at = Instant.parse("2026-12-24T10:00:00Z");
        for (int cy = 0; cy < 4; cy++) {
            for (int cx = 8000; cx < 8008; cx++) {
                jdbc.update("INSERT INTO game_map_chunks (cx, cy, terrain, visible, dominant, explored, rocks, captured_at) "
                        + "VALUES (?, ?, ?, ?, 25, 0, ?, ?)", cx, cy, rock, rock, 1 << (25 - 15), ts(at));
            }
        }
        var all = blockService.find(25, "4x3", 256_000, 0, new MapBlockService.Area(8000, 0, 8007, 3));
        var half = blockService.find(25, "4x3", 256_000, 0, new MapBlockService.Area(8000, 0, 8003, 3));
        assertThat(half.total()).isBetween(140, 165);
        assertThat(all.total()).isBetween(2 * half.total(), 2 * half.total() + 10);
        assertThat(all.blocks().get(0)[4]).isEqualTo(at.toEpochMilli());
        // shu yerda faqat silikat bor
        assertThat(blockService.find(22, "4x3", 0, 0, new MapBlockService.Area(8000, 0, 8007, 3)).total()).isZero();

        var res = rest.getForEntity("/api/market/map/blocks?rock=25&shape=4x3&x=0&y=0", String.class);
        assertThat(res.getStatusCode()).isIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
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
