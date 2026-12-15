package com.crafttree.dto;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Foydalanuvchining bozor oldi-sotdi hisobi ({@code GET /api/market/deals}).
 */
public record MarketDealHistoryDto(
        Summary summary,
        List<DealRow> deals,
        List<ItemSummary> byItem) {

    public record Summary(
            int totalCount,
            int sellCount,
            int buyCount,
            double soldTotal,
            double boughtTotal,
            double cashbackTotal,
            double netTotal) {
    }

    public record DealRow(
            Long id,
            String orderId,
            String baseId,
            String hub,
            String code,
            Long itemId,
            String name,
            String nameUz,
            String nameEn,
            String nameUzCyr,
            String imageUrl,
            boolean pieces,
            String side,
            double qty,
            double price,
            double total,
            double cashback,
            Double balance,
            boolean exact,
            boolean manual,
            String note,
            LocalDateTime dealtAt) {
    }

    public record ItemSummary(
            String code,
            Long itemId,
            String name,
            String nameUz,
            String nameEn,
            String nameUzCyr,
            String imageUrl,
            boolean pieces,
            int sellCount,
            double soldQty,
            double soldTotal,
            Double avgSellPrice,
            int buyCount,
            double boughtQty,
            double boughtTotal,
            Double avgBuyPrice,
            double cashbackTotal,
            double netTotal) {
    }
}
