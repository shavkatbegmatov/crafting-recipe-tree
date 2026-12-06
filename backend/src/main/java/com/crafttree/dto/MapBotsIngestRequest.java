package com.crafttree.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Recorder yuboradigan botlar yo'li. Nuqta: {@code [unix ms, x, y, seg]} — x, y dunyo hujayrasi,
 * {@code seg = 1} — yangi bo'lak boshi (oldingi nuqta bilan tutashtirilmaydi). Har bir nuqtaning
 * uzunligi va qiymatlari {@code GameBotTrackService} da tekshiriladi ({@code @Size long[]} type-use
 * annotatsiyasi massivga emas, {@code long} ga tegishli bo'lib qoladi).
 */
public record MapBotsIngestRequest(
        @NotNull Instant capturedAt,
        @NotNull @Size(min = 1, max = 50) List<@Valid @NotNull Bot> bots) {

    /** Bitta so'rovdagi nuqtalar chegarasi (recorder 5000 tadan yuboradi). */
    public static final int MAX_POINTS = 10_000;

    public record Bot(
            @NotNull UUID id,
            @Size(max = 64) String name,
            @NotNull @Size(min = 1, max = MAX_POINTS) List<long[]> points) {
    }
}
