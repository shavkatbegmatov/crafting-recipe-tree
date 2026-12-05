package com.crafttree.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.time.Instant;
import java.util.List;

/**
 * Recorder yuboradigan bitta baza omborining holati.
 * Bo'sh ombor ham haqiqiy holat (hammasi sotilgan/ishlatilgan) — shuning uchun ro'yxat bo'sh bo'lishi mumkin.
 *
 * @param home    o'yinchining uy bazasimi; {@code null} — recorder hali bilmaydi (avvalgi belgi saqlanadi)
 * @param partial {@code true} — faqat o'zgargan itemlar: avvalgi holat ustiga yoziladi, 0 kg item olib tashlanadi.
 *                O'yin omborni bo'lak-bo'lak (patch) yuborsa, recorder to'liq holatni ko'rmagan bo'lishi mumkin.
 */
public record GameStorageRequest(
        @NotBlank @Size(max = 64) @Pattern(regexp = "[A-Za-z0-9:._-]+", message = "Invalid baseId")
        String baseId,
        @Size(max = 128) String baseName,
        Boolean home,
        Boolean partial,
        @NotNull Instant capturedAt,
        @NotNull @Size(max = 300) List<@Valid @NotNull Item> items) {

    public record Item(
            @NotBlank @Size(max = 32) @Pattern(regexp = "[A-Za-z][A-Za-z0-9_]*", message = "Invalid item code")
            String code,
            @NotNull @DecimalMin("0") @DecimalMax("1e12") Double amountKg) {
    }
}
