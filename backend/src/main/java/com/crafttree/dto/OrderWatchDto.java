package com.crafttree.dto;

/**
 * O'yindagi orderlarimni kuzatish sozlamasi.
 *
 * @param enabled yoqilgan (nik kiritilgan)
 * @param nick    o'yindagi nik; o'chiq bo'lsa null
 * @param alerts  raqobat haqida bildirishnoma yuborilsinmi
 */
public record OrderWatchDto(boolean enabled, String nick, boolean alerts) {

    public static final OrderWatchDto OFF = new OrderWatchDto(false, null, false);
}
