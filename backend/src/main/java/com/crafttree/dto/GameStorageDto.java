package com.crafttree.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/**
 * Inventar sahifasi uchun: bitta baza ombori, itemlar joriy versiyadagi saytdagi
 * itemlarga bog'langan holda (bog'lanmaganida {@code itemId == null}).
 */
public record GameStorageDto(
        String baseId,
        String baseName,
        boolean home,
        Instant capturedAt,
        List<Item> items) {

    public record Item(String code, BigDecimal amountKg, Long itemId, String name, String nameUz,
                       String nameEn, String nameUzCyr, String imageUrl) {
    }
}
