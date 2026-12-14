package com.crafttree.dto;

import java.util.List;

/**
 * Telegram'ga yuborilmaydigan bildirishnoma turlari — to'liq ro'yxat (oldingisi almashtiriladi).
 * Bo'sh ro'yxat — hammasi yuboriladi.
 */
public record TelegramMutedRequest(List<String> types) {
}
