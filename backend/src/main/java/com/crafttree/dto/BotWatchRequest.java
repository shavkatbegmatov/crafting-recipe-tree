package com.crafttree.dto;

/** Botlarni kuzatish sozlamasini saqlash. */
public record BotWatchRequest(Boolean enabled, Integer idleMinutes, Double cargoKg, Boolean lowEnergy) {
}
