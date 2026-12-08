package com.crafttree.dto;

import java.time.LocalDateTime;

/** Bir martalik ulash havolasi: {@code https://t.me/<bot>?start=<token>}. */
public record TelegramLinkDto(String url, LocalDateTime expiresAt) {
}
