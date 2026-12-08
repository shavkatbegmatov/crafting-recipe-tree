package com.crafttree.dto;

import java.time.Instant;
import java.util.List;

/**
 * Xarita tarixi davr uchun. Har element {@code [vaqt ms, cx, cy, dominant, explored, rocks]}:
 * {@code base} — davr boshidagi holat (har chunk'ning {@code from}gacha oxirgi versiyasi),
 * {@code changes} — davr ichidagi o'zgarishlar, vaqt bo'yicha o'sib boradi. Istalgan paytdagi
 * umumiy ko'rinish: {@code base} ustiga shu paytgacha bo'lgan {@code changes}. O'zgarishlar
 * chegaradan ko'p bo'lsa eng yangilari qoladi, {@code from} kechroqqa suriladi ({@code truncated}).
 * {@code since} — tarix yozila boshlagan payt: undan oldin xarita eng erta ma'lum holatida ko'rsatiladi.
 */
public record MapHistoryDto(Instant since, Instant from, Instant to, boolean truncated, List<long[]> base,
                            List<long[]> changes) {
}
