package com.crafttree.service;

import java.time.Instant;

/**
 * Hab marketida yangilik — commit'dan keyin saytga WebSocket ({@code /topic/market}) orqali
 * yuboriladi, ochiq sahifalar narxni darhol yangilaydi. Narxlarning o'zi yuborilmaydi.
 *
 * @param baseId     hab
 * @param kind       {@code snapshot} — yangi narxlar yozildi; {@code seen} — narxlar o'zgarmagan, faqat tasdiq
 * @param capturedAt {@code snapshot} da — yozilgan snapshot vaqti, {@code seen} da — tasdiqlangan snapshot vaqti
 * @param seenAt     market oxirgi marta kuzatilgan vaqt
 */
public record MarketLiveUpdate(String baseId, String kind, Instant capturedAt, Instant seenAt) {

    public static final String SNAPSHOT = "snapshot";
    public static final String SEEN = "seen";
}
