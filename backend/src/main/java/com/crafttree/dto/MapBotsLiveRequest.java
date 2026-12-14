package com.crafttree.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * Recorder har necha soniyada yuboradigan botlarning hozirgi joyi va oxirgi burilish nuqtalari
 * (to'liq yo'l tarixi {@link MapBotsIngestRequest} bilan alohida keladi). {@code t} — kuzatilgan
 * vaqt (unix ms), {@code x}, {@code y} — dunyo hujayrasi, {@code points} — ixtiyoriy {@code [t, x, y, seg]}.
 */
public record MapBotsLiveRequest(@NotNull @Size(min = 1, max = 50) List<@Valid @NotNull Bot> bots) {

    public static final int MAX_BOT_POINTS = 500;

    public record Bot(
            @NotNull UUID id,
            @Size(max = 64) String name,
            @NotNull Long t,
            @NotNull Integer x,
            @NotNull Integer y,
            @Size(max = MAX_BOT_POINTS) List<long[]> points) {

        public Bot(UUID id, String name, Long t, Integer x, Integer y) {
            this(id, name, t, x, y, null);
        }
    }
}
