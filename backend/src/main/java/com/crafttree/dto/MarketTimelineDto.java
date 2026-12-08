package com.crafttree.dto;

import java.time.Instant;
import java.util.List;

/**
 * Habning tanlangan davrdagi snapshotlari — sahifadagi vaqt shkalasi uchun. Har snapshot ixcham
 * massiv (yuzlab snapshotda JSON kichik bo'lsin): {@code [id, capturedAt (unix ms), items, changed,
 * screenshot, volumes]}, vaqt bo'yicha o'sib boradi.
 * <ul>
 *   <li>{@code items} — snapshotdagi itemlar soni;</li>
 *   <li>{@code changed} — oldingi snapshotga nisbatan eng yaxshi narxi (ask yoki bid) o'zgargan
 *       yoki yangi paydo bo'lgan itemlar soni;</li>
 *   <li>{@code screenshot} — 1: skrinshotdan, 0: o'yin trafigidan;</li>
 *   <li>{@code volumes} — narxi o'sha, lekin order'lar hajmi o'zgargan itemlar soni (snapshot
 *       order kitobining har o'zgarishida yoziladi — ko'pincha faqat hajm o'zgaradi).</li>
 * </ul>
 *
 * @param from      davr boshi
 * @param truncated davrda {@code snapshots} dan ko'p snapshot bor — eng yangilari berildi
 */
public record MarketTimelineDto(
        String baseId,
        Instant from,
        boolean truncated,
        List<long[]> snapshots) {
}
