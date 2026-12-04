package com.crafttree.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/**
 * Kontrakt yaratish yoki to'liq yangilash so'rovi. Validatsiya {@code ContractService}da
 * (bitta joyda, unit test bilan qoplangan).
 *
 * @param deadline mutlaq vaqt, ISO-8601 (masalan {@code 2026-12-06T08:00:00Z}); ixtiyoriy
 */
public record SaveContractRequest(
        String corporation,
        String title,
        String project,
        String referenceCode,
        BigDecimal reward,
        Instant deadline,
        String notes,
        List<RequirementInput> requirements
) {
    /**
     * @param deliveredQuantity ixtiyoriy; berilmasa 0 (hali hech narsa topshirilmagan)
     */
    public record RequirementInput(Long itemId, BigDecimal requiredQuantity, BigDecimal deliveredQuantity) {}
}
