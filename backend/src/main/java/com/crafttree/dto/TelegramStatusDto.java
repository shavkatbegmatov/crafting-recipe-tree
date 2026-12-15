package com.crafttree.dto;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Foydalanuvchining Telegram holati.
 *
 * @param enabled    serverda bot sozlanganmi (token bor) — false bo'lsa saytda Telegram bloki ko'rinmaydi
 * @param linked     akkauntga chat bog'langanmi
 * @param mutedTypes Telegram'ga yuborilmaydigan bildirishnoma turlari (ulanmagan bo'lsa ham saqlanadi)
 * @param imageMode  bot xabarlarida material rasmlarini ko'rsatish rejimi (preview, photo, off)
 */
public record TelegramStatusDto(
        boolean enabled,
        boolean linked,
        String username,
        String firstName,
        String lang,
        LocalDateTime linkedAt,
        List<String> mutedTypes,
        String imageMode
) {
    public static TelegramStatusDto disabled() {
        return new TelegramStatusDto(false, false, null, null, null, null, List.of(), null);
    }

    public static TelegramStatusDto notLinked(List<String> mutedTypes) {
        return new TelegramStatusDto(true, false, null, null, null, null, mutedTypes, null);
    }
}
