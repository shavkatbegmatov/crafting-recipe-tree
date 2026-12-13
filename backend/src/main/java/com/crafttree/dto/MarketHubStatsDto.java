package com.crafttree.dto;

import java.time.Instant;
import java.util.List;

/**
 * Habning so'nggi davrdagi narx statistikasi — "odatiy narx" bilan solishtirib foydali
 * savdolarni topish uchun.
 *
 * @param from      davr boshi
 * @param hours     davrda bozor narxlari ma'lum bo'lgan vaqt (soat)
 * @param snapshots davr ichidagi snapshotlar soni
 */
public record MarketHubStatsDto(
        String baseId,
        Instant from,
        double hours,
        int snapshots,
        List<MarketItemStatsDto> items) {
}
