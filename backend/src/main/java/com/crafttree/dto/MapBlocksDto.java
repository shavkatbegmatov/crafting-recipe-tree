package com.crafttree.dto;

import java.util.List;

/**
 * Xaritadagi butun ruda bloklari: {@code total} — topilgani, {@code blocks} — boshlang'ich nuqtaga eng
 * yaqinlari, {@code [x, y, w, h, capturedAt]} (yuqori-chap hujayra, o'lchami, chunk olingan vaqt — unix ms).
 */
public record MapBlocksDto(int total, List<long[]> blocks) {
}
