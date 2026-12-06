package com.crafttree.service;

import com.crafttree.dto.GameStorageDto;
import com.crafttree.dto.GameStorageIngestResultDto;
import com.crafttree.dto.GameStorageRequest;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.GameStorage;
import com.crafttree.entity.GameVersion;
import com.crafttree.entity.InventoryItem;
import com.crafttree.entity.User;
import com.crafttree.repository.CraftItemRepository;
import com.crafttree.repository.GameStorageRepository;
import com.crafttree.repository.InventoryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * {@link GameStorageService}: o'yin ombori holatini qabul qilish va uy bazasidan inventarni sinxronlash.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class GameStorageServiceTest {

    @Mock GameStorageRepository storageRepository;
    @Mock InventoryRepository inventoryRepository;
    @Mock CraftItemRepository craftItemRepository;
    @Mock GameVersionService gameVersionService;
    @InjectMocks GameStorageService service;

    static final String HOME = "4cab2e60-a8e4-4400-be34-bc6a2f873f9e";
    final User user = User.builder().id(7L).username("admin").build();
    final Instant now = Instant.parse("2026-12-06T00:00:00Z");
    CraftItem iron;
    CraftItem beryl;
    CraftItem manual;

    @BeforeEach
    void setUp() {
        GameVersion v = GameVersion.builder().id(2L).version("5.9.0").build();
        when(gameVersionService.getCurrent()).thenReturn(v);
        iron = CraftItem.builder().id(1L).name("Meteoric Iron").gameCode("MeteoricIron").gameVersion(v).build();
        beryl = CraftItem.builder().id(2L).name("Beryl").gameCode("Beryl").gameVersion(v).build();
        manual = CraftItem.builder().id(3L).name("Qo'lda").gameVersion(v).build();
        when(craftItemRepository.findAllByVersion(2L)).thenReturn(List.of(iron, beryl, manual));
        when(storageRepository.findByUserAndBaseId(any(), any())).thenReturn(Optional.empty());
        when(storageRepository.save(any(GameStorage.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private static GameStorageRequest request(Boolean home, Instant at, Map<String, Double> items) {
        return request(home, false, at, items);
    }

    private static GameStorageRequest request(Boolean home, boolean partial, Instant at, Map<String, Double> items) {
        return request(home, partial, at, items, 2);
    }

    private static GameStorageRequest request(Boolean home, boolean partial, Instant at, Map<String, Double> items,
                                              Integer units) {
        return new GameStorageRequest(HOME, "Valetudo Deep", home, partial, at,
                items.entrySet().stream().map(e -> new GameStorageRequest.Item(e.getKey(), e.getValue())).toList(),
                units);
    }

    @Test
    @DisplayName("uy bazasi: ombor saqlanadi, kodli itemlar inventarga butun kg bo'lib yoziladi")
    void homeStorageSyncsInventory() {
        Map<String, Double> items = new java.util.LinkedHashMap<>();
        items.put("MeteoricIron", 114.47);
        items.put("Beryl", 0.61);          // 1 kg'dan kam — inventarga tushmaydi
        items.put("Uraninite", 29.55);     // katalogda yo'q
        items.put("Water", 0.0);           // nol — tashlab ketiladi

        GameStorageIngestResultDto res = service.ingest(user, request(true, now, items));

        ArgumentCaptor<GameStorage> saved = ArgumentCaptor.forClass(GameStorage.class);
        verify(storageRepository).save(saved.capture());
        assertThat(saved.getValue().isHome()).isTrue();
        assertThat(saved.getValue().getItems()).containsOnlyKeys("MeteoricIron", "Beryl", "Uraninite");
        assertThat(saved.getValue().getItems().get("MeteoricIron")).isEqualByComparingTo("114.47");

        verify(inventoryRepository).deleteGameCodedByUserAndVersion(user, 2L);
        ArgumentCaptor<InventoryItem> inv = ArgumentCaptor.forClass(InventoryItem.class);
        verify(inventoryRepository, times(1)).save(inv.capture());
        assertThat(inv.getValue().getItem()).isSameAs(iron);
        assertThat(inv.getValue().getQuantity()).isEqualTo(114);

        assertThat(res.status()).isEqualTo("updated");
        assertThat(res.inventoryItems()).isEqualTo(1);
        assertThat(res.unknownCodes()).containsExactly("Uraninite");
        verify(storageRepository).clearOtherHomes(user, HOME);
    }

    @Test
    @DisplayName("boshqa baza: ombor saqlanadi, inventarga tegilmaydi")
    void otherBaseDoesNotTouchInventory() {
        GameStorageIngestResultDto res = service.ingest(user, request(false, now, Map.of("MeteoricIron", 10.0)));

        assertThat(res.inventoryItems()).isNull();
        verify(inventoryRepository, never()).deleteGameCodedByUserAndVersion(any(), any());
        verify(inventoryRepository, never()).save(any());
    }

    @Test
    @DisplayName("eski holat (vaqti oldinroq) yangisini bosib ketmaydi")
    void staleSnapshotIgnored() {
        GameStorage existing = GameStorage.builder().id(5L).user(user).baseId(HOME).home(true)
                .capturedAt(now).items(new HashMap<>(Map.of("Beryl", new BigDecimal("3.00")))).build();
        when(storageRepository.findByUserAndBaseId(user, HOME)).thenReturn(Optional.of(existing));

        GameStorageIngestResultDto res = service.ingest(user,
                request(true, now.minusSeconds(60), Map.of("MeteoricIron", 10.0)));

        assertThat(res.status()).isEqualTo("stale");
        assertThat(existing.getItems()).containsOnlyKeys("Beryl");
        verify(storageRepository, never()).save(any());
        verify(inventoryRepository, never()).save(any());
    }

    @Test
    @DisplayName("recorder uy bazasini bilmasa (home=null) — saytdagi avvalgi belgi saqlanadi")
    void unknownHomeKeepsPreviousFlag() {
        GameStorage existing = GameStorage.builder().id(5L).user(user).baseId(HOME).home(true)
                .capturedAt(now.minusSeconds(600)).items(new HashMap<>()).build();
        when(storageRepository.findByUserAndBaseId(user, HOME)).thenReturn(Optional.of(existing));

        GameStorageIngestResultDto res = service.ingest(user, request(null, now, Map.of("Beryl", 12.9)));

        assertThat(existing.isHome()).isTrue();
        assertThat(existing.getItems()).containsOnlyKeys("Beryl");
        assertThat(res.inventoryItems()).isEqualTo(1);
    }

    @Test
    @DisplayName("qisman yangilanish: avvalgi holat ustiga yoziladi, 0 kg item olib tashlanadi")
    void partialUpdateMergesIntoPrevious() {
        GameStorage existing = GameStorage.builder().id(5L).user(user).baseId(HOME).home(true)
                .capturedAt(now.minusSeconds(600)).items(new HashMap<>(Map.of(
                        "Beryl", new BigDecimal("3.00"),
                        "MeteoricIron", new BigDecimal("50.00"),
                        "Uraninite", new BigDecimal("7.00")))).build();
        when(storageRepository.findByUserAndBaseId(user, HOME)).thenReturn(Optional.of(existing));

        Map<String, Double> patch = new java.util.LinkedHashMap<>();
        patch.put("MeteoricIron", 80.5);
        patch.put("Uraninite", 0.0);
        GameStorageIngestResultDto res = service.ingest(user, request(null, true, now, patch));

        assertThat(existing.getItems()).containsOnlyKeys("Beryl", "MeteoricIron");
        assertThat(existing.getItems().get("Beryl")).isEqualByComparingTo("3.00");
        assertThat(existing.getItems().get("MeteoricIron")).isEqualByComparingTo("80.50");
        // Inventarga birlashgan to'liq holat yoziladi
        assertThat(res.inventoryItems()).isEqualTo(2);
    }

    @Test
    @DisplayName("to'liq holat (partial=false) avvalgisini butunlay almashtiradi")
    void fullUpdateReplacesPrevious() {
        GameStorage existing = GameStorage.builder().id(5L).user(user).baseId(HOME).home(true)
                .capturedAt(now.minusSeconds(600)).items(new HashMap<>(Map.of(
                        "Beryl", new BigDecimal("3.00")))).build();
        when(storageRepository.findByUserAndBaseId(user, HOME)).thenReturn(Optional.of(existing));

        service.ingest(user, request(null, now, Map.of("MeteoricIron", 10.0)));

        assertThat(existing.getItems()).containsOnlyKeys("MeteoricIron");
    }

    @Test
    @DisplayName("dona itemlar: inventarga dona soni yoziladi; eski recorder (units yo'q) yuborgani ×100 tuzatiladi")
    void pieceItems() {
        CraftItem filter = CraftItem.builder().id(4L).name("Filter").gameCode("Filter").build();
        when(craftItemRepository.findAllByVersion(2L)).thenReturn(List.of(iron, filter));

        service.ingest(user, request(true, false, now, Map.of("Filter", 7.0, "MeteoricIron", 2.5), 2));
        ArgumentCaptor<GameStorage> saved = ArgumentCaptor.forClass(GameStorage.class);
        verify(storageRepository).save(saved.capture());
        assertThat(saved.getValue().getItems().get("Filter")).isEqualByComparingTo("7");
        ArgumentCaptor<InventoryItem> inv = ArgumentCaptor.forClass(InventoryItem.class);
        verify(inventoryRepository, times(2)).save(inv.capture());
        assertThat(inv.getAllValues()).filteredOn(i -> i.getItem() == filter)
                .singleElement().extracting(InventoryItem::getQuantity).isEqualTo(7);

        GameStorageIngestResultDto legacy = service.ingest(user,
                request(true, false, now.plusSeconds(1), Map.of("Filter", 0.07, "MeteoricIron", 2.5), null));
        verify(storageRepository, times(2)).save(saved.capture());
        assertThat(saved.getValue().getItems().get("Filter")).isEqualByComparingTo("7");
        assertThat(saved.getValue().getItems().get("MeteoricIron")).isEqualByComparingTo("2.5");
        assertThat(legacy.inventoryItems()).isEqualTo(2);
    }

    @Test
    @DisplayName("ro'yxat: itemlar saytdagi itemga bog'lanadi, ko'pi birinchi")
    void listMapsToCatalog() {
        GameStorage s = GameStorage.builder().id(5L).user(user).baseId(HOME).baseName("Valetudo Deep").home(true)
                .capturedAt(now).items(new HashMap<>(Map.of(
                        "Beryl", new BigDecimal("3.00"),
                        "MeteoricIron", new BigDecimal("114.47"),
                        "Uraninite", new BigDecimal("5.00")))).build();
        when(storageRepository.findByUserOrderByHomeDescCapturedAtDesc(user)).thenReturn(List.of(s));

        List<GameStorageDto> list = service.list(user);

        assertThat(list).hasSize(1);
        assertThat(list.get(0).items()).extracting(GameStorageDto.Item::code)
                .containsExactly("MeteoricIron", "Uraninite", "Beryl");
        assertThat(list.get(0).items().get(0).itemId()).isEqualTo(1L);
        assertThat(list.get(0).items().get(0).pieces()).isFalse();
        assertThat(list.get(0).items().get(1).itemId()).isNull();
    }
}
