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
    public static final int MAX_CARGO_ITEMS = 64;
    public static final int MAX_EXTRACTION_ITEMS = 64;

    public record CargoItem(@NotNull @Size(min = 1, max = 64) String code, @NotNull Double amount) {
    }

    /** Qazish seansidagi mineral: seans jami, hozirgi tezlik (soatiga) va olinmay qolgani. */
    public record ExtractionItem(@NotNull @Size(min = 1, max = 64) String code, @NotNull Double amount,
                                 Double rate, Double missed) {
    }

    /**
     * Joriy qazish seansi ({@code SCBotExtractionInfo}): {@code at} — oxirgi qazish qadami (unix ms),
     * {@code elapsed} — seans davomiyligi (s). Qazimayotgan botda bu maydon yuborilmaydi.
     */
    public record Extraction(@NotNull Long at, @NotNull Double elapsed,
                             @NotNull @Size(max = MAX_EXTRACTION_ITEMS) List<@Valid @NotNull ExtractionItem> items) {
    }

    public record Bot(
            @NotNull UUID id,
            @Size(max = 64) String name,
            @NotNull Long t,
            @NotNull Integer x,
            @NotNull Integer y,
            @Size(max = MAX_BOT_POINTS) List<long[]> points,
            Double cargoKg,
            @Size(max = MAX_CARGO_ITEMS) List<@Valid @NotNull CargoItem> cargo,
            Double energy,
            Double hull,
            @Size(max = 64) String baseId,
            @Size(max = 128) String baseName,
            Boolean hasProgram,
            Integer queueLen,
            @Valid Extraction extraction,
            /* Yuk ro'yxati to'liqmi; null — eski recorder, u buni bilmaydi */
            Boolean cargoFull) {

        public Bot(UUID id, String name, Long t, Integer x, Integer y) {
            this(id, name, t, x, y, null, null, null, null, null, null, null, null, null, null, null);
        }

        public Bot(UUID id, String name, Long t, Integer x, Integer y, List<long[]> points) {
            this(id, name, t, x, y, points, null, null, null, null, null, null, null, null, null, null);
        }

        public Bot(UUID id, String name, Long t, Integer x, Integer y, List<long[]> points, Double cargoKg,
                   List<CargoItem> cargo, Double energy, Double hull, String baseId, String baseName,
                   Boolean hasProgram, Integer queueLen) {
            this(id, name, t, x, y, points, cargoKg, cargo, energy, hull, baseId, baseName, hasProgram, queueLen,
                    null, null);
        }

        public Bot(UUID id, String name, Long t, Integer x, Integer y, List<long[]> points, Double cargoKg,
                   List<CargoItem> cargo, Double energy, Double hull, String baseId, String baseName,
                   Boolean hasProgram, Integer queueLen, Extraction extraction) {
            this(id, name, t, x, y, points, cargoKg, cargo, energy, hull, baseId, baseName, hasProgram, queueLen,
                    extraction, null);
        }
    }
}
