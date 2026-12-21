package com.crafttree.service;

import com.crafttree.dto.RecorderHealthDto;
import com.crafttree.dto.RecorderHeartbeatRequest;
import com.crafttree.entity.NotificationType;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Recorder'lar holati (heartbeat) va jim buzilish haqida egasiga ogohlantirish.
 * <p>
 * Recorder har daqiqada xabar beradi: o'yin serverga ulanganmi va o'yin trafigini oxirgi marta
 * qachon ko'rgan. O'yin ulangan bo'lsa server trafigi (kamida Socket.IO ping'i) uzluksiz keladi,
 * shuning uchun:
 * <ul>
 *   <li>{@code no_traffic} — o'yin ulangan, recorder ishlayapti, lekin {@link #NO_TRAFFIC_AFTER} dan
 *       beri trafik ko'rmayapti (masalan, tinglash boshqa tarmoq kartasida qolgan) — narxlar va
 *       botlar saytga kelmayapti;</li>
 *   <li>{@code resumed} — shundan keyin trafik yana ko'rindi.</li>
 * </ul>
 * Recorder'ning umuman jim qolishi bildirishnoma bermaydi — kompyuter o'yin ochiq holda uxlasa yoki
 * o'chirilsa ham shunday bo'ladi (har kecha yolg'on xabar). U tokenlar ro'yxatida
 * {@code offline} holati bilan ko'rinadi ({@link #health}).
 * <p>
 * Holat xotirada, har token (kompyuter) uchun alohida; backend qayta ishga tushsa, recorder'lar
 * bir daqiqada yana yozib qo'yadi.
 */
@Service
@RequiredArgsConstructor
public class RecorderHealthService {

    static final Duration NO_TRAFFIC_AFTER = Duration.ofMinutes(10);
    /** Trafik shu oraliqda ko'rilgan bo'lsa — recorder ishlayapti ({@code resumed}, ro'yxatda {@code online}). */
    static final Duration TRAFFIC_OK_WITHIN = Duration.ofMinutes(2);
    /** Heartbeat har daqiqada keladi; shuncha vaqt kelmasa ro'yxatda "aloqada emas". */
    static final Duration OFFLINE_AFTER = Duration.ofMinutes(3);
    static final String LINK = "/market";

    static final String NO_TRAFFIC = "no_traffic";
    static final String RESUMED = "resumed";

    private static final ObjectMapper JSON = new ObjectMapper();

    private final NotificationService notificationService;

    /** tokenId -> holat; {@code this} bilan himoyalangan. Tokenlar soni kichik — tozalash shart emas. */
    private final Map<Long, State> states = new HashMap<>();

    private static final class State {
        String name;
        Instant heartbeatAt;
        Boolean gameConnected;
        /** Trafiksiz davr boshlangan payt: oxirgi paket yoki (paket hali bo'lmasa) recorder ishga tushgani. */
        Instant silentSince;
        boolean packetsSeen;
        /** "Trafik yo'q" ogohlantirishi yuborilgan va hali yopilmagan. */
        boolean alerted;
    }

    /** Recorder'dan heartbeat; yuborilgan bildirishnoma turi ({@code no_traffic}/{@code resumed}) yoki null. */
    public String heartbeat(MarketTokenService.RecorderAuth auth, RecorderHeartbeatRequest req, Instant now) {
        boolean connected = Boolean.TRUE.equals(req.gameConnected());
        Duration silence = Duration.ofSeconds(req.lastPacketAgo());
        String kind = null;
        synchronized (this) {
            State s = states.computeIfAbsent(auth.tokenId(), id -> new State());
            s.name = auth.tokenName();
            s.heartbeatAt = now;
            s.gameConnected = req.gameConnected();
            s.silentSince = now.minus(silence);
            s.packetsSeen = !Boolean.FALSE.equals(req.packetsSeen());

            if (connected && silence.compareTo(NO_TRAFFIC_AFTER) >= 0) {
                if (!s.alerted) {
                    s.alerted = true;
                    kind = NO_TRAFFIC;
                }
            } else if (s.alerted) {
                if (connected && silence.compareTo(TRAFFIC_OK_WITHIN) < 0) {
                    s.alerted = false;
                    kind = RESUMED;
                } else if (!connected) {
                    // O'yin yopildi — muammo hal bo'lgani noma'lum, xabarsiz yopiladi;
                    // o'yin yana ochilib trafik bo'lmasa, qaytadan ogohlantiriladi
                    s.alerted = false;
                }
            }
        }
        if (kind != null) {
            notificationService.notifyUser(auth.owner(), NotificationType.RECORDER_ALERT, null, LINK,
                    params(kind, auth, silence.toMinutes()));
        }
        return kind;
    }

    /** Token bilan ishlayotgan recorder holati yoki null (backend ishga tushgandan beri heartbeat kelmagan). */
    public synchronized RecorderHealthDto health(Long tokenId, Instant now) {
        State s = states.get(tokenId);
        if (s == null) {
            return null;
        }
        Instant lastPacketAt = s.packetsSeen ? s.silentSince : null;
        String status;
        if (Duration.between(s.heartbeatAt, now).compareTo(OFFLINE_AFTER) >= 0) {
            status = "offline";
        } else if (Boolean.TRUE.equals(s.gameConnected)) {
            status = Duration.between(s.silentSince, now).compareTo(NO_TRAFFIC_AFTER) >= 0 ? NO_TRAFFIC : "online";
        } else if (Boolean.FALSE.equals(s.gameConnected)) {
            status = "idle";
        } else {
            // Ulanishni aniqlab bo'lmadi — trafik yaqinda ko'rilgan bo'lsa ishlayapti
            status = lastPacketAt != null && Duration.between(lastPacketAt, now).compareTo(TRAFFIC_OK_WITHIN) < 0
                    ? "online" : "idle";
        }
        return new RecorderHealthDto(status, s.heartbeatAt, lastPacketAt);
    }

    private static String params(String kind, MarketTokenService.RecorderAuth auth, long minutes) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("kind", kind);
        m.put("tokenId", auth.tokenId());
        m.put("recorder", auth.tokenName());
        if (NO_TRAFFIC.equals(kind)) {
            m.put("minutes", minutes);
        }
        try {
            return JSON.writeValueAsString(m);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
