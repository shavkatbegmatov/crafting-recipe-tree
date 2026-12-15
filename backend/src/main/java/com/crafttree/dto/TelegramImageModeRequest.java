package com.crafttree.dto;

/** Bot xabarlarida material rasmlarini ko'rsatish rejimi: {@code preview}, {@code photo} yoki {@code off}. */
public record TelegramImageModeRequest(String mode) {
}
