package com.crafttree.dto;

import java.util.List;

/**
 * @param status         {@code updated} yoki {@code stale} (saytda bundan yangiroq holat bor — e'tiborsiz qoldirildi)
 * @param inventoryItems uy bazasi bo'lsa — inventarga yozilgan itemlar soni, aks holda {@code null}
 * @param unknownCodes   saytning joriy versiyasida o'yin kodi topilmagan itemlar (katalogga qo'shish kerak)
 */
public record GameStorageIngestResultDto(String status, Integer inventoryItems, List<String> unknownCodes) {
}
