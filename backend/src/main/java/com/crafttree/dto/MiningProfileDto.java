package com.crafttree.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Mening qazish ko'paytmalarim — xaritadagi hujayra oynasida o'yindagidek to'liq hisob uchun.
 * Hali kelmagan bo'lsa {@code capturedAt} — {@code null}, ro'yxatlar bo'sh.
 */
public record MiningProfileDto(Instant capturedAt, List<Skill> skills, List<Bot> bots) {

    /** O'rnatilgan ko'nikma: {@code code} — o'yindagi {@code Ability} nomi, {@code mult} — miqdor ko'paytmasi. */
    public record Skill(@NotNull @Size(min = 1, max = 32) String code, @Min(0) int level,
                        @PositiveOrZero @DecimalMax("1000") double mult) {
    }

    /** Ekstraktorlar: shu mineral miqdori ko'paytmasi (1 bo'lsa yuborilmaydi). */
    public record ItemMult(@NotNull @Size(min = 1, max = 64) String code,
                           @PositiveOrZero @DecimalMax("1000") double mult) {
    }

    /**
     * Bot jihozi ta'siri: {@code drill} — ehtimol ko'paytmasi (bur), {@code body} — miqdor ko'paytmasi
     * (korpus); {@code drillCode}, {@code bodyCode} — o'rnatilgan modullar (bo'lmasa {@code null}).
     */
    public record Bot(@NotNull UUID id,
                      @PositiveOrZero @DecimalMax("1000") double drill,
                      @PositiveOrZero @DecimalMax("1000") double body,
                      @Size(max = 64) String drillCode, @Size(max = 64) String bodyCode,
                      @NotNull @Size(max = 256) List<@Valid @NotNull ItemMult> items) {
    }
}
