package com.crafttree.service;

import com.crafttree.dto.BotTelemetryDto;
import com.crafttree.dto.BotWatchDto;
import com.crafttree.dto.BotWatchRequest;
import com.crafttree.dto.MapBotsLiveDto;
import com.crafttree.entity.BotWatch;
import com.crafttree.entity.BotWatchHit;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.User;
import com.crafttree.repository.BotWatchHitRepository;
import com.crafttree.repository.BotWatchRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * {@link BotWatchService}: sozlama validatsiyasi va jonli bot holatlarini tekshirish —
 * harakatsiz ({@code idle}), trum to'lishi ({@code cargo}) va energiya tugashi ({@code energy}).
 */
@ExtendWith(MockitoExtension.class)
class BotWatchServiceTest {

    @Mock
    BotWatchRepository repository;
    @Mock
    BotWatchHitRepository hitRepository;
    @Mock
    NotificationService notificationService;
    @InjectMocks
    BotWatchService service;

    private static final Instant NOW = Instant.parse("2026-12-14T12:00:00Z");
    private static final UUID BOT_ID = UUID.fromString("3f09f548-7377-4210-8211-8f1b1ac15c80");

    private final User user = User.builder().id(1L).username("pilot").role("USER").build();
    private final List<BotWatchHit> store = new ArrayList<>();

    @BeforeEach
    void setUp() {
        lenient().when(hitRepository.findByUserId(anyLong())).thenAnswer(inv -> {
            Long uid = inv.getArgument(0);
            return store.stream().filter(h -> h.getUserId().equals(uid)).toList();
        });
        lenient().when(hitRepository.save(any(BotWatchHit.class))).thenAnswer(inv -> {
            BotWatchHit h = inv.getArgument(0);
            if (!store.contains(h)) {
                store.add(h);
            }
            return h;
        });
        lenient().doAnswer(inv -> {
            store.remove((BotWatchHit) inv.getArgument(0));
            return null;
        }).when(hitRepository).delete(any(BotWatchHit.class));
    }

    private void watch(Integer idleMin, Double cargoKg, boolean lowEnergy) {
        when(repository.findByUserId(1L)).thenReturn(Optional.of(BotWatch.builder()
                .id(10L)
                .user(user)
                .enabled(true)
                .idleMinutes(idleMin)
                .cargoKg(cargoKg)
                .lowEnergy(lowEnergy)
                .build()));
    }

    private static MapBotsLiveDto.Bot bot(long tMs, BotTelemetryDto tel) {
        return new MapBotsLiveDto.Bot(BOT_ID, "Bot 2", tMs, 4903, 21578, List.of(), tel);
    }

