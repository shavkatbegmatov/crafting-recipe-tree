package com.crafttree.dto;

import java.time.Instant;
import java.util.List;

/**
 * Xaritaning umumiy ko'rinishi: har chunk uchun {@code [x, y, dominant, explored, rocks]}
 * (eng ko'p tog' jinsi kodi, bo'sh joy — tunnel va g'orlar — ulushi %, chunk'da turgan jinslar bit
 * maskasi — bit {@code kod - 15}).
 * Ixcham bo'lishi uchun massiv.
 */
public record MapOverviewDto(int chunkSize, Instant updatedAt, List<int[]> chunks) {
}
