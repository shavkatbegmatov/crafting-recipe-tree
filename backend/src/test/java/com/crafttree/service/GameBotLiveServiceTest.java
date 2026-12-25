package com.crafttree.service;

import com.crafttree.dto.BotTelemetryDto;
import com.crafttree.dto.MapBotsLiveDto;
import com.crafttree.dto.MapBotsLiveRequest;
import com.crafttree.dto.MapBotsLiveRequest.Bot;
import com.crafttree.dto.MapBotsLiveRequest.CargoItem;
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
import org.springframework.messaging.simp.SimpMessagingTemplate;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.*;

/** {@link GameBotLiveService}: botlarning jonli joyi — egalik, eski/yangi joy, WebSocket'ga uzatish. */
@ExtendWith(MockitoExtension.class)
class GameBotLiveServiceTest {

    @Mock
    JdbcTemplate jdbc;

    @Mock
    SimpMessagingTemplate messaging;

    @Mock
    BotWatchService botWatchService;

    @Mock
    MapDepositAlertService mapDepositAlertService;

    @InjectMocks
    GameBotLiveService service;

    final User owner = User.builder().id(1L).username("owner").build();
    final User stranger = User.builder().id(2L).username("stranger").build();
    final UUID botId = UUID.fromString("3f09f548-7377-4210-8211-8f1b1ac15c80");
    final long now = Instant.now().toEpochMilli();

    private static MapBotsLiveRequest req(Bot... bots) {
        return new MapBotsLiveRequest(List.of(bots));
    }

    private void ownedBy(long userId) {
        when(jdbc.queryForObject(startsWith("SELECT owner_id"), eq(Long.class), eq(botId))).thenReturn(userId);
    }

    @Test
    @DisplayName("o'z boti: joy saqlanadi va egasiga /queue/map-bots orqali boradi; egalik bir marta so'raladi")
    void acceptsOwnBot() {
        ownedBy(1L);

        MapIngestResultDto r1 = service.ingest(owner, req(new Bot(botId, " Bot 3 ", now - 2000, 6689, 25409)));
        MapIngestResultDto r2 = service.ingest(owner, req(new Bot(botId, null, now, 6690, 25410)));

        assertThat(r1.saved()).isEqualTo(1);
        assertThat(r2.saved()).isEqualTo(1);
        // yangi bot bazaga egasi bilan yoziladi (ON CONFLICT — bor bo'lsa tegilmaydi), egalik keshlanadi
        verify(jdbc, times(1)).update(startsWith("INSERT INTO game_bots"), eq(botId), eq(1L), eq("Bot 3"),
                eq(6689), eq(25409), any());
        verify(jdbc, times(1)).queryForObject(anyString(), eq(Long.class), eq(botId));

        ArgumentCaptor<MapBotsLiveDto> sent = ArgumentCaptor.forClass(MapBotsLiveDto.class);
        verify(messaging, times(2)).convertAndSendToUser(eq("owner"), eq(GameBotLiveService.USER_QUEUE), sent.capture());
        MapBotsLiveDto.Bot last = sent.getAllValues().get(1).bots().get(0);
        assertThat(last.x()).isEqualTo(6690);
        // nom kelmasa — oldingisi qoladi
        assertThat(last.name()).isEqualTo("Bot 3");

        assertThat(service.latest(1L)).containsKey(botId);
        assertThat(service.latest(1L).get(botId).t()).isEqualTo(now);
        assertThat(service.latest(2L)).isEmpty();
    }

    @Test
    @DisplayName("kechikib kelgan eski joy yangisini bosib ketmaydi va yuborilmaydi")
    void olderPositionIgnored() {
        ownedBy(1L);
        service.ingest(owner, req(new Bot(botId, "B", now, 10, 10)));

        MapIngestResultDto r = service.ingest(owner, req(new Bot(botId, "B", now - 5000, 99, 99)));

        assertThat(r.saved()).isZero();
        assertThat(r.skipped()).isEqualTo(1);
        assertThat(service.latest(1L).get(botId).x()).isEqualTo(10);
        verify(messaging, times(1)).convertAndSendToUser(anyString(), anyString(), any(Object.class));
    }

