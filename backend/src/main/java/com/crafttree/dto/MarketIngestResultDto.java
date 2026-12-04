package com.crafttree.dto;

/** Ingest natijasi: {@code created} — yangi snapshot, {@code duplicate} — avval yuborilgan. */
public record MarketIngestResultDto(String status, Long snapshotId) {
}
