package com.crafttree.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Recorder yuboradigan kontraktlar holati (o'yindagi {@code SCContractsState}). Kodlar — o'yindagi enum
 * nomlari (yangi, noma'lum kod — {@code #40}); miqdorlar o'yindagi birlikda (kg yoki dona), pul — ₣.
 * Bazada ham shu ko'rinishda (JSON) turadi.
 */
public record GameContractsRequest(
        @NotNull Instant capturedAt,
        @NotNull @Size(max = 32) List<@Valid @NotNull Offer> offers,
        @NotNull @Size(max = 16) List<@Valid @NotNull Active> active,
        /** Kompaniyalarga mavsumda hamma o'yinchilar kiritgani. */
        @NotNull @Size(max = 32) List<@Valid @NotNull Share> totals,
        /** Shundan o'zimniki. */
        @NotNull @Size(max = 32) List<@Valid @NotNull Share> mine,
        Instant seasonBoundary,
        Instant seasonEnd,
        boolean bonusAvailable,
        Instant bonusReadyAt,
        @Min(0) @Max(1000) int bonusCoef) {

    public record Amount(@NotNull @Size(min = 1, max = 64) String code, @PositiveOrZero double qty) {
    }

    public record Share(@NotNull @Size(min = 1, max = 32) String company, @PositiveOrZero double fed) {
    }

    /** Taklif: {@code durationSeconds} — olingach bajarish uchun beriladigan vaqt (0 — muddatsiz). */
    public record Offer(@NotNull @Size(min = 1, max = 32) String company,
                        @NotNull @Size(min = 1, max = 32) String project,
                        @NotNull @Size(min = 1, max = 32) String template,
                        int stageType, @Min(0) int stageNumber,
                        @NotNull @Size(max = 64) List<@Valid @NotNull Amount> recipe,
                        @PositiveOrZero double reward,
                        @Min(0) int progressDelta, @Min(0) int progress, @Min(0) int cap,
                        int x, int y, boolean fromBaseStorage,
                        @PositiveOrZero double durationSeconds, @Min(0) int objectiveTarget) {
    }

    /** Topshirish o'rniga bajariladigan ish (tanishuv kontraktlarida). */
    public record Check(@NotNull @Size(min = 1, max = 32) String kind, @Size(max = 64) String item,
                        @PositiveOrZero double fed, boolean done, int tech, @Min(0) int count,
                        @Min(0) int progress) {
    }

    /**
     * Olingan kontrakt. Retsept to'liq topshirilganda {@code reward} beriladi va kontrakt davom etadi:
     * {@code deliveredCount} — necha marta topshirilgani, {@code deliveredFed} — shu paytgacha olingan pul.
     */
    public record Active(@NotNull @Size(min = 1, max = 32) String company,
                         @NotNull @Size(min = 1, max = 32) String project,
                         @NotNull @Size(min = 1, max = 32) String template,
                         int stageType, @Min(0) int stageNumber, @NotNull UUID instanceId,
                         @NotNull @Size(max = 64) List<@Valid @NotNull Amount> recipe,
                         @NotNull @Size(max = 64) List<@Valid @NotNull Amount> delivered,
                         @PositiveOrZero double reward,
                         @Min(0) int progressDelta, @Min(0) int progress, @Min(0) int cap,
                         int x, int y, Instant acceptedAt, Instant expiresAt,
                         @Min(0) int deliveredCount, @PositiveOrZero double deliveredFed,
                         @Min(0) @Max(1000) int bonusCoef, boolean fromBaseStorage,
                         @Size(max = 32) String cancelRefund,
                         @Min(0) int objectiveProgress, @Min(0) int objectiveTarget,
                         @NotNull @Size(max = 64) List<@Valid @NotNull Check> checklist, boolean claimable) {
    }
}
