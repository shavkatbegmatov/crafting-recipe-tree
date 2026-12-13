package com.crafttree.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * Recorder har necha soniyada yuboradigan botlarning hozirgi joyi (yo'l emas — u
 * {@link MapBotsIngestRequest} bilan alohida keladi). {@code t} — kuzatilgan vaqt (unix ms),
 * {@code x}, {@code y} — dunyo hujayrasi.
 */
public record MapBotsLiveRequest(@NotNull @Size(min = 1, max = 50) List<@Valid @NotNull Bot> bots) {

    public record Bot(
            @NotNull UUID id,
            @Size(max = 64) String name,
            @NotNull Long t,
            @NotNull Integer x,
            @NotNull Integer y) {
    }
}
