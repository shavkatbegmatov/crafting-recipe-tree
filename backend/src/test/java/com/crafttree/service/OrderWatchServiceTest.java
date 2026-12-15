package com.crafttree.service;

import com.crafttree.dto.MarketBaseDto;
import com.crafttree.dto.OrderWatchDto;
import com.crafttree.dto.OrderWatchRequest;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.OrderWatch;
import com.crafttree.entity.OrderWatchHit;
import com.crafttree.entity.User;
import com.crafttree.entity.UserMarketDeal;
import com.crafttree.repository.OrderWatchHitRepository;
import com.crafttree.repository.OrderWatchRepository;
import com.crafttree.repository.UserMarketDealRepository;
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
 * {@link OrderWatchService}: nik validatsiyasi va snapshot kelganda tekshirish — o'zib ketilgan
 * order haqida bir marta xabar, narx o'zgartirilgach yana o'zib ketilsa — qayta, order yana eng
 * yaxshi bo'lsa — unutiladi.
 */
@ExtendWith(MockitoExtension.class)
class OrderWatchServiceTest {

    @Mock
    OrderWatchRepository repository;
    @Mock
    OrderWatchHitRepository hitRepository;
    @Mock
    NotificationService notificationService;
    @Mock
    MarketService marketService;
    @Mock
    UserMarketDealRepository dealRepository;
    @InjectMocks
    OrderWatchService service;

    private static final String DIA = "dia";
    private static final Instant NOW = Instant.parse("2026-12-14T10:00:00Z");

    private final User user = User.builder().id(1L).username("u").role("USER").build();
    private final List<OrderWatchHit> store = new ArrayList<>();
    /** Habning joriy kitobi: item kaliti → kitob */
    private final Map<String, OrderStanding.Book> book = new LinkedHashMap<>();

    private static OrderStanding.Order o(double price, double amount, String owner) {
        return new OrderStanding.Order(price, amount, owner, false);
    }

    private void alumite(double mine, double rival) {
        book.put("alumite", new OrderStanding.Book("Alumite", List.of(o(rival, 100, "Rival"), o(mine, 300, "Pilot")), List.of()));
    }

    @BeforeEach
    void setUp() {
        lenient().when(marketService.latestOwnedBook(DIA)).thenAnswer(inv -> book);
        lenient().when(marketService.catalogByCode()).thenReturn(Map.of("alumite",
                CraftItem.builder().id(5L).name("Алюмит").nameEn("Alumite").build()));
        lenient().when(marketService.bases()).thenReturn(List.of(new MarketBaseDto(DIA, "Хаб «Диа»", 1, NOW, NOW)));
        lenient().when(hitRepository.findByUserIdAndBaseId(anyLong(), anyString())).thenAnswer(inv -> {
            Long uid = inv.getArgument(0);
            String base = inv.getArgument(1);
            return store.stream().filter(h -> h.getUserId().equals(uid) && h.getBaseId().equals(base)).toList();
        });
        lenient().when(hitRepository.save(any(OrderWatchHit.class))).thenAnswer(inv -> {
            OrderWatchHit h = inv.getArgument(0);
            if (!store.contains(h)) {
                store.add(h);
            }
            return h;
        });
        lenient().doAnswer(inv -> {
            Iterable<OrderWatchHit> gone = inv.getArgument(0);
            gone.forEach(store::remove);
            return null;
        }).when(hitRepository).deleteAll(anyIterable());
    }

    private void watch(String nick) {
        when(repository.findAllNotifying()).thenReturn(List.of(
                OrderWatch.builder().id(3L).user(user).nick(nick).notify(true).build()));
    }

    private static MarketSnapshotIngested snapshot(String name) {
        return new MarketSnapshotIngested(DIA, name, List.of());
    }

    // ------------------------------------------------------------------ sozlama

