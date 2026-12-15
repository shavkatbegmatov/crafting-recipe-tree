package com.crafttree.service;

import com.crafttree.dto.MarketBaseDto;
import com.crafttree.dto.MarketDealsRequest;
import com.crafttree.dto.MarketDealsResultDto;
import com.crafttree.entity.CraftItem;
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

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MarketDealServiceTest {

    @Mock
    NotificationService notificationService;
    @Mock
    MarketService marketService;
    @Mock
    WalletAlertService walletAlertService;
    @Mock
    OrderWatchService orderWatchService;
    @InjectMocks
    MarketDealService service;

    private static final String DIA = "d1a00000-0000-4000-8000-000000000003";
    private static final String CARPO = "ca62a000-0000-4000-8000-000000000002";
    private static final Instant NOW = Instant.parse("2026-12-16T00:15:00Z");
    private static final ObjectMapper JSON = new ObjectMapper();

    private final User user = User.builder().id(7L).username("pilot").role("USER").build();

    @Test
    @DisplayName("bitimlarni hab bo'yicha guruhlaydi, narxga qarab jamlaydi va Wallet/OrderWatch dedupini chaqiradi")
    void ingestsAggregatesAndSuppressesDuplicates() throws Exception {
        when(marketService.catalogByCode()).thenReturn(Map.of(
                "water", CraftItem.builder().id(1L).name("Вода").nameUz("Suv").nameEn("Water").build(),
                "drill", CraftItem.builder().id(2L).name("Бур").nameUz("Burg'u").nameEn("Drill").build()));
        when(marketService.bases()).thenReturn(List.of(new MarketBaseDto(CARPO, "Хаб «Марекс», Карпо", 3, NOW, NOW)));

        MarketDealsRequest req = new MarketDealsRequest(
                NOW.toEpochMilli(),
                114_693.29,
                12.50,
                List.of(
                        new MarketDealsRequest.Deal("o1", DIA, "Хаб «Диа»", "Water", "ask", 100.0, 15.0, 1500.0),
                        new MarketDealsRequest.Deal("o2", DIA, "Хаб «Диа»", "Water", "ask", 50.0, 15.0, 750.0),
                        new MarketDealsRequest.Deal("o3", CARPO, null, "Drill", "bid", 2.0, 1500.0, 3000.0)));

        MarketDealsResultDto res = service.ingest(user, req, NOW);
        assertThat(res).isEqualTo(new MarketDealsResultDto(3, 2));

        ArgumentCaptor<String> paramsCap = ArgumentCaptor.forClass(String.class);
        verify(notificationService, times(2)).notifyUser(eq(user), eq(NotificationType.ORDER_FILLED),
                isNull(), eq(OrderWatchService.LINK), paramsCap.capture());

        JsonNode dia = JSON.readTree(paramsCap.getAllValues().get(0));
        assertThat(dia.get("hub").asText()).isEqualTo("Хаб «Диа»");
        assertThat(dia.get("count").asInt()).isEqualTo(1);
        assertThat(dia.has("balance")).isFalse();
        assertThat(dia.has("cashback")).isFalse();
        JsonNode diaFill = dia.get("fills").get(0);
        assertThat(diaFill.get("code").asText()).isEqualTo("Water");
        assertThat(diaFill.get("filledQty").asDouble()).isEqualTo(150.0);
        assertThat(diaFill.get("total").asDouble()).isEqualTo(2250.0);
        assertThat(diaFill.get("exact").asBoolean()).isTrue();
        assertThat(diaFill.has("remainingQty")).isFalse();

        JsonNode carpo = JSON.readTree(paramsCap.getAllValues().get(1));
        assertThat(carpo.get("hub").asText()).isEqualTo("Хаб «Марекс», Карпо");
        assertThat(carpo.get("cashback").asDouble()).isEqualTo(12.5);
        assertThat(carpo.get("balance").asDouble()).isEqualTo(114693.29);
        assertThat(carpo.get("fills").get(0).get("pieces").asBoolean()).isTrue();

        verify(orderWatchService).recordLiveFills(eq(7L), eq(DIA),
                eq(List.of(new OrderWatchService.LiveFill("water", "ask", 150.0))), eq(NOW));
        verify(orderWatchService).recordLiveFills(eq(7L), eq(CARPO),
                eq(List.of(new OrderWatchService.LiveFill("drill", "bid", 2.0))), eq(NOW));
        // Faqat sotish (ask) tushumi + cashback qoplanadi (xarid emas)
        verify(walletAlertService).recordMarketIncome(eq(7L), eq(2262.5), eq(NOW));
    }

    @Test
    @DisplayName("noto'g'ri vaqt yoki side rad etiladi")
    void rejectsInvalidSideOrTimestamp() {
        MarketDealsRequest badSide = new MarketDealsRequest(NOW.toEpochMilli(), null, null,
                List.of(new MarketDealsRequest.Deal("o1", DIA, "Dia", "Water", "hold", 10.0, 5.0, 50.0)));
        assertThatThrownBy(() -> service.ingest(user, badSide, NOW))
                .isInstanceOf(IllegalArgumentException.class);

        MarketDealsRequest badTime = new MarketDealsRequest(NOW.plusSeconds(3600).toEpochMilli(), null, null,
                List.of(new MarketDealsRequest.Deal("o1", DIA, "Dia", "Water", "ask", 10.0, 5.0, 50.0)));
        assertThatThrownBy(() -> service.ingest(user, badTime, NOW))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
