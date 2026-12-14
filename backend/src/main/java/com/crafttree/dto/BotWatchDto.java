package com.crafttree.dto;

/**
 * Botlarni kuzatish sozlamasi.
 *
 * @param enabled     bildirishnomalar yoqilganmi
 * @param idleMinutes necha daqiqa harakatsiz tursa xabar berilsin (null — o'chiq)
 * @param cargoKg     trum shu vazndan oshsa xabar berilsin (null — o'chiq)
 * @param lowEnergy   energiya 0 ga tushsa xabar berilsinmi
 */
public record BotWatchDto(boolean enabled, Integer idleMinutes, Double cargoKg, boolean lowEnergy) {

    public static final BotWatchDto OFF = new BotWatchDto(false, null, null, false);
}
