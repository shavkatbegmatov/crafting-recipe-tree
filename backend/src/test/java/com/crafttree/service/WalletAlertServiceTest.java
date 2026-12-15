package com.crafttree.service;

import com.crafttree.dto.MarketBaseDto;
import com.crafttree.dto.WalletUpdateRequest;
import com.crafttree.dto.WalletUpdateResultDto;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.OrderWatch;
import com.crafttree.entity.User;
import com.crafttree.repository.OrderWatchRepository;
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
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** {@link WalletAlertService}: balans oshganda real vaqtda xabar va mos orderlarni taxmin qilish. */
@ExtendWith(MockitoExtension.class)
class WalletAlertServiceTest {

    @Mock
    NotificationService notificationService;
    @Mock
    OrderWatchRepository orderWatchRepository;
    @Mock
    MarketService marketService;
    @InjectMocks
    WalletAlertService service;

    private static final String DIA = "d1a00000-0000-4000-8000-000000000003";
    private static final Instant NOW = Instant.parse("2026-12-15T11:20:00Z");
    private static final ObjectMapper JSON = new ObjectMapper();

    private final User user = User.builder().id(1L).username("pilot").role("USER").build();

    @BeforeEach
    void setUp() {
        lenient().when(orderWatchRepository.findByUser(user)).thenReturn(Optional.empty());
    }

