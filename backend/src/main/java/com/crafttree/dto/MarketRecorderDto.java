package com.crafttree.dto;

import java.time.Instant;
import java.util.List;

/**
 * Admin uchun: market recorder'i bilan ma'lumot yuboradigan (yoki yuborishga ruxsati bor)
 * foydalanuvchi va uning oxirgi {@code days} kundagi faolligi.
 *
 * @param marketRecorder admin bergan ruxsat (adminlarda rol orqali doim bor — {@code canRecord})
 * @param canRecord      hozir token yaratib, ma'lumot yubora oladimi
 * @param activeTokens   bekor qilinmagan tokenlar soni
 * @param snapshots      davr ichida yuborgan market snapshotlari soni
 * @param hubs           davr ichida narxini yuborgan hablar (nomi, bo'lmasa id)
 */
public record MarketRecorderDto(
        Long userId,
        String username,
        String displayName,
        String role,
        boolean enabled,
        boolean marketRecorder,
        boolean canRecord,
        int activeTokens,
        Instant lastTokenUsedAt,
        long snapshots,
        Instant lastSnapshotAt,
        List<String> hubs) {
}