    @Test
    @DisplayName("save — chegara validatsiyasi va sozlama o'zgarganda eski xabarlar unutiladi")
    void saveValidatesAndResets() {
        assertThatThrownBy(() -> service.save(user, new BotWatchRequest(true, 0, null, false)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(user, new BotWatchRequest(true, 181, null, false)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(user, new BotWatchRequest(true, null, 0.0, false)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(user, new BotWatchRequest(true, null, Double.NaN, false)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(user, new BotWatchRequest(true, null, null, false)))
                .isInstanceOf(IllegalArgumentException.class);

        when(repository.findByUser(user)).thenReturn(Optional.empty());
        when(repository.save(any(BotWatch.class))).thenAnswer(inv -> inv.getArgument(0));
        assertThat(service.save(user, new BotWatchRequest(null, 5, 5000.0, true)))
                .isEqualTo(new BotWatchDto(true, 5, 5000.0, true));
        verify(hitRepository, never()).deleteByUserId(any());

        BotWatch existing = BotWatch.builder().id(10L).user(user).enabled(true)
                .idleMinutes(5).cargoKg(5000.0).lowEnergy(true).build();
        when(repository.findByUser(user)).thenReturn(Optional.of(existing));
        service.save(user, new BotWatchRequest(true, 5, 5000.0, true));
        verify(hitRepository, never()).deleteByUserId(any());

        assertThat(service.save(user, new BotWatchRequest(true, 10, 5000.0, true)))
                .isEqualTo(new BotWatchDto(true, 10, 5000.0, true));
        verify(hitRepository).deleteByUserId(1L);
    }

    @Test
    @DisplayName("get / delete — yo'q bo'lsa OFF; o'chirilganda xabarlar ham tozalanadi")
    void getAndDelete() {
        when(repository.findByUser(user)).thenReturn(Optional.empty());
        assertThat(service.get(user)).isEqualTo(BotWatchDto.OFF);
        service.delete(user);
        verify(repository, never()).delete(any());
        verify(hitRepository).deleteByUserId(1L);
    }

    @Test
    @DisplayName("idle — bir marta xabar beriladi, yurib ketsa unutiladi, yana to'xtasa qayta xabar")
    void idleAlertAndReset() throws Exception {
        watch(5, null, false);
        long nowMs = NOW.toEpochMilli();

        // 5 daqiqa harakatsiz -> xabar
        assertThat(service.checkLive(user, List.of(bot(nowMs,
                new BotTelemetryDto(100.0, null, 5000.0, 319.0, null, null, false, 0, "idle", nowMs - 6 * 60_000L))),
                NOW)).isEqualTo(1);
        // Takror tekshiruv -> qayta xabar yo'q
        assertThat(service.checkLive(user, List.of(bot(nowMs + 10_000,
                new BotTelemetryDto(100.0, null, 5000.0, 319.0, null, null, false, 0, "idle", nowMs - 6 * 60_000L))),
                NOW.plusSeconds(10))).isZero();
        // Harakatlandi -> hit o'chadi
        assertThat(service.checkLive(user, List.of(bot(nowMs + 20_000,
                new BotTelemetryDto(100.0, null, 5000.0, 319.0, null, null, true, 2, "moving", nowMs + 20_000))),
                NOW.plusSeconds(20))).isZero();
        assertThat(store).isEmpty();

        // Yana 5 daqiqa to'xtadi -> qayta xabar
        long t2 = nowMs + 10 * 60_000L;
        assertThat(service.checkLive(user, List.of(bot(t2,
                new BotTelemetryDto(100.0, null, 5000.0, 319.0, null, null, false, 0, "idle", t2 - 5 * 60_000L))),
                Instant.ofEpochMilli(t2))).isEqualTo(1);

        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService, times(2)).notifyUser(eq(user), eq(NotificationType.BOT_ALERT), isNull(),
                eq("/map?x=4903&y=21578&z=6"), params.capture());
        JsonNode json = new ObjectMapper().readTree(params.getAllValues().get(0));
        assertThat(json.get("kind").asText()).isEqualTo("idle");
        assertThat(json.get("botName").asText()).isEqualTo("Bot 2");
        assertThat(json.get("idleMinutes").asLong()).isEqualTo(6L);
    }

    @Test
    @DisplayName("cargo — gisterezis (<90% da yechiladi) va habga qo'nganda ogohlantirmaydi")
    void cargoAndEnergyAndDocked() throws Exception {
        watch(5, 5000.0, true);
        long nowMs = NOW.toEpochMilli();

        // Habda turgan bot (docked) — zZz, cargo va energy 0 bo'lsa ham xabar kelmaydi
        assertThat(service.checkLive(user, List.of(bot(nowMs,
                new BotTelemetryDto(6000.0, null, 0.0, 319.0, "hub-1", "Carpo", false, 0, "docked", nowMs - 10 * 60_000L))),
                NOW)).isZero();

        // Fazo: cargo >= 5000 va energy == 0 -> ikkita alohida xabar
        assertThat(service.checkLive(user, List.of(bot(nowMs,
                new BotTelemetryDto(5200.0, null, 0.0, 319.0, null, null, true, 5, "mining", nowMs))),
                NOW)).isEqualTo(2);

        // 4800 kg (>= 90% = 4500) va energy 500 (<= 1000) -> hit saqlanadi, qayta xabar yo'q
        assertThat(service.checkLive(user, List.of(bot(nowMs + 5000,
                new BotTelemetryDto(4800.0, null, 500.0, 319.0, null, null, true, 5, "moving", nowMs + 5000))),
                NOW.plusSeconds(5))).isZero();
        assertThat(store).hasSize(2);

        // Habga qo'ndi -> barcha hitlar o'chadi
        assertThat(service.checkLive(user, List.of(bot(nowMs + 10_000,
                new BotTelemetryDto(0.0, null, 50000.0, 319.0, "hub-1", "Carpo", false, 0, "docked", nowMs + 10_000))),
                NOW.plusSeconds(10))).isZero();
        assertThat(store).isEmpty();
    }

    @Test
    @DisplayName("energiya bir necha birlik qolib qotgan bot — xabar bir marta, yuki bilan; ishlayotgani bezovta qilmaydi")
    void energyResidueCountsAsEmpty() throws Exception {
        watch(null, null, true);
        long nowMs = NOW.toEpochMilli();

        // kam, lekin hali ishlayapti
        assertThat(service.checkLive(user, List.of(bot(nowMs,
                new BotTelemetryDto(2900.0, null, 4035.0, 319.0, null, null, false, 0, "mining", nowMs))),
                NOW)).isZero();

        // o'yin oxirgi marta 12 birlik bilan yuborgan va jim bo'lgan
        assertThat(service.checkLive(user, List.of(bot(nowMs + 5000,
                new BotTelemetryDto(3160.24, null, 12.0, 319.0, null, null, false, 0, "idle", nowMs + 5000))),
                NOW.plusSeconds(25))).isEqualTo(1);
        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService).notifyUser(eq(user), eq(NotificationType.BOT_ALERT), any(), any(), params.capture());
        JsonNode json = new ObjectMapper().readTree(params.getValue());
        assertThat(json.get("kind").asText()).isEqualTo("energy");
        assertThat(json.get("energy").asDouble()).isEqualTo(12.0);
        assertThat(json.get("cargoKg").asDouble()).isEqualTo(3160.24);

        // egasi qaytib qimirlatdi, energiya 0 bo'ldi — takror xabar yo'q
        assertThat(service.checkLive(user, List.of(bot(nowMs + 600_000,
                new BotTelemetryDto(3160.24, null, 0.0, 319.0, null, null, false, 0, "idle", nowMs + 600_000))),
                NOW.plusSeconds(600))).isZero();
    }
}
