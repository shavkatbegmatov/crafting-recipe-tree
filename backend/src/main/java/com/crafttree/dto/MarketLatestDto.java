package com.crafttree.dto;

import java.time.Instant;
import java.util.List;

/**
 * Habning eng oxirgi snapshoti; har itemda 24 soat oldingi narx ham bor (o'zgarishni ko'rsatish uchun).
 *
 * @param capturedAt snapshot vaqti (narx shu paytda o'zgargan)
 * @param seenAt     shu narxlar oxirgi marta tasdiqlangan vaqt ({@code capturedAt} yoki undan keyin)
 */
public record MarketLatestDto(
        MarketBaseDto base,
        Long snapshotId,
        Instant capturedAt,
        Instant seenAt,
        String source,
        List<MarketItemPriceDto> items) {
}
