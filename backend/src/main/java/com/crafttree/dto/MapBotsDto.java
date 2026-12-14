package com.crafttree.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Foydalanuvchining botlari va {@code from} dan beri yo'li. Nuqta: {@code [unix ms, x, y, seg]}
 * (ixcham bo'lishi uchun massiv; {@code seg = 1} — yangi bo'lak boshi).
 */
public record MapBotsDto(Instant from, List<Bot> bots) {

    public record Bot(UUID id, String name, Instant lastSeenAt, Integer lastX, Integer lastY,
                      List<long[]> points, BotTelemetryDto telemetry) {

        public Bot(UUID id, String name, Instant lastSeenAt, Integer lastX, Integer lastY, List<long[]> points) {
            this(id, name, lastSeenAt, lastX, lastY, points, null);
        }
    }
}
