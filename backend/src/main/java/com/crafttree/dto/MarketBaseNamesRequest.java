package com.crafttree.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.util.List;

/**
 * Recorder bilgan hab nomlari (o'yin o'zi yuboradigan ro'yxatdan yoki qo'lda berilgan).
 * Nom snapshot yuborilgandan keyin kelishi mumkin — shuning uchun alohida yuboriladi.
 */
public record MarketBaseNamesRequest(
        @NotNull @Size(min = 1, max = 200) List<@Valid @NotNull Entry> bases) {

    public record Entry(
            @NotBlank @Size(max = 64) @Pattern(regexp = "[A-Za-z0-9:._-]+", message = "Invalid baseId")
            String id,
            @Size(max = 128) String name) {
    }
}
