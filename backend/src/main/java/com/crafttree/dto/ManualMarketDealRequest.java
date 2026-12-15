package com.crafttree.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;

/**
 * Foydalanuvchi tomonidan qo'lda kiritiladigan bozor bitimi ({@code POST /api/market/deals/manual}).
 */
public record ManualMarketDealRequest(
        @NotBlank @Size(max = 64) String code,
        @NotBlank String side,
        @NotNull @DecimalMin("0.01") @DecimalMax("1000000000000.0") Double qty,
        @NotNull @DecimalMin("0.01") @DecimalMax("1000000000000.0") Double price,
        @DecimalMin("0.0") @DecimalMax("1000000000000.0") Double total,
        @DecimalMin("0.0") @DecimalMax("1000000000000.0") Double cashback,
        @Size(max = 64) String baseId,
        @Size(max = 128) String baseName,
        @Size(max = 255) String note,
        LocalDateTime dealtAt) {
}
