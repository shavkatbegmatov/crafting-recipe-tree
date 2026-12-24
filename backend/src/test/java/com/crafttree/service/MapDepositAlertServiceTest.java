package com.crafttree.service;

import com.crafttree.dto.BotTelemetryDto;
import com.crafttree.dto.MapBotsLiveDto;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.User;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

import java.sql.ResultSet;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

import static com.crafttree.dto.MapChunksIngestRequest.CELLS;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MapDepositAlertServiceTest {

    @Mock
    JdbcTemplate jdbc;

    @Mock
    NotificationService notificationService;

    @InjectMocks
    MapDepositAlertService service;

    private static final Instant NOW = Instant.parse("2026-12-15T10:00:00Z");
    private final User owner = User.builder().id(1L).username("pilot").build();

    private static byte[] fill(int code) {
        byte[] b = new byte[CELLS];
        Arrays.fill(b, (byte) code);
        return b;
    }

    /** Bazadagi istalgan chunk — shu jinslar, hech qayeri qazilmagan. */
    @SuppressWarnings("unchecked")
    private void stubChunk(byte[] terrain) throws Exception {
        ResultSet rs = mock(ResultSet.class);
        when(rs.getBytes(1)).thenReturn(terrain);
        when(rs.getBytes(2)).thenReturn(fill(GameMapService.DARKNESS));
        when(jdbc.query(anyString(), any(RowMapper.class), anyInt(), anyInt()))
                .thenAnswer(inv -> {
                    RowMapper<?> rm = inv.getArgument(1);
                    return List.of(rm.mapRow(rs, 0));
                });
    }

    @Test
    @DisplayName("onNewChunks — yirik noyob kon topilganda bir marta xabar, sovish paytida takror yo'q")
    void notifiesOnNewRichChunksWithCooldown() throws Exception {
        byte[] dense = fill(11);
        Arrays.fill(dense, 0, 200, (byte) 24); // DenseOre = 24 (>= 120)
        byte[] hidden = fill(GameMapService.DARKNESS);

        byte[] cryo = fill(11);
        Arrays.fill(cryo, 0, 150, (byte) 29); // CryoIce = 29 (>= 120)

        List<MapDepositAlertService.ChunkSummary> chunks = List.of(
                new MapDepositAlertService.ChunkSummary(10, 10, dense, hidden),
                new MapDepositAlertService.ChunkSummary(11, 10, cryo, hidden));

        assertThat(service.onNewChunks(owner, chunks, NOW)).isEqualTo(2);
        // Xuddi shu tile uchun sovish ichida qayta xabar yo'q
        assertThat(service.onNewChunks(owner, chunks, NOW.plusSeconds(60))).isZero();
        // 30 daqiqadan keyin yana xabar beradi
        assertThat(service.onNewChunks(owner, chunks, NOW.plusSeconds(31 * 60L))).isEqualTo(2);

        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService, times(4)).notifyUser(eq(owner), eq(NotificationType.MAP_DEPOSIT_ALERT), isNull(),
                anyString(), params.capture());
        JsonNode first = new ObjectMapper().readTree(params.getAllValues().get(0));
        assertThat(first.get("trigger").asText()).isEqualTo("chunk");
        assertThat(first.get("rockKey").asText()).isEqualTo("denseOre");
        assertThat(first.get("satellite").asText()).isEqualTo("corda");
    }

    @Test
    @DisplayName("checkLiveBots — bot boy kon yonida bo'lsa xabar, bazada tursa jim")
    void notifiesWhenLiveBotNearDepositAndSkipsDocked() throws Exception {
        byte[] silicate = fill(16);
        for (int dy = -1; dy <= 1; dy++) {
            for (int dx = -1; dx <= 1; dx++) {
                silicate[(16 + dy) * 32 + (16 + dx)] = 25; // SilicateRock
            }
        }
        stubChunk(silicate);

        UUID bot1 = UUID.fromString("3f09f548-7377-4210-8211-8f1b1ac15c80");
        UUID bot2 = UUID.fromString("4f09f548-7377-4210-8211-8f1b1ac15c81");
        long tMs = NOW.toEpochMilli();
        // callirrhoe (Каллирроя): chunk (162, 686) -> world (5200, 21968)
        int wx = 162 * 32 + 16;
        int wy = 686 * 32 + 16;
        BotTelemetryDto docked = new BotTelemetryDto(null, null, null, null, "dia", "Dia", null, null, "docked", null);

        int sent = service.checkLiveBots(owner, List.of(
                new MapBotsLiveDto.Bot(bot1, "Bot 1", tMs, wx, wy, List.of(), null),
                new MapBotsLiveDto.Bot(bot2, "Bot 2", tMs, wx, wy, List.of(), docked)), NOW);
        assertThat(sent).isEqualTo(1);
        // Takror tekshirishda sovish ishlaydi (keshdan olinadi, xabar yuborilmaydi)
        assertThat(service.checkLiveBots(owner, List.of(
                new MapBotsLiveDto.Bot(bot1, "Bot 1", tMs, wx, wy, List.of(), null)), NOW.plusSeconds(30))).isZero();

        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService, times(1)).notifyUser(eq(owner), eq(NotificationType.MAP_DEPOSIT_ALERT), isNull(),
                eq("/map?x=" + wx + "&y=" + wy + "&z=6"), params.capture());
        JsonNode p = new ObjectMapper().readTree(params.getValue());
        assertThat(p.get("trigger").asText()).isEqualTo("bot");
        assertThat(p.get("botName").asText()).isEqualTo("Bot 1");
        assertThat(p.get("rockKey").asText()).isEqualTo("silicateRock");
        assertThat(p.get("satellite").asText()).isEqualTo("callirrhoe");
    }

    @Test
    @DisplayName("qazib olingan joy kon emas: tunnel tubidagi jins va BackWorn haqida xabar yo'q")
    void ignoresMinedOutCells() {
        // yarmi qazib olingan zich ruda (tubi — 24), turgani — oddiy regolit
        byte[] visible = fill(17);
        Arrays.fill(visible, 0, 512, (byte) GameMapService.EMPTY);
        // tubi BackWorn (44) — ilgari "Protofluid" deb xabar berilardi
        assertThat(service.onNewChunks(owner, List.of(
                new MapDepositAlertService.ChunkSummary(10, 10, fill(24), visible),
                new MapDepositAlertService.ChunkSummary(30, 10, fill(44), visible)), NOW)).isZero();
        verifyNoInteractions(notificationService);
    }

    @Test
    @DisplayName("protofluid haqida ham xabar bor, lekin yonidagi haqiqiy kon undan ustun")
    void protofluidYieldsToRealDeposits() throws Exception {
        byte[] pool = fill(11);
        Arrays.fill(pool, 0, 600, (byte) 45);
        byte[] dense = fill(11);
        Arrays.fill(dense, 0, 200, (byte) 24);
        byte[] hidden = fill(GameMapService.DARKNESS);
        assertThat(service.onNewChunks(owner, List.of(
                new MapDepositAlertService.ChunkSummary(81, 95, pool, hidden),
                new MapDepositAlertService.ChunkSummary(82, 95, dense, hidden)), NOW)).isEqualTo(2);

        // botning chap tomoni protofluid, o'ng tomoni silikat (5×5 doirada)
        byte[] mixed = fill(45);
        for (int y = 0; y < 32; y++) {
            Arrays.fill(mixed, y * 32 + 16, y * 32 + 32, (byte) 25);
        }
        stubChunk(mixed);
        UUID id = UUID.fromString("3f09f548-7377-4210-8211-8f1b1ac15c80");
        long t = NOW.toEpochMilli();
        int x = 81 * 32;
        int y = 95 * 32 + 16;
        assertThat(service.checkLiveBots(owner, List.of(
                new MapBotsLiveDto.Bot(id, "Bot 1", t, x + 15, y, List.of(), null)), NOW)).isEqualTo(1);
        assertThat(service.checkLiveBots(owner, List.of(
                new MapBotsLiveDto.Bot(id, "Bot 1", t, x + 5, y, List.of(), null)), NOW)).isEqualTo(1);

        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService, times(4)).notifyUser(eq(owner), eq(NotificationType.MAP_DEPOSIT_ALERT), isNull(),
                anyString(), params.capture());
        List<String> rocks = new ArrayList<>();
        for (String json : params.getAllValues()) {
            rocks.add(new ObjectMapper().readTree(json).get("rockKey").asText());
        }
        assertThat(rocks).containsExactly("denseOre", "protofluid", "silicateRock", "protofluid");
    }

    @Test
    @DisplayName("protofluid xabarida o'rnida kutilayotgan jinslar bor, oddiy kon xabarida yo'q")
    void protofluidForecast() throws Exception {
        byte[] hidden = fill(GameMapService.DARKNESS);
        byte[] pool = fill(11);
        Arrays.fill(pool, 0, 200, (byte) 45);
        Arrays.fill(pool, 200, 500, (byte) 28);
        Arrays.fill(pool, 500, 600, (byte) 17);
        Arrays.fill(pool, 600, 620, (byte) 24); // 5% — aytilmaydi
        assertThat(MapDepositAlertService.likelyRocks(pool, hidden)).containsExactly("carbonaceousRock", "regolith");

        // jinsi deyarli yo'q (эгидоскала qayta o'smaydi) — taxminsiz
        byte[] bare = fill(15);
        Arrays.fill(bare, 0, 200, (byte) 45);
        Arrays.fill(bare, 200, 229, (byte) 28);
        assertThat(MapDepositAlertService.likelyRocks(bare, hidden)).isEmpty();

        byte[] dense = fill(24);
        assertThat(service.onNewChunks(owner, List.of(
                new MapDepositAlertService.ChunkSummary(81, 95, pool, hidden),
                new MapDepositAlertService.ChunkSummary(10, 10, dense, hidden)), NOW)).isEqualTo(2);
        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService, times(2)).notifyUser(eq(owner), eq(NotificationType.MAP_DEPOSIT_ALERT), isNull(),
                anyString(), params.capture());
        ObjectMapper json = new ObjectMapper();
        assertThat(json.readTree(params.getAllValues().get(0)).has("likely")).isFalse();
        assertThat(json.readTree(params.getAllValues().get(1)).get("likely"))
                .extracting(k -> k.asText()).containsExactly("carbonaceousRock", "regolith");
    }

    @Test
    @DisplayName("jins kodlari o'yindagi Cell enum bilan bir xil")
    void rockCodes() {
        assertThat(MapDepositAlertService.rockKey(24)).isEqualTo("denseOre");
        assertThat(MapDepositAlertService.rockKey(25)).isEqualTo("silicateRock");
        assertThat(MapDepositAlertService.rockKey(29)).isEqualTo("cryoIce");
        assertThat(MapDepositAlertService.rockKey(30)).isEqualTo("pressurizedIce");
        assertThat(MapDepositAlertService.rockKey(31)).isEqualTo("reactiveSulfide");
        assertThat(MapDepositAlertService.rockKey(45)).isEqualTo("protofluid");
        assertThat(MapDepositAlertService.rockKey(44)).isNull();
    }
}