    @Test
    @DisplayName("save — bo'sh, juda uzun yoki boshqaruv belgili nik rad etiladi; nik o'zgarsa xabarlar unutiladi")
    void saveValidatesAndResets() {
        assertThatThrownBy(() -> service.save(user, new OrderWatchRequest("  ", true))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(user, new OrderWatchRequest(null, true))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(user, new OrderWatchRequest("a".repeat(65), true))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(user, new OrderWatchRequest("pi\nlot", true))).isInstanceOf(IllegalArgumentException.class);

        when(repository.findByUser(user)).thenReturn(Optional.empty());
        when(repository.save(any(OrderWatch.class))).thenAnswer(inv -> inv.getArgument(0));
        assertThat(service.save(user, new OrderWatchRequest(" Pilot ", null))).isEqualTo(new OrderWatchDto(true, "Pilot", true));
        verify(hitRepository, never()).deleteByUserId(any());

        OrderWatch existing = OrderWatch.builder().id(3L).user(user).nick("Pilot").notify(true).build();
        when(repository.findByUser(user)).thenReturn(Optional.of(existing));
        service.save(user, new OrderWatchRequest("Pilot", true));
        verify(hitRepository, never()).deleteByUserId(any());
        assertThat(service.save(user, new OrderWatchRequest("Pilot2", false))).isEqualTo(new OrderWatchDto(true, "Pilot2", false));
        verify(hitRepository).deleteByUserId(1L);
    }

    @Test
    @DisplayName("get / delete — nik yo'q bo'lsa enabled=false; o'chirilganda xabarlar ham")
    void getAndDelete() {
        when(repository.findByUser(user)).thenReturn(Optional.empty());
        assertThat(service.get(user)).isEqualTo(OrderWatchDto.OFF);
        service.delete(user);
        verify(repository, never()).delete(any());
        verify(hitRepository).deleteByUserId(1L);
    }

    // ------------------------------------------------------------------ check

    @Test
    @DisplayName("check — kuzatuvchi yo'q bo'lsa kitob o'qilmaydi")
    void noWatchers() {
        when(repository.findAllNotifying()).thenReturn(List.of());
        assertThat(service.check(snapshot("Хаб «Диа»"), NOW)).isZero();
        verifyNoInteractions(marketService, hitRepository, notificationService);
    }

