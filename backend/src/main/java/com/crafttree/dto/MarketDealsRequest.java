package com.crafttree.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Recorder'dan kelgan aniq market bitimlari ({@code NotificationMarketDeals}).
 * {@code t} — kuzatilgan vaqt (unix ms).
 */
public record MarketDealsRequest(
        @NotNull Long t,
        @DecimalMin("0.0") @DecimalMax("1000000000000.0") Double balance,
        @DecimalMin("0.0") @DecimalMax("1000000000000.0") Double cashback,
        @NotEmpty @Size(max = 64) List<@Valid Deal> deals) {

    public record Deal(
            @Size(max = 64) String orderId,
            @Size(max = 64) String baseId,
            @Size(max = 128) String baseName,
            @NotBlank @Size(max = 64) String code,
            @NotBlank String side,
            @NotNull @DecimalMin("0.0") @DecimalMax("1000000000000.0") Double qty,
            @NotNull @DecimalMin("0.0") @DecimalMax("1000000000000.0") Double price,
            @NotNull @DecimalMin("0.0") @DecimalMax("1000000000000.0") Double total) {
    }
}
