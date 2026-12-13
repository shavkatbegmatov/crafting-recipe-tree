package com.crafttree.dto;

/**
 * Foydali yo'llar haqida bildirishnoma sozlamasi.
 *
 * @param enabled   yoqilgan
 * @param minProfit yo'l foydasi shundan kam bo'lmasa xabar beriladi, ₣; o'chiq bo'lsa null
 */
public record RouteAlertDto(boolean enabled, Double minProfit) {

    public static final RouteAlertDto OFF = new RouteAlertDto(false, null);
}
