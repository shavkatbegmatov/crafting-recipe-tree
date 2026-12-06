package com.crafttree.dto;

/**
 * Narx bildirishnomasi shartini yaratish. Validatsiya {@code PriceAlertService}da.
 *
 * @param itemCode  o'yin kodi, masalan {@code Coltan}
 * @param side      {@code bid} — xaridorlar narxi, {@code ask} — sotuvchilar narxi
 * @param direction {@code above} — chegaradan yuqori yoki teng, {@code below} — past yoki teng
 * @param threshold chegara narx, ₣ (musbat)
 * @param baseId    bitta hab; bo'sh — istalgan hab
 */
public record PriceAlertRequest(
        String itemCode,
        String side,
        String direction,
        Double threshold,
        String baseId
) {
}
