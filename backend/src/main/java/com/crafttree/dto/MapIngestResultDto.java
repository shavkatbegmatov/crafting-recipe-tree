package com.crafttree.dto;

/**
 * @param saved   yozilgan (yangi yoki yangilangan) chunk'lar
 * @param skipped saytdagisi yangiroq bo'lgani uchun o'tkazib yuborilganlar
 */
public record MapIngestResultDto(int saved, int skipped) {
}
