package com.crafttree.service;

import com.crafttree.dto.BotTelemetryDto;
import com.crafttree.dto.MapBotsDto;
import com.crafttree.dto.MapBotsIngestRequest;
import com.crafttree.dto.MapBotsIngestRequest.Bot;
import com.crafttree.dto.MapBotsLiveDto;
import com.crafttree.dto.MapIngestResultDto;
import com.crafttree.entity.User;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.RowMapper;

import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.*;

/** {@link GameBotTrackService}: botlar yo'lini qabul qilish, egalik, tekshiruv va siyraklashtirish. */
@ExtendWith(MockitoExtension.class)
class GameBotTrackServiceTest {

    @Mock
    JdbcTemplate jdbc;

    @Mock
    GameBotLiveService liveService;

    @InjectMocks
    GameBotTrackService service;

    final User uploader = User.builder().id(1L).username("admin").build();
    final UUID botId = UUID.fromString("3f09f548-7377-4210-8211-8f1b1ac15c80");
    final long now = Instant.now().toEpochMilli();

    private MapBotsIngestRequest request(Bot... bots) {
        return new MapBotsIngestRequest(Instant.ofEpochMilli(now), List.of(bots));
    }

    private Bot bot(long[]... points) {
        return new Bot(botId, "Bot 2", List.of(points));
    }

    @Test
    @DisplayName("nuqtalar yoziladi, bot oxirgi joyi eng kech nuqtadan, seg = 1 — bo'lak boshi")
    void ingestSavesPoints() {
        // lenient: shu metod DELETE (eski nuqtalar) uchun ham chaqiriladi
        lenient().when(jdbc.update(startsWith("INSERT INTO game_bots"), any(), any(), any(), any(), any(), any()))
                .thenReturn(1);
        when(jdbc.batchUpdate(startsWith("INSERT INTO game_bot_track_points"), anyList()))
                .thenReturn(new int[]{1, 1, 0});

        MapIngestResultDto res = service.ingest(uploader, request(bot(
                new long[]{now - 2000, 5338, 17925, 1},
                new long[]{now, 5300, 17900, 0},          // eng kechi — o'rtada kelsa ham
                new long[]{now - 1000, 5314, 17901, 0})));

        assertThat(res.saved()).isEqualTo(2);
        assertThat(res.skipped()).isEqualTo(1);       // allaqachon bor edi
        verify(jdbc).update(startsWith("INSERT INTO game_bots"), eq(botId), eq(1L), eq("Bot 2"), eq(5300),
                eq(17900), eq(Timestamp.from(Instant.ofEpochMilli(now))));
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<Object[]>> rows = ArgumentCaptor.forClass(List.class);
        verify(jdbc).batchUpdate(startsWith("INSERT INTO game_bot_track_points"), rows.capture());
        assertThat(rows.getValue()).hasSize(3);
        assertThat(rows.getValue().get(0)).containsExactly(botId,
                Timestamp.from(Instant.ofEpochMilli(now - 2000)), 5338, 17925, true);
        assertThat(rows.getValue().get(1)[4]).isEqualTo(false);
        // 30 kundan eski nuqtalar tozalanadi
        verify(jdbc).update(startsWith("DELETE FROM game_bot_track_points"), any(Object.class));
    }

    @Test
    @DisplayName("bot boshqa foydalanuvchiniki bo'lsa — nuqtalari yozilmaydi")
    void ingestSkipsForeignBot() {
        // lenient: shu metod DELETE (eski nuqtalar) uchun ham chaqiriladi
        lenient().when(jdbc.update(startsWith("INSERT INTO game_bots"), any(), any(), any(), any(), any(), any()))
                .thenReturn(0);

        MapIngestResultDto res = service.ingest(uploader, request(bot(
                new long[]{now - 1000, 10, 20, 1}, new long[]{now, 11, 20, 0})));

        assertThat(res.saved()).isZero();
        assertThat(res.skipped()).isEqualTo(2);
        verify(jdbc, never()).batchUpdate(anyString(), anyList());
    }

