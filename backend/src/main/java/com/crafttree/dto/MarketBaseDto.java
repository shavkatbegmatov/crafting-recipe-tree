package com.crafttree.dto;

import java.time.Instant;

/** Hab va undagi yozuvlar holati (market sahifasidagi tanlov uchun). */
public record MarketBaseDto(String id, String name, long snapshotCount, Instant lastCapturedAt) {
}
