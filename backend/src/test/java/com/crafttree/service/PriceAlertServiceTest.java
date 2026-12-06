package com.crafttree.service;

import com.crafttree.dto.PriceAlertDto;
import com.crafttree.dto.PriceAlertRequest;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.PriceAlert;
import com.crafttree.entity.User;
import com.crafttree.repository.PriceAlertRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * {@link PriceAlertService}: shart validatsiyasi va snapshot kelganda tekshirish — bir marta
 * xabar, narx qaytganda qayta qurollanish, hab bo'yicha filtr.
 */
@ExtendWith(MockitoExtension.class)
class PriceAlertServiceTest {

    @Mock
    PriceAlertRepository repository;
    @Mock
    NotificationService notificationService;
    @Mock
    MarketService marketService;
    @InjectMocks
    PriceAlertService service;

    private static final String DIA = "dia";
    private static final String KEO = "keo";
    private final User user = User.builder().id(1L).username("u").role("USER").build();

    private static PriceAlert alert(String side, String direction, double threshold, String baseId) {
        return PriceAlert.builder().id(7L).user(User.builder().id(1L).build())
                .itemCode("Zircon").itemKey("zircon")
                .side(side).direction(direction).threshold(threshold).baseId(baseId).build();
    }

    private static MarketSnapshotIngested snapshot(String baseId, Double ask, Double bid) {
        return new MarketSnapshotIngested(baseId, "Хаб " + baseId,
                List.of(new MarketSnapshotIngested.Quote("Zircon", ask, bid)));
    }

    // ------------------------------------------------------------------ create

    @Test
    @DisplayName("create — to'g'ri shart saqlanadi, kalit kichik harfda")
    void createSaves() {
        when(repository.countByUser(user)).thenReturn(0L);
        when(repository.save(any(PriceAlert.class))).thenAnswer(inv -> inv.getArgument(0));

        PriceAlertDto dto = service.create(user, new PriceAlertRequest(" Zircon ", "bid", "above", 70.0, " "));

        ArgumentCaptor<PriceAlert> saved = ArgumentCaptor.forClass(PriceAlert.class);
        verify(repository).save(saved.capture());
        assertThat(saved.getValue().getItemKey()).isEqualTo("zircon");
        assertThat(saved.getValue().getBaseId()).isNull();
        assertThat(dto.itemCode()).isEqualTo("Zircon");
        assertThat(dto.triggered()).isFalse();
    }

