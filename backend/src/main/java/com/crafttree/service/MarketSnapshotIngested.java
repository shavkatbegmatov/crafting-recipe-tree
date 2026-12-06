package com.crafttree.service;

import java.util.List;

/**
 * Yangi market snapshoti saqlandi (tranzaksiya commit bo'lgach tinglanadi). Narx bildirishnomalari
 * shu hodisa bilan tekshiriladi — snapshot saqlanishi ulardagi xatoga bog'liq bo'lmasin.
 *
 * @param baseId   hab
 * @param baseName hab nomi (bildirishnoma matni uchun); noma'lum bo'lsa null
 * @param quotes   snapshotdagi har item eng yaxshi narxlari
 */
public record MarketSnapshotIngested(String baseId, String baseName, List<Quote> quotes) {

    /** Bitta itemning eng yaxshi narxlari; tomonda buyurtma bo'lmasa null. */
    public record Quote(String code, Double bestAsk, Double bestBid) {
    }
}
