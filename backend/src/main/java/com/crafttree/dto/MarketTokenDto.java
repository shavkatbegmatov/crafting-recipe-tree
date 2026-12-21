package com.crafttree.dto;

import java.time.Instant;

/**
 * Recorder API tokeni (tokenning o'zisiz — faqat prefiksi).
 *
 * @param health shu token bilan ishlayotgan recorder'ning oxirgi holati (heartbeat) yoki null —
 *               backend qayta ishga tushgandan beri heartbeat kelmagan
 */
public record MarketTokenDto(
        Long id,
        String name,
        String prefix,
        Instant createdAt,
        Instant lastUsedAt,
        Instant revokedAt,
        RecorderHealthDto health) {

    public MarketTokenDto withHealth(RecorderHealthDto h) {
        return new MarketTokenDto(id, name, prefix, createdAt, lastUsedAt, revokedAt, h);
    }
}
