package com.crafttree.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.time.Instant;
import java.util.List;

/**
 * Recorder yuboradigan bitta market snapshoti: bitta habdagi order kitobi.
 * Chegaralar o'yin protokolidagi qiymatlardan kelib chiqqan (bazada ≤64 order/tomon).
 */
public record MarketIngestRequest(
        @NotBlank @Size(max = 64) @Pattern(regexp = "[A-Za-z0-9:._-]+", message = "Invalid baseId")
        String baseId,
        @Size(max = 128) String baseName,
        @NotNull Instant capturedAt,
        @NotBlank @Pattern(regexp = "capture|screenshot", message = "source must be capture or screenshot")
        String source,
        @Size(max = 255) String note,
        @NotNull @Size(min = 1, max = 300) List<@Valid @NotNull Item> items,
        /** Miqdor birligi versiyasi ({@link com.crafttree.util.GameUnits}); eski recorder yubormaydi. */
        @Min(1) @Max(2) Integer units) {

    public record Item(
            @NotBlank @Size(max = 32) @Pattern(regexp = "[A-Za-z0-9_]+", message = "Invalid item code")
            String code,
            /** O'yindagi ItemType tartib raqami — saralash uchun (ixtiyoriy). */
            @Min(0) @Max(1000) Integer index,
            @NotNull @Size(max = 64) List<@Valid @NotNull Order> asks,
            @NotNull @Size(max = 64) List<@Valid @NotNull Order> bids) {
    }

    /**
     * O'yinchilar ataylab bema'ni narx qo'yadi (masalan 999 999 999 999 ₣/kg) — bu haqiqiy
     * ma'lumot, shuning uchun chegara faqat cheksiz/aql bovar qilmaydigan qiymatlarni to'sadi.
     * Eng yaxshi narxga ta'sir qilmaydi: sotishda eng arzoni olinadi.
     */
    public record Order(
            @NotNull @DecimalMin(value = "0", inclusive = false) @DecimalMax("1e15") Double price,
            @DecimalMin("0") @DecimalMax("1e15") Double amountKg,
            @Size(max = 64) String owner,
            boolean npc) {
    }
}
