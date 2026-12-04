package com.crafttree.dto;

/** Order kitobidagi bitta order. Skrinshot manbasida {@code amountKg}/{@code owner} bo'sh. */
public record MarketOrderDto(double price, Double amountKg, String owner, boolean npc) {
}
