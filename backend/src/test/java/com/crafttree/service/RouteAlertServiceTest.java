package com.crafttree.service;

import com.crafttree.dto.MarketBaseDto;
import com.crafttree.dto.RouteAlertDto;
import com.crafttree.dto.RouteAlertRequest;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.RouteAlert;
import com.crafttree.entity.RouteAlertHit;
import com.crafttree.entity.User;
import com.crafttree.repository.RouteAlertHitRepository;
import com.crafttree.repository.RouteAlertRepository;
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

import java.time.Duration;
import java.time.Instant;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * {@link RouteAlertService}: sozlama validatsiyasi va snapshot kelganda tekshirish — yangi yo'l
 * haqida bir marta xabar, chegaradan tushganda va uzoq tasdiqlanmaganda qayta xabar, eski narxli
 * hablar hisobga olinmaydi.
 */
@ExtendWith(MockitoExtension.class)
class RouteAlertServiceTest {

    @Mock
    RouteAlertRepository repository;
    @Mock
    RouteAlertHitRepository hitRepository;
    @Mock
    NotificationService notificationService;
    @Mock
    MarketService marketService;
    @InjectMocks
    RouteAlertService service;

    private static final String MAREKS = "mareks";
    private static final String DIA = "dia";
    private static final String KEO = "keo";
    private static final Instant NOW = Instant.parse("2026-12-14T10:00:00Z");

    private final User user = User.builder().id(1L).username("u").role("USER").build();
    /** Hitlar ombori (xotirada) */
    private final List<RouteAlertHit> store = new ArrayList<>();
    /** Hab → item kaliti → kitob */
    private final Map<String, Map<String, RouteFinder.Book>> books = new HashMap<>();
    /** Hab oxirgi marta kuzatilgan vaqt */
    private final Map<String, Instant> seen = new LinkedHashMap<>();

    private static RouteFinder.Order o(double price, double amount) {
        return new RouteFinder.Order(price, amount);
    }

    private void put(String hub, String code, List<RouteFinder.Order> asks, List<RouteFinder.Order> bids) {
        books.computeIfAbsent(hub, k -> new HashMap<>())
                .put(MarketService.normalize(code), new RouteFinder.Book(code, asks, bids));
    }

    @BeforeEach
    void setUp() {
        // Mareks: ammiak 14,81 va tuz 100 ga sotiladi; Dia: ammiakni 30 ga (200 kg), tuzni 150 ga (10 kg) oladi
        put(MAREKS, "Ammonia", List.of(o(14.81, 500)), List.of());
        put(MAREKS, "Salt", List.of(o(100, 10)), List.of());
        put(DIA, "Ammonia", List.of(), List.of(o(30, 200)));
        put(DIA, "Salt", List.of(), List.of(o(150, 10)));
        // Keo narxlari eski, lekin tuzni juda qimmat oladi
        put(KEO, "Salt", List.of(), List.of(o(900, 10)));
        seen.put(MAREKS, NOW.minus(Duration.ofHours(2)));
        seen.put(DIA, NOW);
        seen.put(KEO, NOW.minus(Duration.ofHours(7)));

        lenient().when(marketService.bases()).thenAnswer(inv -> seen.entrySet().stream()
                .map(e -> new MarketBaseDto(e.getKey(), "Хаб «" + e.getKey() + "»", 1, e.getValue(), e.getValue()))
                .toList());
        lenient().when(marketService.latestBooks(anyCollection())).thenAnswer(inv -> {
            Collection<String> ids = inv.getArgument(0);
            Map<String, Map<String, RouteFinder.Book>> out = new LinkedHashMap<>();
            for (String id : ids) {
                if (books.containsKey(id)) {
                    out.put(id, books.get(id));
                }
            }
            return out;
        });
        lenient().when(marketService.catalogByCode()).thenReturn(Map.of("ammonia",
                CraftItem.builder().id(21L).name("Аммиак").nameEn("Ammonia").build()));
        lenient().when(hitRepository.findTouching(anyLong(), anyString())).thenAnswer(inv -> {
            Long uid = inv.getArgument(0);
            String base = inv.getArgument(1);
            return store.stream().filter(h -> h.getUserId().equals(uid)
                    && (h.getFromBase().equals(base) || h.getToBase().equals(base))).toList();
        });
        lenient().when(hitRepository.save(any(RouteAlertHit.class))).thenAnswer(inv -> {
            RouteAlertHit h = inv.getArgument(0);
            if (!store.contains(h)) {
                store.add(h);
            }
            return h;
        });
        lenient().doAnswer(inv -> {
            Iterable<RouteAlertHit> gone = inv.getArgument(0);
            gone.forEach(store::remove);
            return null;
        }).when(hitRepository).deleteAll(anyIterable());
    }

