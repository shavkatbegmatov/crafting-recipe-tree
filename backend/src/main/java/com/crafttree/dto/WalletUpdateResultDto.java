package com.crafttree.dto;

/**
 * Balans yangilanishi natijasi ({@code POST /api/market/wallet}).
 *
 * @param status {@code baseline}, {@code notified}, {@code unchanged}, {@code decreased} yoki {@code stale}
 * @param delta  oldingi holatdan farq (₣)
 */
public record WalletUpdateResultDto(String status, Double delta) {
}
