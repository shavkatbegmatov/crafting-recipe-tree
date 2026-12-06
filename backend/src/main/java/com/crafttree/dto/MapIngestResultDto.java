package com.crafttree.dto;

/**
 * Xarita chunk'lari yoki botlar yo'li nuqtalarini qabul qilish natijasi.
 *
 * @param saved   yozilgan (yangi yoki yangilangan) chunk'lar / nuqtalar
 * @param skipped o'tkazib yuborilganlar: saytdagisi yangiroq yoki allaqachon bor (bot boshqa
 *                foydalanuvchiniki bo'lsa — uning nuqtalari ham)
 */
public record MapIngestResultDto(int saved, int skipped) {
}