    @Test
    @DisplayName("noto'g'ri nuqta (seg, koordinata, vaqt) yoki takror bot — butun so'rov rad etiladi")
    void ingestRejectsInvalid() {
        assertThatThrownBy(() -> service.ingest(uploader, request(bot(new long[]{now, 1, 2, 2}))))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("seg");
        assertThatThrownBy(() -> service.ingest(uploader, request(bot(new long[]{now, -1, 2, 0}))))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("coordinates");
        assertThatThrownBy(() -> service.ingest(uploader, request(bot(
                new long[]{now, GameBotTrackService.MAX_CELL + 1, 2, 0}))))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("coordinates");
        long future = now + Duration.ofHours(1).toMillis();
        assertThatThrownBy(() -> service.ingest(uploader, request(bot(new long[]{future, 1, 2, 0}))))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("time");
        assertThatThrownBy(() -> service.ingest(uploader, request(bot(new long[]{now, 1, 2}))))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("[t, x, y, seg]");
        Bot one = bot(new long[]{now, 1, 2, 0});
        assertThatThrownBy(() -> service.ingest(uploader, request(one, one)))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("Duplicate");
        verifyNoInteractions(jdbc);
    }

    @Test
    @DisplayName("so'rov tuzilishi: bot id shart, nuqtalar ro'yxati bo'sh bo'lmaydi")
    void requestValidation() {
        Validator v = Validation.buildDefaultValidatorFactory().getValidator();
        assertThat(v.validate(request(bot(new long[]{now, 1, 2, 0})))).isEmpty();
        assertThat(v.validate(request(new Bot(botId, "x", List.of())))).isNotEmpty();
        assertThat(v.validate(request(new Bot(null, "x", List.of(new long[]{now, 1, 2, 0}))))).isNotEmpty();
    }

