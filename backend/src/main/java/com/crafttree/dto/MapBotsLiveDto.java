package com.crafttree.dto;

import java.util.List;
import java.util.UUID;

/**
 * Bot egasiga {@code /user/queue/map-bots} orqali boradigan jonli xabar: botlarning hozirgi joyi
 * va oxirgi burilish nuqtalari. {@code t} — kuzatilgan vaqt (unix ms), {@code name} — kelmagan
 * bo'lsa {@code null}, {@code points} — {@code [t, x, y, seg]}.
 */
public record MapBotsLiveDto(List<Bot> bots) {

    public record Bot(UUID id, String name, long t, int x, int y, List<long[]> points, BotTelemetryDto telemetry) {

        public Bot(UUID id, String name, long t, int x, int y) {
            this(id, name, t, x, y, List.of(), null);
        }

        public Bot(UUID id, String name, long t, int x, int y, List<long[]> points) {
            this(id, name, t, x, y, points, null);
        }
    }
}
