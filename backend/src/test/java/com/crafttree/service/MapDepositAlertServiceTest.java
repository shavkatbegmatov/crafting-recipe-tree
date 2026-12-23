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

    @Test
    @DisplayName("onNewChunks — yirik noyob kon topilganda bir marta xabar, sovish paytida takror yo'q")
    void notifiesOnNewRichChunksWithCooldown() throws Exception {
        byte[] dense = fill(11);
        Arrays.fill(dense, 0, 200, (byte) 24); // DenseOre = 24 (>= 120)
        byte[] hidden = fill(GameMapService.DARKNESS);

        byte[] proto = fill(11);
        Arrays.fill(proto, 0, 12, (byte) 45); // Protofluid = 45 (>= 8)

        List<MapDepositAlertService.ChunkSummary> chunks = List.of(
                new MapDepositAlertService.ChunkSummary(10, 10, dense, hidden),
                new MapDepositAlertService.ChunkSummary(11, 10, proto, hidden));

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
        assertThat(first.get("rockKey").asText()).isEqualTo("protofluid");
        assertThat(first.get("satellite").asText()).isEqualTo("corda");
    }

    @Test
    @DisplayName("checkLiveBots — bot boy kon yonida bo'lsa xabar, bazada tursa jim")
    @SuppressWarnings("unchecked")
    void notifiesWhenLiveBotNearDepositAndSkipsDocked() throws Exception {
        byte[] silicate = fill(16);
        for (int dy = -1; dy <= 1; dy++) {
            for (int dx = -1; dx <= 1; dx++) {
                silicate[(16 + dy) * 32 + (16 + dx)] = 25; // SilicateRock
            }
        }
        byte[] hidden = fill(GameMapService.DARKNESS);
        ResultSet rs = mock(ResultSet.class);
        when(rs.getBytes(1)).thenReturn(silicate);
        when(rs.getBytes(2)).thenReturn(hidden);
        when(jdbc.query(anyString(), any(RowMapper.class), anyInt(), anyInt()))
                .thenAnswer(inv -> {
                    RowMapper<?> rm = inv.getArgument(1);
                    return List.of(rm.mapRow(rs, 0));
                });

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