    @Test
    @DisplayName("davr 1..720 soat")
    void listHoursRange() {
        assertThatThrownBy(() -> service.list(uploader, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.list(uploader, 721)).isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(jdbc);
    }

    @Test
    @DisplayName("ro'yxat: jonli joy bazadagidan yangi bo'lsa — joy va vaqt jonlisidan, eskisi e'tiborsiz")
    @SuppressWarnings("unchecked")
    void listUsesNewerLivePosition() throws Exception {
        UUID other = UUID.fromString("a1b2c3d4-0000-4000-8000-000000000002");
        Instant dbSeen = Instant.ofEpochMilli(now - 60_000);
        when(liveService.latest(1L)).thenReturn(Map.of(
                botId, new MapBotsLiveDto.Bot(botId, "Live", now, 500, 600),
                // bazadagidan eski — o'zgartirmaydi
                other, new MapBotsLiveDto.Bot(other, null, now - 120_000, 1, 1)));
        // lenient: nuqtalar so'rovi ham jdbc.query (RowCallbackHandler) — u bo'sh qoladi
        lenient().when(jdbc.query(startsWith("SELECT id, name"), any(RowMapper.class), eq(1L))).thenAnswer(inv -> {
            RowMapper<MapBotsDto.Bot> mapper = inv.getArgument(1);
            List<MapBotsDto.Bot> out = new ArrayList<>();
            for (UUID id : List.of(botId, other)) {
                ResultSet rs = mock(ResultSet.class);
                when(rs.getObject(1, UUID.class)).thenReturn(id);
                when(rs.getString(2)).thenReturn(null);
                when(rs.getTimestamp(3)).thenReturn(Timestamp.from(dbSeen));
                when(rs.getObject(4)).thenReturn(10);
                when(rs.getObject(5)).thenReturn(20);
                out.add(mapper.mapRow(rs, out.size()));
            }
            return out;
        });

        List<MapBotsDto.Bot> bots = service.list(uploader, 24).bots();

        assertThat(bots.get(0).lastSeenAt()).isEqualTo(Instant.ofEpochMilli(now));
        assertThat(bots.get(0).lastX()).isEqualTo(500);
        assertThat(bots.get(0).lastY()).isEqualTo(600);
        assertThat(bots.get(0).name()).isEqualTo("Live");
        assertThat(bots.get(1).lastSeenAt()).isEqualTo(dbSeen);
        assertThat(bots.get(1).lastX()).isEqualTo(10);
    }

    @Test
    @DisplayName("siyraklashtirish: chegaradan oshmaydi, bo'lak boshi/oxiri va oxirgi nuqta qoladi")
    void thinKeepsShape() {
        List<long[]> pts = new ArrayList<>();
        for (int i = 0; i < 1000; i++) {
            pts.add(new long[]{i, i, 0, i == 0 || i == 501 ? 1 : 0});
        }
        assertThat(GameBotTrackService.thin(pts, 2000)).isSameAs(pts);

        List<long[]> out = GameBotTrackService.thin(pts, 100);
        assertThat(out.size()).isBetween(100, 110);
        assertThat(out).contains(pts.get(500), pts.get(501), pts.get(999));
        for (int i = 1; i < out.size(); i++) {
            assertThat(out.get(i)[0]).isGreaterThan(out.get(i - 1)[0]);
        }
    }

    @Test
    @DisplayName("geometrik siyraklashtirish: 90° burchak va 180° burilish saqlanadi, to'g'ri chiziqdagilar tushadi")
    void thinPreservesCornersAndTurnarounds() {
        List<long[]> pts = List.of(
                new long[]{1, 0, 0, 1},
                new long[]{2, 5, 0, 0},       // to'g'ri chiziq ustida (og'ish 0)
                new long[]{3, 10, 0, 0},      // 90° burchak
                new long[]{4, 10, 10, 0},     // 180° burilish
                new long[]{5, 10, 5, 0},      // oraliq nuqta
                new long[]{6, 10, 0, 0}       // oxirgi nuqta
        );
        List<long[]> out = GameBotTrackService.thin(pts, 4);
        assertThat(out).containsExactly(pts.get(0), pts.get(2), pts.get(3), pts.get(5));
    }

    @Test
    @DisplayName("ro'yxat: bazadagi yo'lga jonli bufferdagi nuqtalar ulanadi, sakrashda yangi bo'lak")
    @SuppressWarnings("unchecked")
    void listMergesLiveRecentTrail() throws Exception {
        Instant dbSeen = Instant.ofEpochMilli(now - 5_000);
        doAnswer(inv -> {
            RowCallbackHandler rch = inv.getArgument(1);
            ResultSet rs = mock(ResultSet.class);
            when(rs.getObject(1, UUID.class)).thenReturn(botId);
            when(rs.getTimestamp(2)).thenReturn(Timestamp.from(Instant.ofEpochMilli(now - 5_000)));
            when(rs.getInt(3)).thenReturn(10);
            when(rs.getInt(4)).thenReturn(10);
            when(rs.getBoolean(5)).thenReturn(true);
            rch.processRow(rs);
            return null;
        }).when(jdbc).query(startsWith("SELECT p.bot_id"), any(RowCallbackHandler.class), eq(1L), any());

        when(liveService.latest(1L)).thenReturn(Map.of(
                botId, new MapBotsLiveDto.Bot(botId, "Bot 2", now - 2_000, 500, 10)));
        when(liveService.recentTrail(eq(1L), eq(botId), anyLong())).thenReturn(List.of(
                new long[]{now - 5_000, 10, 10, 0}, // bazada bor — takrorlanmaydi
                new long[]{now - 4_000, 20, 10, 0}, // davomi
                new long[]{now - 2_000, 500, 10, 0} // sakrash — seg=1 bo'lishi kerak
        ));
        when(jdbc.query(startsWith("SELECT id, name"), any(RowMapper.class), eq(1L))).thenAnswer(inv -> {
            RowMapper<MapBotsDto.Bot> mapper = inv.getArgument(1);
            ResultSet rs = mock(ResultSet.class);
            when(rs.getObject(1, UUID.class)).thenReturn(botId);
            when(rs.getString(2)).thenReturn("Bot 2");
            when(rs.getTimestamp(3)).thenReturn(Timestamp.from(dbSeen));
            when(rs.getObject(4)).thenReturn(10);
            when(rs.getObject(5)).thenReturn(10);
            return List.of(mapper.mapRow(rs, 0));
        });

        List<long[]> pts = service.list(uploader, 24).bots().get(0).points();
        assertThat(pts).hasSize(3);
        assertThat(pts.get(0)).containsExactly(now - 5_000, 10, 10, 1);
        assertThat(pts.get(1)).containsExactly(now - 4_000, 20, 10, 0);
        assertThat(pts.get(2)).containsExactly(now - 2_000, 500, 10, 1);
    }

    @Test
    @DisplayName("summary: jonli telemetriya va joyni birlashtiradi, yo'l nuqtalarini o'qimaydi")
    @SuppressWarnings("unchecked")
    void summaryMergesLiveWithoutReadingPoints() throws Exception {
        Instant dbSeen = Instant.ofEpochMilli(now - 60_000);
        BotTelemetryDto tel = new BotTelemetryDto(1200.0, List.of(), 5000.0, 100.0, null, null, true, 1, "mining", now);
        when(liveService.latest(1L)).thenReturn(Map.of(
                botId, new MapBotsLiveDto.Bot(botId, "LiveBot", now, 777, 888, List.of(), tel)));
        when(jdbc.query(startsWith("SELECT id, name"), any(RowMapper.class), eq(1L))).thenAnswer(inv -> {
            RowMapper<GameBotTrackService.BotSummary> mapper = inv.getArgument(1);
            ResultSet rs = mock(ResultSet.class);
            when(rs.getObject(1, UUID.class)).thenReturn(botId);
            when(rs.getString(2)).thenReturn("Bot 2");
            when(rs.getTimestamp(3)).thenReturn(Timestamp.from(dbSeen));
            when(rs.getObject(4)).thenReturn(10);
            when(rs.getObject(5)).thenReturn(20);
            return List.of(mapper.mapRow(rs, 0));
        });

        List<GameBotTrackService.BotSummary> res = service.summary(uploader);

        assertThat(res).singleElement().satisfies(b -> {
            assertThat(b.name()).isEqualTo("Bot 2");
            assertThat(b.lastX()).isEqualTo(777);
            assertThat(b.lastY()).isEqualTo(888);
            assertThat(b.telemetry()).isEqualTo(tel);
        });
        verify(jdbc, never()).query(startsWith("SELECT p.bot_id"), any(RowCallbackHandler.class), any(), any());
        verifyNoMoreInteractions(liveService);
    }

    @Test
    @DisplayName("summary: to'xtagan bot oxirgi holati bilan; bot keyin ham yurgan bo'lsa eski yuki ko'rsatilmaydi")
    @SuppressWarnings("unchecked")
    void summaryKeepsLastStateOnlyWhileActual() throws Exception {
        long stopped = now - 4 * 3600_000L;
        BotTelemetryDto tel = new BotTelemetryDto(4006.0, List.of(), 7.0, 267.0, null, null, false, 0, "mining", stopped);
        when(liveService.latest(1L)).thenReturn(Map.of(
                botId, new MapBotsLiveDto.Bot(botId, "Bot 1", stopped, 4587, 21064, List.of(), tel)));
        Instant[] dbSeen = {Instant.ofEpochMilli(stopped + 30_000)};
        when(jdbc.query(startsWith("SELECT id, name"), any(RowMapper.class), eq(1L))).thenAnswer(inv -> {
            RowMapper<GameBotTrackService.BotSummary> mapper = inv.getArgument(1);
            ResultSet rs = mock(ResultSet.class);
            when(rs.getObject(1, UUID.class)).thenReturn(botId);
            when(rs.getString(2)).thenReturn("Bot 1");
            when(rs.getTimestamp(3)).thenReturn(Timestamp.from(dbSeen[0]));
            when(rs.getObject(4)).thenReturn(4587);
            when(rs.getObject(5)).thenReturn(21064);
            return List.of(mapper.mapRow(rs, 0));
        });

        assertThat(service.summary(uploader)).singleElement()
                .satisfies(b -> assertThat(b.telemetry()).isEqualTo(tel));

        dbSeen[0] = Instant.ofEpochMilli(now - 60_000);
        assertThat(service.summary(uploader)).singleElement()
                .satisfies(b -> assertThat(b.telemetry()).isNull());
    }
}
