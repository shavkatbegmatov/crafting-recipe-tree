package com.crafttree.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

/**
 * Recorder yuboradigan qazish ko'paytmalari. {@code capturedAt} — o'yinda kuzatilgan vaqt; qolganlari
 * {@link MiningProfileDto} dagidek.
 */
public record MiningProfileRequest(
        @NotNull Instant capturedAt,
        @NotNull @Size(max = 64) List<MiningProfileDto.@Valid @NotNull Skill> skills,
        @NotNull @Size(max = 50) List<MiningProfileDto.@Valid @NotNull Bot> bots) {
}
