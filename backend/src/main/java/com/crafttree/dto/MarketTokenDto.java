package com.crafttree.dto;

import java.time.Instant;

/** Recorder API tokeni (tokenning o'zisiz — faqat prefiksi). */
public record MarketTokenDto(
        Long id,
        String name,
        String prefix,
        Instant createdAt,
        Instant lastUsedAt,
        Instant revokedAt) {
}
