package com.crafttree.dto;

import com.crafttree.entity.PriceAlert;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;

/**
 * Narx bildirishnomasi sharti va uning holati. Vaqtlar {@link Instant} — brauzer ularni server
 * soat mintaqasidan qat'i nazar to'g'ri o'qiydi (ustunlar JVM mintaqasida yozilgan TIMESTAMP).
 */
public record PriceAlertDto(
        Long id,
        String itemCode,
        String side,
        String direction,
        Double threshold,
        String baseId,
        /** Shart bajarilib, xabar yuborilgan; narx qaytguncha qayta yuborilmaydi */
        boolean triggered,
        Instant lastTriggeredAt,
        Double lastPrice,
        Instant createdAt
) {
    public static PriceAlertDto from(PriceAlert a) {
        return new PriceAlertDto(a.getId(), a.getItemCode(), a.getSide(), a.getDirection(), a.getThreshold(),
                a.getBaseId(), a.isTriggered(), instant(a.getLastTriggeredAt()), a.getLastPrice(),
                instant(a.getCreatedAt()));
    }

    private static Instant instant(LocalDateTime t) {
        return t == null ? null : t.atZone(ZoneId.systemDefault()).toInstant();
    }
}
