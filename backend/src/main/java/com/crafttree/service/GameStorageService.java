package com.crafttree.service;

import com.crafttree.dto.GameStorageDto;
import com.crafttree.dto.GameStorageIngestResultDto;
import com.crafttree.dto.GameStorageRequest;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.GameStorage;
import com.crafttree.entity.InventoryItem;
import com.crafttree.entity.User;
import com.crafttree.repository.CraftItemRepository;
import com.crafttree.repository.GameStorageRepository;
import com.crafttree.repository.InventoryRepository;
import com.crafttree.util.GameUnits;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * O'yindagi baza omborlari (recorder o'yin trafigidan yuboradi).
 * <p>
 * Har baza uchun oxirgi holat saqlanadi. Uy bazasining ombori foydalanuvchi inventariga ham
 * yoziladi — faqat o'yin kodi bor itemlar (kodsiz, qo'lda kiritilgan yozuvlarga tegilmaydi).
 * Inventar butun sonli, shuning uchun miqdor pastga yaxlitlanadi: kg itemda butun kg'gacha,
 * dona itemda ({@link GameUnits}) miqdor allaqachon dona soni.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class GameStorageService {

    private final GameStorageRepository storageRepository;
    private final InventoryRepository inventoryRepository;
    private final CraftItemRepository craftItemRepository;
    private final GameVersionService gameVersionService;

    @Transactional
    public GameStorageIngestResultDto ingest(User user, GameStorageRequest req) {
        Map<String, BigDecimal> incoming = new LinkedHashMap<>();
        for (GameStorageRequest.Item it : req.items()) {
            String code = it.code().trim();
            BigDecimal amount = BigDecimal.valueOf(GameUnits.normalize(code, it.amountKg(), req.units()))
                    .setScale(2, RoundingMode.HALF_UP);
            incoming.merge(code, amount, BigDecimal::add);
        }

        GameStorage storage = storageRepository.findByUserAndBaseId(user, req.baseId()).orElse(null);
        // Recorder uzilishdan keyin eski holatni qayta yuborishi mumkin — yangisini bosib ketmasin.
        if (storage != null && req.capturedAt().isBefore(storage.getCapturedAt())) {
            return new GameStorageIngestResultDto("stale", null, List.of());
        }
        if (storage == null) {
            storage = GameStorage.builder().user(user).baseId(req.baseId()).build();
        }
        Map<String, BigDecimal> items = new LinkedHashMap<>();
        if (Boolean.TRUE.equals(req.partial())) {
            items.putAll(storage.getItems());
        }
        items.putAll(incoming);
        items.values().removeIf(v -> v.signum() == 0);
        if (req.baseName() != null && !req.baseName().isBlank()) {
            storage.setBaseName(req.baseName().trim());
        }
        // null — recorder uy bazasini hali bilmaydi: avvalgi belgisi saqlanadi
        if (req.home() != null) {
            storage.setHome(req.home());
        }
        storage.setCapturedAt(req.capturedAt());
        storage.setUpdatedAt(LocalDateTime.now());
        storage.getItems().clear();
        storage.getItems().putAll(items);
        storageRepository.save(storage);
        if (storage.isHome()) {
            storageRepository.clearOtherHomes(user, req.baseId());
        }

        Catalog catalog = catalog();
        List<String> unknown = items.keySet().stream()
                .filter(c -> !catalog.byCode().containsKey(c))
                .sorted()
                .toList();
        Integer synced = storage.isHome() && catalog.versionId() != null
                ? syncInventory(user, items, catalog)
                : null;
        log.info("O'yin ombori: {} ({}) — {} item, inventarga {}, katalogda yo'q: {}",
                storage.getBaseName(), storage.getBaseId(), items.size(), synced, unknown.size());
        return new GameStorageIngestResultDto("updated", synced, unknown);
    }

    @Transactional(readOnly = true)
    public List<GameStorageDto> list(User user) {
        Catalog catalog = catalog();
        return storageRepository.findByUserOrderByHomeDescCapturedAtDesc(user).stream()
                .map(s -> toDto(s, catalog))
                .toList();
    }

    /** Uy bazasi omboridagi kodli itemlar bilan inventarni almashtiradi; yozilgan itemlar sonini qaytaradi. */
    private int syncInventory(User user, Map<String, BigDecimal> items, Catalog catalog) {
        inventoryRepository.deleteGameCodedByUserAndVersion(user, catalog.versionId());
        int written = 0;
        for (Map.Entry<String, BigDecimal> e : items.entrySet()) {
            CraftItem item = catalog.byCode().get(e.getKey());
            if (item == null) {
                continue;
            }
            BigDecimal whole = e.getValue().setScale(0, RoundingMode.FLOOR);
            if (whole.signum() <= 0) {
                continue;
            }
            int qty = whole.min(BigDecimal.valueOf(Integer.MAX_VALUE)).intValue();
            inventoryRepository.save(InventoryItem.builder().user(user).item(item).quantity(qty).build());
            written++;
        }
        return written;
    }

    private GameStorageDto toDto(GameStorage s, Catalog catalog) {
        List<GameStorageDto.Item> items = s.getItems().entrySet().stream()
                .sorted(Map.Entry.<String, BigDecimal>comparingByValue(Comparator.reverseOrder())
                        .thenComparing(Map.Entry.comparingByKey()))
                .map(e -> {
                    CraftItem ci = catalog.byCode().get(e.getKey());
                    boolean pieces = GameUnits.isPieces(e.getKey());
                    return ci == null
                            ? new GameStorageDto.Item(e.getKey(), e.getValue(), pieces, null, null, null, null, null, null)
                            : new GameStorageDto.Item(e.getKey(), e.getValue(), pieces, ci.getId(), ci.getName(),
                                    ci.getNameUz(), ci.getNameEn(), ci.getNameUzCyr(), ci.getImageUrl());
                })
                .toList();
        return new GameStorageDto(s.getBaseId(), s.getBaseName(), s.isHome(), s.getCapturedAt(), items);
    }

    /** Joriy versiyadagi o'yin kodli itemlar; joriy versiya bo'lmasa — bo'sh. */
    private Catalog catalog() {
        Long versionId;
        try {
            versionId = gameVersionService.getCurrent().getId();
        } catch (IllegalStateException e) {
            return new Catalog(null, Map.of());
        }
        Map<String, CraftItem> byCode = new HashMap<>();
        for (CraftItem ci : craftItemRepository.findAllByVersion(versionId)) {
            if (ci.getGameCode() != null) {
                byCode.put(ci.getGameCode(), ci);
            }
        }
        return new Catalog(versionId, byCode);
    }

    private record Catalog(Long versionId, Map<String, CraftItem> byCode) {
    }
}
