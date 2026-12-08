package com.crafttree.dto;

import java.time.Instant;

/**
 * Hab va undagi yozuvlar holati (market sahifasidagi tanlov uchun).
 *
 * @param lastCapturedAt eng oxirgi snapshot (narx oxirgi marta o'zgargan) vaqti
 * @param lastSeenAt     market oxirgi marta kuzatilgan vaqt — narx o'zgarmagan bo'lsa ham;
 *                       {@code lastCapturedAt} dan oldin bo'lmaydi
 */
public record MarketBaseDto(String id, String name, long snapshotCount, Instant lastCapturedAt, Instant lastSeenAt) {
}
