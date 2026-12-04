package com.crafttree.dto;

import java.util.List;

/**
 * Oxirgi snapshotdagi bitta item: eng yaxshi narxlar, 24 soat oldingi narx va order kitobi.
 * <p>
 * {@code itemId}/{@code name*}/{@code imageUrl} — o'yin kodi saytdagi joriy versiya itemiga
 * (inglizcha nomi bo'yicha) mos kelsa to'ldiriladi, aks holda {@code null}.
 */
public record MarketItemPriceDto(
        String code,
        Integer index,
        Long itemId,
        String name,
        String nameUz,
        String nameEn,
        String nameUzCyr,
        String imageUrl,
        Double bestAsk,
        Double bestBid,
        Double askVolumeKg,
        Double bidVolumeKg,
        Double prevAsk,
        Double prevBid,
        List<MarketOrderDto> asks,
        List<MarketOrderDto> bids) {
}