    @Test
    @DisplayName("boshqaning boti tashlanadi — hech kimga yuborilmaydi")
    void foreignBotSkipped() {
        ownedBy(1L);

        MapIngestResultDto r = service.ingest(stranger, req(new Bot(botId, "B", now, 10, 10)));

        assertThat(r.saved()).isZero();
        assertThat(r.skipped()).isEqualTo(1);
        assertThat(service.latest(2L)).isEmpty();
        verifyNoInteractions(messaging);
    }

    @Test
    @DisplayName("bir soatdan eski joy jonli emas — saqlanmaydi; bazaga ham tegilmaydi")
    void staleSkipped() {
        MapIngestResultDto r = service.ingest(owner, req(new Bot(botId, "B", now - 2 * 3600_000L, 10, 10)));

        assertThat(r.skipped()).isEqualTo(1);
        verifyNoInteractions(jdbc, messaging);
    }

    @Test
    @DisplayName("noto'g'ri koordinata, kelajakdagi vaqt va takror bot — 400")
    void rejectsInvalid() {
        assertThatThrownBy(() -> service.ingest(owner, req(new Bot(botId, "B", now, -1, 5))))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.ingest(owner, req(new Bot(botId, "B", now + 3_600_000L, 1, 5))))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.ingest(owner, req(new Bot(botId, "B", now, 1, 5), new Bot(botId, "B", now, 2, 5))))
                .isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(jdbc, messaging);
    }

    @Test
    @DisplayName("so'rov tuzilishi: bot id, vaqt va koordinata shart; bo'sh ro'yxat — xato")
    void requestValidation() {
        Validator v = Validation.buildDefaultValidatorFactory().getValidator();
        assertThat(v.validate(req(new Bot(botId, "B", now, 1, 2)))).isEmpty();
        assertThat(v.validate(req(new Bot(null, "B", now, 1, 2)))).isNotEmpty();
        assertThat(v.validate(req(new Bot(botId, "B", null, 1, 2)))).isNotEmpty();
        assertThat(v.validate(new MapBotsLiveRequest(List.of()))).isNotEmpty();
    }

    @Test
    @DisplayName("jonli burilish nuqtalari WebSocket'ga uzatiladi, recentTrail'da saqlanadi, xato nuqta rad etiladi")
    void ingestForwardsAndBuffersTrailPoints() {
        ownedBy(1L);
        List<long[]> batch1 = List.of(
                new long[]{now - 2000, 10, 10, 1},
                new long[]{now - 1500, 20, 10, 0});
        List<long[]> batch2 = List.of(
                new long[]{now - 1000, 20, 20, 0});

        service.ingest(owner, req(new Bot(botId, "Bot 2", now - 1500, 20, 10, batch1)));
        service.ingest(owner, req(new Bot(botId, null, now - 1000, 20, 20, batch2)));

        ArgumentCaptor<MapBotsLiveDto> sent = ArgumentCaptor.forClass(MapBotsLiveDto.class);
        verify(messaging, times(2)).convertAndSendToUser(eq("owner"), eq(GameBotLiveService.USER_QUEUE), sent.capture());
        assertThat(sent.getAllValues().get(0).bots().get(0).points()).hasSize(2);
        assertThat(sent.getAllValues().get(1).bots().get(0).points()).hasSize(1);

        List<long[]> recent = service.recentTrail(1L, botId, now - 60_000);
        assertThat(recent).hasSize(3);
        assertThat(recent.get(1)).containsExactly(now - 1500, 20, 10, 0);
        assertThat(recent.get(2)).containsExactly(now - 1000, 20, 20, 0);

        assertThatThrownBy(() -> service.ingest(owner, req(
                new Bot(botId, "B", now, 1, 2, List.<long[]>of(new long[]{now, -1, 2, 0})))))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("telemetriya: docked/mining/idle holati, trum bo'shaganda cargo tozalanadi va BotWatch chaqiriladi")
    void telemetryStatusTransitionsAndWatch() {
        ownedBy(1L);

        // 1. Mining: yuk ortmoqda
        service.ingest(owner, req(new Bot(botId, "Bot 2", now - 20_000, 100, 100, null,
                200.0, List.of(new CargoItem("Alumite", 200.0)), 5000.0, 319.0, null, null, true, 3)));
        service.ingest(owner, req(new Bot(botId, "Bot 2", now - 16_000, 100, 100, null,
                250.0, null, 4900.0, 319.0, null, null, true, 2)));
        BotTelemetryDto tMining = service.latest(1L).get(botId).telemetry();
        assertThat(tMining.status()).isEqualTo("mining");
        assertThat(tMining.cargoKg()).isEqualTo(250.0);
        // cargo ro'yxati keyingi SCBotInventory kelguncha oxirgisini saqlaydi
        assertThat(tMining.cargo()).containsExactly(new BotTelemetryDto.CargoItem("Alumite", 200.0));

        // 2. Idle: dastur yo'q va navbat 0
        service.ingest(owner, req(new Bot(botId, "Bot 2", now - 15_000, 100, 100, null,
                250.0, null, 4900.0, 319.0, null, null, false, 0)));
        assertThat(service.latest(1L).get(botId).telemetry().status()).isEqualTo("idle");

        // 3. Docked va trum bo'shadi -> cargo ro'yxati ham bo'shaydi
        service.ingest(owner, req(new Bot(botId, "Bot 2", now, 10, 10, null,
                0.0, null, 99000.0, 319.0, "hub-1", "Carpo", false, 0)));
        BotTelemetryDto tDocked = service.latest(1L).get(botId).telemetry();
        assertThat(tDocked.status()).isEqualTo("docked");
        assertThat(tDocked.baseName()).isEqualTo("Carpo");
        assertThat(tDocked.cargo()).isEmpty();

        verify(botWatchService, atLeastOnce()).checkLive(eq(owner), anyList(), any());
    }

    @Test
    @DisplayName("energiya tugashi: 15 s kutilmay tekshiriladi; to'xtagan botning holati keyin ham ko'rinadi")
    void outOfEnergyIsUrgent() {
        ownedBy(1L);
        service.ingest(owner, req(new Bot(botId, "Bot 2", now - 4000, 100, 100, null,
                2000.0, null, 700.0, 319.0, null, null, false, 0)));
        verify(botWatchService, times(1)).checkLive(eq(owner), anyList(), any());
        service.ingest(owner, req(new Bot(botId, "Bot 2", now - 2000, 100, 100, null,
                2000.0, null, 400.0, 319.0, null, null, false, 0)));
        verify(botWatchService, times(1)).checkLive(eq(owner), anyList(), any());

        service.ingest(owner, req(new Bot(botId, "Bot 2", now, 100, 100, null,
                2001.0, null, 9.0, 319.0, null, null, false, 0)));
        verify(botWatchService, times(2)).checkLive(eq(owner), anyList(), any());
        assertThat(service.latest(1L).get(botId).telemetry().energy()).isEqualTo(9.0);
        assertThat(GameBotLiveService.STATE_KEEP).isGreaterThan(GameBotLiveService.KEEP);
    }

    private Bot cargo(long t, Double kg, List<CargoItem> items, Boolean full) {
        return new Bot(botId, "Bot 2", t, 100, 100, null, kg, items, 5000.0, 319.0, null, null, true, 2, null, full);
    }

    @Test
    @DisplayName("yuk ro'yxati to'liqmi: recorder aytgani saqlanadi, bo'sh trum — doim to'liq, eski recorder — noma'lum")
    void cargoCompleteness() {
        ownedBy(1L);
        List<CargoItem> items = List.of(new CargoItem("Iridium", 516.0));

        service.ingest(owner, req(cargo(now - 20_000, 3984.0, items, false)));
        assertThat(service.latest(1L).get(botId).telemetry().cargoFull()).isFalse();
        // ro'yxatsiz xabar — ro'yxat ham, belgi ham oldingisi
        service.ingest(owner, req(cargo(now - 15_000, 3990.0, null, null)));
        assertThat(service.latest(1L).get(botId).telemetry().cargoFull()).isFalse();
        service.ingest(owner, req(cargo(now - 10_000, 3990.0, items, true)));
        assertThat(service.latest(1L).get(botId).telemetry().cargoFull()).isTrue();
        // recorder eski versiyaga qaytsa — "to'liq" deb qolib ketmaydi
        service.ingest(owner, req(cargo(now - 5_000, 3990.0, items, null)));
        assertThat(service.latest(1L).get(botId).telemetry().cargoFull()).isNull();
        service.ingest(owner, req(cargo(now, 0.0, null, null)));
        assertThat(service.latest(1L).get(botId).telemetry().cargoFull()).isTrue();
    }

    private Bot mining(long t, MapBotsLiveRequest.Extraction ext) {
        return new Bot(botId, "Bot 2", t, 100, 100, null, 70.0, null, 5000.0, 319.0, null, null, true, 2, ext);
    }

    private static MapBotsLiveRequest.Extraction ext(long at, double elapsed, MapBotsLiveRequest.ExtractionItem... items) {
        return new MapBotsLiveRequest.Extraction(at, elapsed, List.of(items));
    }

    private static MapBotsLiveRequest.ExtractionItem item(String code, double amount, double rate) {
        return new MapBotsLiveRequest.ExtractionItem(code, amount, rate, null);
    }

    @Test
    @DisplayName("qazish: seans saqlanadi, birinchi xabardanoq 'mining', tartib tezlik bo'yicha, joy kelsa ham saqlanadi")
    void extractionIsKeptAndDrivesStatus() {
        ownedBy(1L);

        service.ingest(owner, req(mining(now - 10_000, ext(now - 10_000, 378.0,
                item("Bismuth", 5.82, 31.9),
                item(" Chalcopyrite ", 60.42, 469.7),
                item("MeteoricIron", 2.0, 0.0),
                new MapBotsLiveRequest.ExtractionItem("Beryl", 0.0, 0.0, 0.4)))));
        BotTelemetryDto tel = service.latest(1L).get(botId).telemetry();
        assertThat(tel.status()).isEqualTo("mining");
        assertThat(tel.extraction().startedAt()).isEqualTo(now - 10_000 - 378_000);
        assertThat(tel.extraction().items()).extracting(BotTelemetryDto.ExtractionItem::code)
                .containsExactly("Chalcopyrite", "Bismuth", "MeteoricIron", "Beryl");
        assertThat(tel.extraction().items().get(3).missed()).isEqualTo(0.4);

        // faqat joy keldi (telemetriyasiz) — seans saqlanadi
        service.ingest(owner, req(new Bot(botId, null, now - 5000, 101, 100)));
        assertThat(service.latest(1L).get(botId).telemetry().extraction()).isNotNull();

        // to'liq telemetriya qazishsiz — recorder seansni tugatgan
        service.ingest(owner, req(mining(now, null)));
        BotTelemetryDto after = service.latest(1L).get(botId).telemetry();
        assertThat(after.extraction()).isNull();
    }

    @Test
    @DisplayName("qazish: eskirgan seans (30 s dan ko'p) va bazadagi bot uchun olib tashlanadi")
    void staleOrDockedExtractionIsDropped() {
        ownedBy(1L);

        service.ingest(owner, req(mining(now - 60_000, ext(now - 60_000, 100.0, item("Quartz", 5.0, 50.0)))));
        service.ingest(owner, req(new Bot(botId, null, now, 101, 100)));
        assertThat(service.latest(1L).get(botId).telemetry().extraction()).isNull();

        service.ingest(owner, req(new Bot(botId, "Bot 2", now, 100, 100, null, 0.0, null, 5000.0, 319.0,
                "hub-1", "Carpo", false, 0, ext(now, 10.0, item("Quartz", 5.0, 50.0)))));
        BotTelemetryDto docked = service.latest(1L).get(botId).telemetry();
        assertThat(docked.status()).isEqualTo("docked");
        assertThat(docked.extraction()).isNull();
    }

    @Test
    @DisplayName("qazish: noto'g'ri qiymatlar rad etiladi")
    void rejectsInvalidExtraction() {
        assertThatThrownBy(() -> service.ingest(owner, req(mining(now, ext(now, -1.0, item("Quartz", 1.0, 1.0))))))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.ingest(owner, req(mining(now, ext(now, 5.0, item("Quartz", Double.NaN, 1.0))))))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.ingest(owner, req(mining(now, ext(now, 5.0,
                item("Quartz", 1.0, 1.0), item("Quartz", 2.0, 1.0))))))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.ingest(owner, req(mining(now, ext(now + 3_600_000L, 5.0, item("Quartz", 1.0, 1.0))))))
                .isInstanceOf(IllegalArgumentException.class);

        Validator v = Validation.buildDefaultValidatorFactory().getValidator();
        assertThat(v.validate(req(mining(now, new MapBotsLiveRequest.Extraction(now, 5.0, null))))).isNotEmpty();
        assertThat(v.validate(req(mining(now, ext(now, 5.0, new MapBotsLiveRequest.ExtractionItem("", 1.0, 1.0, null))))))
                .isNotEmpty();
    }
}
