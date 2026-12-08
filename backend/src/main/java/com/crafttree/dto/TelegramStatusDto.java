package com.crafttree.dto;

import java.time.LocalDateTime;

/**
 * Foydalanuvchining Telegram holati.
 *
 * @param enabled serverda bot sozlanganmi (token bor) — false bo'lsa saytda Telegram bloki ko'rinmaydi
 * @param linked  akkauntga chat bog'langanmi
 */
public record TelegramStatusDto(
        boolean enabled,
        boolean linked,
        String username,
        String firstName,
        String lang,
        LocalDateTime linkedAt
) {
    public static TelegramStatusDto disabled() {
        return new TelegramStatusDto(false, false, null, null, null, null);
    }

    public static TelegramStatusDto notLinked() {
        return new TelegramStatusDto(true, false, null, null, null, null);
    }
}
