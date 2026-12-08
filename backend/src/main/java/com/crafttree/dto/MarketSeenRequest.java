package com.crafttree.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.time.Instant;
import java.util.List;

/**
 * Recorder: "shu habning marketi ochiq, narxlar oxirgi yuborgan snapshotimdagidek".
 * Narx o'zgarmasa snapshot yuborilmaydi — bu tasdiq saytdagi yangilik vaqtini oldinga suradi.
 */
public record MarketSeenRequest(
        @NotNull @Size(min = 1, max = 50) List<@Valid @NotNull Entry> bases) {

    /**
     * @param baseId     hab
     * @param snapshotAt tasdiqlanayotgan snapshotning {@code capturedAt} qiymati (recorder yuborgani)
     * @param seenAt     market shu narxlar bilan kuzatilgan vaqt
     */
    public record Entry(
            @NotBlank @Size(max = 64) @Pattern(regexp = "[A-Za-z0-9:._-]+", message = "Invalid baseId")
            String baseId,
            @NotNull Instant snapshotAt,
            @NotNull Instant seenAt) {
    }
}
