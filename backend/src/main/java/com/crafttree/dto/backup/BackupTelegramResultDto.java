package com.crafttree.dto.backup;

/** Bazaning Telegram'ga yuborilgan zaxirasi natijasi. */
public record BackupTelegramResultDto(String filename, long sizeBytes, int parts) {
}
