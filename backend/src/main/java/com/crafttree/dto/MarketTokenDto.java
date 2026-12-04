package com.crafttree.dto;

import java.time.LocalDateTime;

/** Recorder API tokeni (tokenning o'zisiz — faqat prefiksi). */
public record MarketTokenDto(
        Long id,
        String name,
        String prefix,
        LocalDateTime createdAt,
        LocalDateTime lastUsedAt,
        LocalDateTime revokedAt) {
}
