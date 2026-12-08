package com.crafttree.dto;

import java.util.List;

/**
 * Tasdiq natijasi.
 *
 * @param confirmed tasdiqlangan hablar soni
 * @param stale     saytda boshqa (yangiroq) snapshot turgan hablar — recorder ko'rgan narxlarni
 *                  yangi snapshot sifatida qayta yuborishi kerak
 * @param pending   tasdiqlanayotgan snapshot saytda hali yo'q — recorder uni baribir yuboradi
 */
public record MarketSeenResultDto(int confirmed, List<String> stale, List<String> pending) {
}
