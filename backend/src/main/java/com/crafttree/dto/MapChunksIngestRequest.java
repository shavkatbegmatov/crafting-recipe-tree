package com.crafttree.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

/**
 * Recorder yuboradigan xarita chunk'lari (o'yindagi {@code SCFieldChunkFullData}).
 * {@code terrain} va {@code visible} JSON'da base64 satr bo'lib keladi. Chunk'ning o'z
 * {@code capturedAt}i bo'lmasa (eski recorder) — paketniki olinadi.
 */
public record MapChunksIngestRequest(
        @NotNull Instant capturedAt,
        @NotNull @Size(min = 1, max = 200) List<@Valid @NotNull Chunk> chunks) {

    public static final int CHUNK_SIZE = 32;
    public static final int CELLS = CHUNK_SIZE * CHUNK_SIZE;

    public record Chunk(
            @Min(0) @Max(65535) int x,
            @Min(0) @Max(65535) int y,
            @NotNull @Size(min = CELLS, max = CELLS) byte[] terrain,
            @NotNull @Size(min = CELLS, max = CELLS) byte[] visible,
            Instant capturedAt) {
    }

    /** Chunk qachon ko'rilgan. */
    public Instant capturedAt(Chunk c) {
        return c.capturedAt() == null ? capturedAt : c.capturedAt();
    }
}