    @Test
    @DisplayName("check — o'zib ketilgan order haqida bir marta; narx o'zgartirilgach yana o'zib ketilsa — qayta")
    void notifiesOncePerPrice() throws Exception {
        watch("pilot");
        alumite(2.0, 1.95);
        assertThat(service.check(snapshot(null), NOW)).isEqualTo(1);
        // Raqib yana arzonlashdi, mening narxim o'sha — takror xabar yo'q
        alumite(2.0, 1.9);
        assertThat(service.check(snapshot(null), NOW.plusSeconds(60))).isZero();
        assertThat(store).singleElement().extracting(OrderWatchHit::getRivalPrice).isEqualTo(1.9);
        // Men 1,85 qo'ydim, raqib 1,80 — yana xabar
        alumite(1.85, 1.8);
        assertThat(service.check(snapshot(null), NOW.plusSeconds(120))).isEqualTo(1);

        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService, times(2)).notifyUser(eq(user), eq(NotificationType.ORDER_UNDERCUT), isNull(),
                eq("/trade?mode=orders"), params.capture());
        JsonNode p = new ObjectMapper().readTree(params.getAllValues().get(0));
        // Snapshotda hab nomi bo'lmasa — bazalar ro'yxatidan
        assertThat(p.get("hub").asText()).isEqualTo("Хаб «Диа»");
        assertThat(p.get("count").asInt()).isEqualTo(1);
        JsonNode first = p.get("orders").get(0);
        assertThat(first.get("code").asText()).isEqualTo("Alumite");
        assertThat(first.get("name").asText()).isEqualTo("Алюмит");
        assertThat(first.get("side").asText()).isEqualTo("ask");
        assertThat(first.get("myPrice").asDouble()).isEqualTo(2.0);
        assertThat(first.get("rivalPrice").asDouble()).isEqualTo(1.95);
        assertThat(new ObjectMapper().readTree(params.getValue()).get("orders").get(0).get("myPrice").asDouble()).isEqualTo(1.85);
    }

    @Test
    @DisplayName("check — order yana eng yaxshi bo'lsa yoki yo'qolsa unutiladi, keyin yana xabar")
    void forgetsWhenBestAgain() {
        watch("Pilot");
        alumite(2.0, 1.95);
        assertThat(service.check(snapshot("Хаб «Диа»"), NOW)).isEqualTo(1);
        alumite(1.9, 1.95); // endi men eng arzon
        assertThat(service.check(snapshot("Хаб «Диа»"), NOW.plusSeconds(60))).isZero();
        assertThat(store).isEmpty();
        alumite(1.9, 1.85);
        assertThat(service.check(snapshot("Хаб «Диа»"), NOW.plusSeconds(120))).isEqualTo(1);
        book.clear(); // order sotilib ketdi
        assertThat(service.check(snapshot("Хаб «Диа»"), NOW.plusSeconds(180))).isZero();
        assertThat(store).isEmpty();
        verify(marketService, never()).bases();
    }

    @Test
    @DisplayName("check — boshqa nik yoki raqobat yo'q — xabar yo'q")
    void otherNick() {
        watch("Someone");
        alumite(2.0, 1.95);
        assertThat(service.check(snapshot("Хаб «Диа»"), NOW)).isZero();
        verifyNoInteractions(notificationService);
    }

    @Test
    @DisplayName("check — oldingi snapshotga nisbatan order hajmi kamaysa ORDER_FILLED yuboriladi")
    void notifiesOrderFilled() throws Exception {
        watch("Pilot");
        Map<String, OrderStanding.Book> prev = Map.of("alumite",
                new OrderStanding.Book("Alumite", List.of(o(2.0, 500, "Pilot")), List.of()));
        when(marketService.previousOwnedBook(DIA)).thenReturn(prev);
        book.put("alumite", new OrderStanding.Book("Alumite", List.of(o(2.0, 150, "Pilot"), o(2.5, 100, "Rival")), List.of()));

        assertThat(service.check(snapshot("Хаб «Диа»"), NOW)).isEqualTo(1);

        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService).notifyUser(eq(user), eq(NotificationType.ORDER_FILLED), isNull(),
                eq(MarketDealService.HISTORY_LINK), params.capture());
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<UserMarketDeal>> savedCap = ArgumentCaptor.forClass(List.class);
        verify(dealRepository).saveAll(savedCap.capture());
        assertThat(savedCap.getValue()).singleElement().satisfies(d -> {
            assertThat(d.getItemCode()).isEqualTo("Alumite");
            assertThat(d.getQty()).isEqualTo(350.0);
            assertThat(d.isExact()).isFalse();
        });
        JsonNode p = new ObjectMapper().readTree(params.getValue());
        assertThat(p.get("hub").asText()).isEqualTo("Хаб «Диа»");
        JsonNode first = p.get("fills").get(0);
        assertThat(first.get("code").asText()).isEqualTo("Alumite");
        assertThat(first.get("side").asText()).isEqualTo("ask");
        assertThat(first.get("filledQty").asDouble()).isEqualTo(350.0);
        assertThat(first.get("remainingQty").asDouble()).isEqualTo(150.0);
        assertThat(first.get("total").asDouble()).isEqualTo(700.0);
        assertThat(first.get("complete").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("check — NotificationMarketDeals bilan allaqachon xabar qilingan miqdor takrorlanmaydi")
    void suppressesAlreadyReportedLiveFills() throws Exception {
        watch("Pilot");
        Map<String, OrderStanding.Book> prev = Map.of("alumite",
                new OrderStanding.Book("Alumite", List.of(o(2.0, 500, "Pilot")), List.of()));
        when(marketService.previousOwnedBook(DIA)).thenReturn(prev);
        book.put("alumite", new OrderStanding.Book("Alumite", List.of(o(2.0, 150, "Pilot")), List.of()));

        // To'liq qoplanganda -> 0 ta bildirishnoma
        service.recordLiveFills(user.getId(), DIA, List.of(new OrderWatchService.LiveFill("alumite", "ask", 350.0)), NOW);
        assertThat(service.check(snapshot("Хаб «Диа»"), NOW.plusSeconds(5))).isZero();
        verifyNoInteractions(notificationService);
        verify(dealRepository, never()).saveAll(any());

        // Qisman qoplanganda (200 qoplangan, 350 kamaygan) -> faqat qolgan 150 haqida xabar
        service.recordLiveFills(user.getId(), DIA, List.of(new OrderWatchService.LiveFill("alumite", "ask", 200.0)), NOW.plusSeconds(10));
        assertThat(service.check(snapshot("Хаб «Диа»"), NOW.plusSeconds(15))).isEqualTo(1);
        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService).notifyUser(eq(user), eq(NotificationType.ORDER_FILLED), isNull(),
                eq(MarketDealService.HISTORY_LINK), params.capture());
        assertThat(new ObjectMapper().readTree(params.getValue()).get("fills").get(0).get("filledQty").asDouble())
                .isEqualTo(150.0);
    }
}
