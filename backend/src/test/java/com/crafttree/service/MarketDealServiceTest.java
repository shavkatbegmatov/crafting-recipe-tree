package com.crafttree.service;

import com.crafttree.dto.ManualMarketDealRequest;
import com.crafttree.dto.MarketBaseDto;
import com.crafttree.dto.MarketDealHistoryDto;
import com.crafttree.dto.MarketDealsRequest;
import com.crafttree.dto.MarketDealsResultDto;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.User;
import com.crafttree.entity.UserMarketDeal;
import com.crafttree.repository.UserMarketDealRepository;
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
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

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
    @Mock
    UserMarketDealRepository dealRepository;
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
                isNull(), eq(MarketDealService.HISTORY_LINK), paramsCap.capture());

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

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<UserMarketDeal>> savedCap = ArgumentCaptor.forClass(List.class);
        verify(dealRepository).saveAll(savedCap.capture());
        List<UserMarketDeal> saved = savedCap.getValue();
        assertThat(saved).hasSize(2);
        assertThat(saved.get(0).getItemCode()).isEqualTo("Water");
        assertThat(saved.get(0).getQty()).isEqualTo(150.0);
        assertThat(saved.get(0).getCashback()).isEqualTo(12.5);
        assertThat(saved.get(0).getBalance()).isEqualTo(114693.29);
        assertThat(saved.get(0).isExact()).isTrue();
        assertThat(saved.get(1).getItemCode()).isEqualTo("Drill");
        assertThat(saved.get(1).getCashback()).isZero();
    }

    @Test
    @DisplayName("history — umumiy yig'indi, itemlar kesimi, filtrlar va qo'lda qo'shish/o'chirish")
    void historyManualAndDelete() {
        LocalDateTime t1 = LocalDateTime.of(2026, 12, 15, 12, 0);
        LocalDateTime t2 = LocalDateTime.of(2026, 12, 15, 11, 0);
        when(dealRepository.findByUserIdOrderByDealtAtDescIdDesc(eq(7L), any())).thenReturn(List.of(
                UserMarketDeal.builder().id(1L).user(user).baseId(DIA).baseName("Хаб «Диа»")
                        .itemCode("Water").side("ask").qty(100).price(15).total(1500).cashback(10).dealtAt(t1).build(),
                UserMarketDeal.builder().id(2L).user(user).baseId(CARPO)
                        .itemCode("Water").side("bid").qty(40).price(10).total(400).cashback(0).dealtAt(t2).build()));
        when(marketService.catalogByCode()).thenReturn(Map.of(
                "water", CraftItem.builder().id(1L).name("Вода").nameUz("Suv").nameEn("Water").build()));
        when(marketService.bases()).thenReturn(List.of(new MarketBaseDto(CARPO, "Хаб «Марекс», Карпо", 1, NOW, NOW)));

        MarketDealHistoryDto all = service.history(user, null, null, null);
        assertThat(all.summary()).isEqualTo(new MarketDealHistoryDto.Summary(2, 1, 1, 1500.0, 400.0, 10.0, 1110.0));
        assertThat(all.deals().get(1).hub()).isEqualTo("Хаб «Марекс», Карпо");
        assertThat(all.byItem()).singleElement().satisfies(it -> {
            assertThat(it.soldQty()).isEqualTo(100.0);
            assertThat(it.avgSellPrice()).isEqualTo(15.0);
            assertThat(it.boughtQty()).isEqualTo(40.0);
            assertThat(it.avgBuyPrice()).isEqualTo(10.0);
            assertThat(it.netTotal()).isEqualTo(1110.0);
        });

        MarketDealHistoryDto onlySell = service.history(user, null, "ask", DIA);
        assertThat(onlySell.summary().totalCount()).isEqualTo(1);
        assertThat(onlySell.deals()).hasSize(1);

        when(dealRepository.save(any())).thenAnswer(inv -> {
            UserMarketDeal d = inv.getArgument(0);
            d.setId(99L);
            return d;
        });
        MarketDealHistoryDto.DealRow manual = service.createManual(user, new ManualMarketDealRequest(
                "Drill", "bid", 2.0, 1500.0, null, null, CARPO, null, "test", t1));
        assertThat(manual.id()).isEqualTo(99L);
        assertThat(manual.total()).isEqualTo(3000.0);
        assertThat(manual.pieces()).isTrue();
        assertThat(manual.manual()).isTrue();
        assertThat(manual.hub()).isEqualTo("Хаб «Марекс», Карпо");

        UserMarketDeal existing = UserMarketDeal.builder().id(99L).user(user).build();
        when(dealRepository.findByIdAndUserId(99L, 7L)).thenReturn(Optional.of(existing));
        service.delete(user, 99L);
        verify(dealRepository).delete(existing);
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
