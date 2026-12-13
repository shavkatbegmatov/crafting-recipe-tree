package com.crafttree.dto;

import java.util.List;
import java.util.UUID;

/**
 * Bot egasiga {@code /user/queue/map-bots} orqali boradigan jonli xabar: botlarning hozirgi joyi.
 * {@code t} — kuzatilgan vaqt (unix ms), {@code name} — kelmagan bo'lsa {@code null}.
 */
public record MapBotsLiveDto(List<Bot> bots) {

    public record Bot(UUID id, String name, long t, int x, int y) {
    }
}