    @Test
    @DisplayName("create — noto'g'ri tomon, yo'nalish yoki narx rad etiladi")
    void createValidates() {
        assertThatThrownBy(() -> service.create(user, new PriceAlertRequest("Zircon", "mid", "above", 1.0, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.create(user, new PriceAlertRequest("Zircon", "bid", "up", 1.0, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.create(user, new PriceAlertRequest("Zircon", "bid", "above", 0.0, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.create(user, new PriceAlertRequest("Zircon", "bid", "above", Double.NaN, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.create(user, new PriceAlertRequest(null, "bid", "above", 1.0, null)))
                .isInstanceOf(IllegalArgumentException.class);
        verify(repository, never()).save(any());
    }

    @Test
    @DisplayName("create — chegaradan ortiq shart 409 (IllegalStateException)")
    void createLimit() {
        when(repository.countByUser(user)).thenReturn((long) PriceAlertService.MAX_PER_USER);

        assertThatThrownBy(() -> service.create(user, new PriceAlertRequest("Zircon", "ask", "below", 60.0, null)))
                .isInstanceOf(IllegalStateException.class);
        verify(repository, never()).save(any());
    }

    @Test
    @DisplayName("delete — boshqa foydalanuvchining sharti topilmaydi (404)")
    void deleteNotOwned() {
        when(repository.findByIdAndUser(9L, user)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.delete(user, 9L)).isInstanceOf(ResponseStatusException.class);
        verify(repository, never()).delete(any());
    }

    // ------------------------------------------------------------------ check

    @Test
    @DisplayName("check — shart bajarilsa bir marta xabar, takroriy snapshotda yana yuborilmaydi")
    void triggersOnce() throws Exception {
        PriceAlert a = alert("bid", "above", 63.0, null);
        when(repository.findByItemKeyIn(Set.of("zircon"))).thenReturn(List.of(a));
        when(marketService.catalogByCode()).thenReturn(java.util.Map.of("zircon",
                CraftItem.builder().id(11L).name("Циркон").nameEn("Zircon").build()));

        assertThat(service.check(snapshot(DIA, 65.0, 63.15))).isEqualTo(1);
        assertThat(service.check(snapshot(DIA, 65.0, 64.0))).isZero();

        assertThat(a.isTriggered()).isTrue();
        assertThat(a.getTriggeredBaseId()).isEqualTo(DIA);
        assertThat(a.getLastPrice()).isEqualTo(63.15);
        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService, times(1)).notifyUser(eq(a.getUser()), eq(NotificationType.PRICE_ALERT),
                isNull(), eq("/market?base=dia&item=Zircon"), params.capture());
        JsonNode p = new ObjectMapper().readTree(params.getValue());
        assertThat(p.get("code").asText()).isEqualTo("Zircon");
        assertThat(p.get("price").asDouble()).isEqualTo(63.15);
        assertThat(p.get("threshold").asDouble()).isEqualTo(63.0);
        assertThat(p.get("hub").asText()).isEqualTo("Хаб dia");
        assertThat(p.get("name").asText()).isEqualTo("Циркон");
        assertThat(p.get("itemId").asLong()).isEqualTo(11L);
    }

    @Test
    @DisplayName("check — narx chegaradan qaytsa qayta qurollanadi va keyingi safar yana xabar beradi")
    void rearms() {
        PriceAlert a = alert("ask", "below", 60.0, null);
        when(repository.findByItemKeyIn(any())).thenReturn(List.of(a));

        assertThat(service.check(snapshot(DIA, 59.0, null))).isEqualTo(1);
        // Boshqa habda shart bajarilmaydi — lekin u ishlagan hab emas, holat o'zgarmaydi
        assertThat(service.check(snapshot(KEO, 70.0, null))).isZero();
        assertThat(a.isTriggered()).isTrue();
        // O'sha habda narx qaytdi — qurollandi
        assertThat(service.check(snapshot(DIA, 61.0, null))).isZero();
        assertThat(a.isTriggered()).isFalse();
        assertThat(service.check(snapshot(KEO, 58.0, null))).isEqualTo(1);

        verify(notificationService, times(2)).notifyUser(any(), eq(NotificationType.PRICE_ALERT), isNull(),
                anyString(), anyString());
    }

    @Test
    @DisplayName("check — bitta habga qo'yilgan shart boshqa habni e'tiborsiz qoldiradi; narx yo'q — bajarilmagan")
    void hubFilterAndMissingSide() {
        PriceAlert hubOnly = alert("bid", "above", 50.0, KEO);
        PriceAlert noBids = alert("bid", "below", 100.0, null);
        when(repository.findByItemKeyIn(any())).thenReturn(List.of(hubOnly, noBids));

        assertThat(service.check(snapshot(DIA, 65.0, 63.0))).isEqualTo(1); // faqat noBids (63 ≤ 100)
        assertThat(hubOnly.isTriggered()).isFalse();
        assertThat(noBids.isTriggered()).isTrue();

        // Xaridorlar yo'q (bid = null) — "past" sharti bajarilgan hisoblanmaydi, qurollanadi
        assertThat(service.check(snapshot(DIA, 65.0, null))).isZero();
        assertThat(noBids.isTriggered()).isFalse();
    }

    @Test
    @DisplayName("check — kod yozilishi farq qilsa ham mos keladi")
    void matchesNormalizedKey() {
        assertThat(PriceAlertService.key("Carbon Mass")).isEqualTo(PriceAlertService.key("carbon_mass"));
        PriceAlert a = alert("ask", "above", 10.0, null);
        when(repository.findByItemKeyIn(Set.of("zircon"))).thenReturn(List.of(a));

        MarketSnapshotIngested ev = new MarketSnapshotIngested(DIA, null,
                List.of(new MarketSnapshotIngested.Quote("ZIRCON", 12.0, null)));
        assertThat(service.check(ev)).isEqualTo(1);
    }

    @Test
    @DisplayName("onSnapshot — tekshiruvdagi xato tashqariga chiqmaydi")
    void onSnapshotSwallows() {
        when(repository.findByItemKeyIn(any())).thenThrow(new IllegalStateException("db down"));

        service.onSnapshot(snapshot(DIA, 1.0, 1.0));
    }
}
