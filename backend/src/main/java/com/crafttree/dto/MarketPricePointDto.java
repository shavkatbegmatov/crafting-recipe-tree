package com.crafttree.dto;

import java.time.Instant;

/** Narx tarixi grafigidagi bitta nuqta (snapshot × item). */
public record MarketPricePointDto(
        Instant capturedAt,
        String source,
        Double bestAsk,
        Double bestBid,
        Double askVolumeKg,
        Double bidVolumeKg) {
}
