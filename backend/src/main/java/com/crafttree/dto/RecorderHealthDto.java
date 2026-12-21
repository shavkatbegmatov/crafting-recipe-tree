package com.crafttree.dto;

import java.time.Instant;

/**
 * Recorder holati tokenlar ro'yxatida.
 *
 * @param status      {@code online} — ishlayapti va o'yin trafigini ko'ryapti; {@code idle} — ishlayapti,
 *                    o'yin yopiq; {@code no_traffic} — o'yin ochiq, lekin trafik ko'rinmayapti;
 *                    {@code offline} — bir necha daqiqadan beri heartbeat yo'q
 * @param heartbeatAt oxirgi heartbeat
 * @param lastPacketAt o'yin trafigi oxirgi marta ko'rilgan payt yoki null
 */
public record RecorderHealthDto(String status, Instant heartbeatAt, Instant lastPacketAt) {
}
