package com.crafttree.dto;

import java.time.Instant;
import java.util.List;

/** Habning eng oxirgi snapshoti; har itemda 24 soat oldingi narx ham bor (o'zgarishni ko'rsatish uchun). */
public record MarketLatestDto(
        MarketBaseDto base,
        Long snapshotId,
        Instant capturedAt,
        String source,
        List<MarketItemPriceDto> items) {
}
