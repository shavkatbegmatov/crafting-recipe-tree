package com.crafttree.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

/**
 * Recorder'dan o'yinchining joriy ₣ balansi ({@code SCUserInventory}, 21-tur).
 * {@code t} — kuzatilgan vaqt (unix ms).
 */
public record WalletUpdateRequest(
        @NotNull @DecimalMin("0.0") @DecimalMax("1000000000000.0") Double fed,
        @NotNull Long t) {
}
