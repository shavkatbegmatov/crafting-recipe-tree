package com.crafttree.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

import java.time.Instant;

/**
 * Recorder'ning har daqiqalik holati (heartbeat).
 *
 * @param startedAt     recorder ishga tushgan payt
 * @param gameConnected o'yin serverga ochiq TCP ulanish bormi; null — recorder aniqlay olmadi
 * @param lastPacketAgo o'yin serveridan oxirgi paketdan beri o'tgan soniya (paket hali bo'lmasa —
 *                      recorder ishga tushgandan beri)
 * @param packetsSeen   recorder ishga tushgandan beri o'yin trafigini umuman ko'rganmi
 */
public record RecorderHeartbeatRequest(
        Instant startedAt,
        Boolean gameConnected,
        @NotNull @Min(0) @Max(31_536_000) Long lastPacketAgo,
        Boolean packetsSeen) {
}
