package com.crafttree.dto;

import java.util.List;

/**
 * Botning joriy holati va yuki (real vaqtda {@code SCBotListDynamicPatch} va {@code SCBotInventory}
 * xabarlaridan). Barcha maydonlar ixtiyoriy — eski recorder faqat joy va faollik vaqtini beradi.
 */
public record BotTelemetryDto(
        Double cargoKg,
        List<CargoItem> cargo,
        Double energy,
        Double hull,
        String baseId,
        String baseName,
        Boolean hasProgram,
        Integer queueLen,
        String status,
        Long activeAt) {

    public record CargoItem(String code, double amount) {
    }
}
