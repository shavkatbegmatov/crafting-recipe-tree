package com.crafttree.dto;

import java.util.List;

/**
 * Oxirgi snapshotdagi bitta item: eng yaxshi narxlar, 24 soat oldingi narx va order kitobi.
 * <p>
 * {@code itemId}/{@code name*}/{@code imageUrl} — o'yin kodi saytdagi joriy versiya itemiga
 * (inglizcha nomi bo'yicha) mos kelsa to'ldiriladi, aks holda {@code null}.
 * {@code pieces} — o'yinda dona bilan sanaladi: miqdorlar dona, narx ₣/dona (aks holda kg va ₣/kg).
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
        boolean pieces,
        Double prevAsk,
        Double prevBid,
        List<MarketOrderDto> asks,
        List<MarketOrderDto> bids) {
}
