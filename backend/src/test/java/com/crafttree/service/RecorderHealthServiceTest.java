package com.crafttree.service;

import com.crafttree.dto.RecorderHealthDto;
import com.crafttree.dto.RecorderHeartbeatRequest;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.User;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** {@link RecorderHealthService}: o'yin ulangan, lekin trafik yo'q — ogohlantirish va holat. */
@ExtendWith(MockitoExtension.class)
class RecorderHealthServiceTest {

    @Mock
    NotificationService notificationService;
    @InjectMocks
    RecorderHealthService service;

    private static final Instant T0 = Instant.parse("2026-12-21T08:00:00Z");
    private final User owner = User.builder().id(1L).username("pilot").build();
    private final MarketTokenService.RecorderAuth work = new MarketTokenService.RecorderAuth(5L, "Ishxona", owner);
    private final MarketTokenService.RecorderAuth home = new MarketTokenService.RecorderAuth(6L, "Uy", owner);

    private static RecorderHeartbeatRequest hb(Boolean connected, long ago) {
        return new RecorderHeartbeatRequest(T0, connected, ago, true);
    }

    private String beat(MarketTokenService.RecorderAuth auth, Boolean connected, long ago, int minute) {
        return service.heartbeat(auth, hb(connected, ago), T0.plusSeconds(minute * 60L));
    }

    @Test
    @DisplayName("o'yin ulangan, trafik 10 daqiqa yo'q — bir marta xabar; trafik qaytsa — 'resumed'")
    void noTrafficThenResumed() {
        assertThat(beat(work, true, 5, 0)).isNull();
        assertThat(beat(work, true, 9 * 60, 9)).isNull();
        assertThat(beat(work, true, 10 * 60, 10)).isEqualTo("no_traffic");
        assertThat(beat(work, true, 11 * 60, 11)).isNull();           // takror yuborilmaydi
        assertThat(beat(work, true, 5 * 60, 12)).isNull();            // hali to'liq tiklanmagan
        assertThat(beat(work, true, 3, 13)).isEqualTo("resumed");

        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService, times(2)).notifyUser(eq(owner), eq(NotificationType.RECORDER_ALERT),
                isNull(), eq("/market"), params.capture());
        assertThat(params.getAllValues().get(0))
                .contains("\"kind\":\"no_traffic\"")
                .contains("\"recorder\":\"Ishxona\"")
                .contains("\"tokenId\":5")
                .contains("\"minutes\":10");
        assertThat(params.getAllValues().get(1)).contains("\"kind\":\"resumed\"").doesNotContain("minutes");
    }

    @Test
    @DisplayName("o'yin yopiq yoki holati noma'lum bo'lsa trafik yo'qligi ogohlantirmaydi")
    void gameClosedOrUnknownIsQuiet() {
        assertThat(beat(work, false, 3 * 3600, 0)).isNull();
        assertThat(beat(work, null, 3 * 3600, 1)).isNull();
        verifyNoInteractions(notificationService);
    }

    @Test
    @DisplayName("ogohlantirishdan keyin o'yin yopilsa — xabarsiz yopiladi, yana ochilib trafik bo'lmasa — qaytadan")
    void closingGameResetsAlertSilently() {
        assertThat(beat(work, true, 15 * 60, 0)).isEqualTo("no_traffic");
        assertThat(beat(work, false, 16 * 60, 1)).isNull();
        assertThat(beat(work, true, 20 * 60, 5)).isEqualTo("no_traffic");
        verify(notificationService, times(2)).notifyUser(any(), any(), any(), any(), contains("no_traffic"));
    }

    @Test
    @DisplayName("har token (kompyuter) alohida kuzatiladi")
    void tokensAreIndependent() {
        assertThat(beat(work, true, 12 * 60, 0)).isEqualTo("no_traffic");
        assertThat(beat(home, true, 2, 0)).isNull();
        assertThat(beat(home, true, 12 * 60, 1)).isEqualTo("no_traffic");
        verify(notificationService, times(2)).notifyUser(any(), any(), any(), any(), anyString());
    }

    @Test
    @DisplayName("ro'yxat holati: online, idle, no_traffic, offline; heartbeat bo'lmasa — null")
    void healthStatus() {
        assertThat(service.health(5L, T0)).isNull();

        beat(work, true, 4, 0);
        RecorderHealthDto online = service.health(5L, T0.plusSeconds(30));
        assertThat(online.status()).isEqualTo("online");
        assertThat(online.heartbeatAt()).isEqualTo(T0);
        assertThat(online.lastPacketAt()).isEqualTo(T0.minusSeconds(4));

        assertThat(service.health(5L, T0.plusSeconds(3 * 60)).status()).isEqualTo("offline");

        beat(work, false, 600, 10);
        assertThat(service.health(5L, T0.plusSeconds(10 * 60)).status()).isEqualTo("idle");

        beat(work, true, 11 * 60, 20);
        assertThat(service.health(5L, T0.plusSeconds(20 * 60)).status()).isEqualTo("no_traffic");

        // ulanish noma'lum: trafik yaqinda — online, eski — idle
        beat(home, null, 10, 0);
        assertThat(service.health(6L, T0).status()).isEqualTo("online");
        beat(home, null, 30 * 60, 1);
        assertThat(service.health(6L, T0.plusSeconds(60)).status()).isEqualTo("idle");

        // recorder trafikni umuman ko'rmagan — oxirgi paket vaqti yo'q
        service.heartbeat(home, new RecorderHeartbeatRequest(T0, false, 120L, false), T0.plusSeconds(120));
        assertThat(service.health(6L, T0.plusSeconds(120)).lastPacketAt()).isNull();
    }
}
