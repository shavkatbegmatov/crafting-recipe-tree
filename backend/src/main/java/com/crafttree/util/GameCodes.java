package com.crafttree.util;

import java.util.regex.Pattern;

/**
 * O'yin kodi ({@code ItemType} enum nomi, masalan {@code WasteRock}) qoidalari.
 * <p>
 * Kod lotin harfi bilan boshlanadi, keyin harf/raqam/pastki chiziq; 32 belgigacha
 * (DB ustuni {@code craft_items.game_code VARCHAR(32)}). Harflar registri saqlanadi —
 * o'yin kodlari aynan shu ko'rinishda keladi.
 */
public final class GameCodes {

    public static final int MAX_LENGTH = 32;
    private static final Pattern VALID = Pattern.compile("[A-Za-z][A-Za-z0-9_]{0," + (MAX_LENGTH - 1) + "}");

    private GameCodes() {
    }

    /**
     * Bo'sh qiymatni {@code null} ga aylantiradi, qolganini tekshiradi.
     *
     * @return tozalangan kod yoki {@code null} (kod berilmagan)
     * @throws IllegalArgumentException kod qoidaga mos kelmasa
     */
    public static String normalize(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String code = raw.trim();
        if (!VALID.matcher(code).matches()) {
            throw new IllegalArgumentException("O'yin kodi noto'g'ri: " + code
                    + " (lotin harfi bilan boshlanadi, faqat harf/raqam/_, " + MAX_LENGTH + " belgigacha)");
        }
        return code;
    }

    /** {@link #normalize} bilan bir xil, lekin xato o'rniga {@code false}. */
    public static boolean isValid(String raw) {
        try {
            normalize(raw);
            return true;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }
}
