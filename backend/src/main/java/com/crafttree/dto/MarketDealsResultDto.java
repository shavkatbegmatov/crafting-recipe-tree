package com.crafttree.dto;

/**
 * Aniq market bitimlari qabul qilinishi natijasi ({@code POST /api/market/deals}).
 *
 * @param accepted          qabul qilingan bitimlar soni
 * @param notificationsSent yuborilgan bildirishnomalar soni (hablar bo'yicha)
 */
public record MarketDealsResultDto(int accepted, int notificationsSent) {
}