    private void subscribe(double minProfit) {
        when(repository.findAllWithUser()).thenReturn(List.of(
                RouteAlert.builder().id(3L).user(user).minProfit(minProfit).build()));
    }

    private static MarketSnapshotIngested snapshot(String base) {
        return new MarketSnapshotIngested(base, "Хаб «" + base + "»", List.of());
    }

    private String lastParams(int times) {
        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService, times(times)).notifyUser(eq(user), eq(NotificationType.ROUTE_ALERT), isNull(),
                anyString(), params.capture());
        return params.getValue();
    }

    // ------------------------------------------------------------------ sozlama

    @Test
    @DisplayName("save — noto'g'ri foyda rad etiladi; chegara o'zgarsa avvalgi xabarlar unutiladi")
    void saveValidatesAndResets() {
        assertThatThrownBy(() -> service.save(user, new RouteAlertRequest(0.0))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(user, new RouteAlertRequest(null))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(user, new RouteAlertRequest(Double.NaN))).isInstanceOf(IllegalArgumentException.class);

        when(repository.findByUser(user)).thenReturn(Optional.empty());
        when(repository.save(any(RouteAlert.class))).thenAnswer(inv -> inv.getArgument(0));
        assertThat(service.save(user, new RouteAlertRequest(5000.0))).isEqualTo(new RouteAlertDto(true, 5000.0));
        verify(hitRepository, never()).deleteByUserId(any());

        RouteAlert existing = RouteAlert.builder().id(3L).user(user).minProfit(5000.0).build();
        when(repository.findByUser(user)).thenReturn(Optional.of(existing));
        service.save(user, new RouteAlertRequest(5000.0));
        verify(hitRepository, never()).deleteByUserId(any());
        service.save(user, new RouteAlertRequest(1000.0));
        assertThat(existing.getMinProfit()).isEqualTo(1000.0);
        verify(hitRepository).deleteByUserId(1L);
    }

    @Test
    @DisplayName("get / delete — o'chiq bo'lsa enabled=false; o'chirilganda xabarlar ham")
    void getAndDelete() {
        when(repository.findByUser(user)).thenReturn(Optional.empty());
        assertThat(service.get(user)).isEqualTo(RouteAlertDto.OFF);
        service.delete(user);
        verify(repository, never()).delete(any());
        verify(hitRepository).deleteByUserId(1L);
    }

    // ------------------------------------------------------------------ check

    @Test
    @DisplayName("check — sozlama yo'q bo'lsa hech narsa o'qilmaydi")
    void noAlerts() {
        when(repository.findAllWithUser()).thenReturn(List.of());
        assertThat(service.check(snapshot(DIA), NOW)).isZero();
        verifyNoInteractions(marketService, hitRepository, notificationService);
    }

    @Test
    @DisplayName("check — yangi yo'llar bitta xabarda, eng foydalisi birinchi; takroriy snapshotda xabar yo'q")
    void notifiesOnce() throws Exception {
        subscribe(400);

        assertThat(service.check(snapshot(DIA), NOW)).isEqualTo(1);
        assertThat(service.check(snapshot(DIA), NOW.plusSeconds(60))).isZero();
        assertThat(service.check(snapshot(MAREKS), NOW.plusSeconds(120))).isZero();

        ArgumentCaptor<String> link = ArgumentCaptor.forClass(String.class);
        verify(notificationService).notifyUser(eq(user), eq(NotificationType.ROUTE_ALERT), isNull(), link.capture(), anyString());
        assertThat(link.getValue()).isEqualTo("/trade?fresh=1");
        JsonNode p = new ObjectMapper().readTree(lastParams(1));
        assertThat(p.get("count").asInt()).isEqualTo(2);
        assertThat(p.get("hub").asText()).isEqualTo("Хаб «dia»");
        JsonNode first = p.get("routes").get(0);
        assertThat(first.get("code").asText()).isEqualTo("Ammonia");
        assertThat(first.get("name").asText()).isEqualTo("Аммиак");
        assertThat(first.get("itemId").asLong()).isEqualTo(21L);
        assertThat(first.get("from").asText()).isEqualTo(MAREKS);
        assertThat(first.get("fromName").asText()).isEqualTo("Хаб «mareks»");
        assertThat(first.get("toName").asText()).isEqualTo("Хаб «dia»");
        assertThat(first.get("profit").asDouble()).isEqualTo(3038.0);
        assertThat(first.get("qty").asDouble()).isEqualTo(200.0);
        assertThat(p.get("routes").get(1).get("code").asText()).isEqualTo("Salt");
        assertThat(store).hasSize(2);
        // Keo eski — kitobi o'qilmaydi, u yerdagi qimmat xaridor ham hisobga olinmaydi
        verify(marketService, atLeastOnce()).latestBooks(argThat(ids -> !ids.contains(KEO)));
    }

    @Test
    @DisplayName("check — faqat chegaradan foydalilari; bitta yo'l bo'lsa havola shu item bo'yicha")
    void threshold() {
        subscribe(1000);
        assertThat(service.check(snapshot(DIA), NOW)).isEqualTo(1);
        verify(notificationService).notifyUser(eq(user), eq(NotificationType.ROUTE_ALERT), isNull(),
                eq("/trade?fresh=1&q=Ammonia"), anyString());
        assertThat(store).extracting(RouteAlertHit::getItemKey).containsExactly("ammonia");
    }

    @Test
    @DisplayName("check — yo'l chegaradan tushsa qayta qurollanadi, qaytsa yana xabar")
    void rearmsWhenProfitDrops() {
        subscribe(1000);
        assertThat(service.check(snapshot(DIA), NOW)).isEqualTo(1);

        put(DIA, "Ammonia", List.of(), List.of(o(15, 200)));
        assertThat(service.check(snapshot(DIA), NOW.plusSeconds(60))).isZero();
        assertThat(store).isEmpty();

        put(DIA, "Ammonia", List.of(), List.of(o(30, 200)));
        assertThat(service.check(snapshot(DIA), NOW.plusSeconds(120))).isEqualTo(1);
        verify(notificationService, times(2)).notifyUser(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("check — 6 soatdan ko'p tasdiqlanmagan yo'l qayta ko'rilganda yana xabar beriladi")
    void notifiesAgainAfterLongGap() {
        subscribe(1000);
        assertThat(service.check(snapshot(DIA), NOW)).isEqualTo(1);

        Instant later = NOW.plus(Duration.ofHours(7));
        seen.put(MAREKS, later);
        seen.put(DIA, later);
        assertThat(service.check(snapshot(DIA), later)).isEqualTo(1);
        assertThat(service.check(snapshot(DIA), later.plusSeconds(60))).isZero();
    }

    @Test
    @DisplayName("check — boshqa hablar eski bo'lsa kitoblar o'qilmaydi va avvalgi xabarlar unutiladi")
    void onlyFreshHubs() {
        subscribe(400);
        assertThat(service.check(snapshot(DIA), NOW)).isEqualTo(1);

        Instant later = NOW.plus(Duration.ofHours(7));
        seen.put(DIA, later);
        assertThat(service.check(snapshot(DIA), later)).isZero();
        assertThat(store).isEmpty();
        verify(marketService, times(1)).latestBooks(anyCollection());
    }
}