    @Test
    @DisplayName("birinchi kuzatuv baseline, kamayish / kichik o'zgarish / eski vaqt — xabarsiz")
    void baselineDecreaseSmallAndStale() {
        long t0 = NOW.toEpochMilli();
        assertThat(service.ingest(user, new WalletUpdateRequest(15_000.0, t0), NOW))
                .isEqualTo(new WalletUpdateResultDto("baseline", 0.0));
        assertThat(service.ingest(user, new WalletUpdateRequest(14_000.0, t0 + 1000), NOW))
                .isEqualTo(new WalletUpdateResultDto("decreased", -1000.0));
        assertThat(service.ingest(user, new WalletUpdateRequest(14_000.5, t0 + 2000), NOW))
                .isEqualTo(new WalletUpdateResultDto("unchanged", 0.5));
        assertThat(service.ingest(user, new WalletUpdateRequest(20_000.0, t0 + 500), NOW))
                .isEqualTo(new WalletUpdateResultDto("stale", 0.0));

        verify(notificationService, never()).notifyUser(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("balans >= 1 ₣ oshsa OrderWatch bo'lmasa ham xabar yuboriladi")
    void incomeWithoutOrderWatch() throws Exception {
        long t0 = NOW.toEpochMilli();
        service.ingest(user, new WalletUpdateRequest(15_156.68, t0), NOW);
        WalletUpdateResultDto res = service.ingest(user, new WalletUpdateRequest(21_340.34, t0 + 3000), NOW);

        assertThat(res).isEqualTo(new WalletUpdateResultDto("notified", 6183.66));
        ArgumentCaptor<String> paramsCap = ArgumentCaptor.forClass(String.class);
        verify(notificationService).notifyUser(eq(user), eq(NotificationType.WALLET_INCOME), isNull(),
                eq(WalletAlertService.LINK), paramsCap.capture());
        JsonNode p = JSON.readTree(paramsCap.getValue());
        assertThat(p.path("delta").asDouble()).isEqualTo(6183.66);
        assertThat(p.path("balance").asDouble()).isEqualTo(21340.34);
        assertThat(p.path("matches")).isEmpty();
    }

    @Test
    @DisplayName("OrderWatch ulanganda tushgan summaga mos aktiv sotuv orderini taxmin qiladi")
    void incomeMatchesActiveAskOrder() throws Exception {
        when(orderWatchRepository.findByUser(user))
                .thenReturn(Optional.of(OrderWatch.builder().user(user).nick("FstudioAdm").notify(true).build()));
        when(marketService.bases()).thenReturn(List.of(new MarketBaseDto(DIA, "Хаб «Диа»", 5, NOW, NOW)));
        when(marketService.latestOwnedBook(DIA)).thenReturn(Map.of(
                "quartz", new OrderStanding.Book("Quartz",
                        List.of(new OrderStanding.Order(10.0, 1000.0, "FstudioAdm", false)), List.of()),
                "alumite", new OrderStanding.Book("Alumite",
                        List.of(new OrderStanding.Order(5.0, 100.0, "FstudioAdm", false)), List.of())));
        when(marketService.catalogByCode()).thenReturn(Map.of("quartz",
                CraftItem.builder().id(18L).name("Кварц").nameUz("Kvars").nameEn("Quartz").build()));

        long t0 = NOW.toEpochMilli();
        service.ingest(user, new WalletUpdateRequest(10_000.0, t0), NOW);
        // 618 ta Quartz * 10 = 6180.00 (aniq butun dona/kg mos)
        WalletUpdateResultDto res = service.ingest(user, new WalletUpdateRequest(16_180.0, t0 + 3000), NOW);

        assertThat(res).isEqualTo(new WalletUpdateResultDto("notified", 6180.0));
        ArgumentCaptor<String> paramsCap = ArgumentCaptor.forClass(String.class);
        verify(notificationService).notifyUser(eq(user), eq(NotificationType.WALLET_INCOME), isNull(),
                eq(WalletAlertService.LINK), paramsCap.capture());
        JsonNode matches = JSON.readTree(paramsCap.getValue()).path("matches");
        assertThat(matches).hasSize(1);
        assertThat(matches.get(0).path("code").asText()).isEqualTo("Quartz");
        assertThat(matches.get(0).path("nameUz").asText()).isEqualTo("Kvars");
        assertThat(matches.get(0).path("hub").asText()).isEqualTo("Хаб «Диа»");
    }

    @Test
    @DisplayName("NotificationMarketDeals bilan qoplangan daromadda takroriy WALLET_INCOME chiqmaydi")
    void suppressesCoveredMarketIncomeAndAllowsExcess() throws Exception {
        long t0 = NOW.toEpochMilli();
        service.ingest(user, new WalletUpdateRequest(10_000.0, t0), NOW);
        service.recordMarketIncome(user.getId(), 1_500.0, NOW);

        // Qoplangan summaning yaqinida (+keshbek) -> "covered", xabarsiz
        assertThat(service.ingest(user, new WalletUpdateRequest(11_520.0, t0 + 3000), NOW))
                .isEqualTo(new WalletUpdateResultDto("covered", 1520.0));
        verify(notificationService, never()).notifyUser(any(), any(), any(), any(), any());

        // Bozor sotuvi (1000) + boshqa kirim (4000) birga kelsa -> faqat 4000 haqida xabar
        service.recordMarketIncome(user.getId(), 1_000.0, NOW.plusSeconds(5));
        assertThat(service.ingest(user, new WalletUpdateRequest(16_520.0, t0 + 6000), NOW.plusSeconds(6)))
                .isEqualTo(new WalletUpdateResultDto("notified", 5000.0));
        ArgumentCaptor<String> paramsCap = ArgumentCaptor.forClass(String.class);
        verify(notificationService).notifyUser(eq(user), eq(NotificationType.WALLET_INCOME), isNull(),
                eq(WalletAlertService.LINK), paramsCap.capture());
        assertThat(JSON.readTree(paramsCap.getValue()).path("delta").asDouble()).isEqualTo(4000.0);

        // 30 soniyadan keyin TTL tugaydi — to'liq delta xabar qilinadi
        service.recordMarketIncome(user.getId(), 500.0, NOW.plusSeconds(10));
        assertThat(service.ingest(user, new WalletUpdateRequest(17_020.0, t0 + 45_000), NOW.plusSeconds(45)))
                .isEqualTo(new WalletUpdateResultDto("notified", 500.0));
    }

    @Test
    @DisplayName("noto'g'ri vaqt yoki manfiy balans rad etiladi")
    void rejectsInvalidInput() {
        assertThatThrownBy(() -> service.ingest(user, new WalletUpdateRequest(100.0, NOW.plusSeconds(3600).toEpochMilli()), NOW))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.ingest(user, new WalletUpdateRequest(-1.0, NOW.toEpochMilli()), NOW))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
