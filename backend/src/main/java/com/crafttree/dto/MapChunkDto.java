package com.crafttree.dto;

import java.time.Instant;

/** Bitta chunk'ning hujayralari; {@code terrain}/{@code visible} JSON'da base64. */
public record MapChunkDto(int x, int y, byte[] terrain, byte[] visible, Instant capturedAt) {
}
