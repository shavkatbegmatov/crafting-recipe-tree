package com.crafttree.service;

import com.crafttree.dto.MapBotsLiveDto;
import com.crafttree.dto.MapBotsLiveRequest;
import com.crafttree.dto.MapIngestResultDto;
import com.crafttree.entity.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Botlarning hozirgi joyi real vaqtda: recorder har necha soniyada yuboradi, sayt bot egasiga
 * {@value #USER_QUEUE} orqali darhol uzatadi. Joy faqat xotirada turadi ({@link #KEEP} gacha) —
 * bazaga yo'l nuqtalari {@link GameBotTrackService} orqali (kechikib, siqilgan holda) yoziladi.
 * Sahifa yangi ochilganda {@link GameBotTrackService#list} shu yerdagi yangiroq joyni va oxirgi
 * jonli yo'l nuqtalarini oladi.
 * <p>
 * Egalik {@link GameBotTrackService} dagidek: bot birinchi yuborgan foydalanuvchiniki, boshqalarning
 * xabari tashlanadi.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GameBotLiveService {

    public static final String USER_QUEUE = "/queue/map-bots";
    /** Joy shundan eski bo'lsa — jonli emas, saqlanmaydi va berilmaydi. */
    static final Duration KEEP = Duration.ofHours(1);
    /** Xotirada saqlanadigan oxirgi jonli yo'l nuqtalari muddati va soni (sahifa yangilanganda yo'qolmasin). */
    static final Duration TRAIL_KEEP = Duration.ofMinutes(10);
    static final int MAX_TRAIL_POINTS = 2_000;

    private final JdbcTemplate jdbc;
    private final SimpMessagingTemplate messaging;

    /** bot id → egasi (bazadagi {@code game_bots.owner_id}); egalik o'zgarmaydi. */
    private final Map<UUID, Long> owners = new ConcurrentHashMap<>();
    /** egasi → bot id → oxirgi joy. */
    private final Map<Long, Map<UUID, MapBotsLiveDto.Bot>> live = new ConcurrentHashMap<>();
    /** egasi → bot id → oxirgi {@link #TRAIL_KEEP} daqiqadagi jonli nuqtalar. */
    private final Map<Long, Map<UUID, List<long[]>>> trails = new ConcurrentHashMap<>();

    public MapIngestResultDto ingest(User uploader, MapBotsLiveRequest req) {
        Instant now = Instant.now();
        long maxT = now.plus(MarketService.MAX_CLOCK_SKEW).toEpochMilli();
        long minT = now.minus(KEEP).toEpochMilli();
        long minPointT = MarketService.MIN_CAPTURED_AT.toEpochMilli();
        Set<UUID> ids = new HashSet<>();
        for (MapBotsLiveRequest.Bot b : req.bots()) {
            if (!ids.add(b.id())) {
                throw new IllegalArgumentException("Duplicate bot: " + b.id());
            }
            if (b.x() < 0 || b.x() > GameBotTrackService.MAX_CELL || b.y() < 0 || b.y() > GameBotTrackService.MAX_CELL) {
                throw new IllegalArgumentException("Bot coordinates are out of range");
            }
            if (b.t() > maxT) {
                throw new IllegalArgumentException("Bot time is in the future");
            }
            if (b.points() != null) {
                for (long[] p : b.points()) {
                    GameBotTrackService.validatePoint(p, minPointT, maxT);
                }
            }
        }

        Map<UUID, MapBotsLiveDto.Bot> mine = live.computeIfAbsent(uploader.getId(), k -> new ConcurrentHashMap<>());
        Map<UUID, List<long[]>> userTrails = trails.computeIfAbsent(uploader.getId(), k -> new ConcurrentHashMap<>());
        long trailMinT = now.minus(TRAIL_KEEP).toEpochMilli();
        List<MapBotsLiveDto.Bot> accepted = new ArrayList<>();
        int skipped = 0;
        for (MapBotsLiveRequest.Bot b : req.bots()) {
            // eski joy (uzilishdan keyin kelgan) jonli emas; boshqaning boti — tashlanadi
            if (b.t() < minT || !owns(uploader, b)) {
                skipped++;
                continue;
            }
            String name = b.name() == null || b.name().isBlank() ? null : b.name().strip();
            List<long[]> batchPoints = extractBatchPoints(b, minT);
            MapBotsLiveDto.Bot next = mine.merge(b.id(),
                    new MapBotsLiveDto.Bot(b.id(), name, b.t(), b.x(), b.y(), batchPoints),
                    (old, cur) -> cur.t() >= old.t()
                            ? new MapBotsLiveDto.Bot(cur.id(), cur.name() != null ? cur.name() : old.name(),
                                    cur.t(), cur.x(), cur.y(), cur.points())
                            : old);
            if (next.t() == b.t()) {
                accepted.add(next);
                userTrails.compute(b.id(), (id, prev) -> mergeTrail(prev, batchPoints, trailMinT));
            } else {
                skipped++;
            }
        }
        mine.values().removeIf(p -> p.t() < minT);

        if (!accepted.isEmpty()) {
            try {
                messaging.convertAndSendToUser(uploader.getUsername(), USER_QUEUE, new MapBotsLiveDto(accepted));
            } catch (RuntimeException e) {
                log.warn("Botlar joyi yuborilmadi ({}): {}", uploader.getUsername(), e.getMessage());
            }
        }
        return new MapIngestResultDto(accepted.size(), skipped);
    }

    /** Foydalanuvchi botlarining jonli joyi ({@link #KEEP} dan yangilari). */
    public Map<UUID, MapBotsLiveDto.Bot> latest(long ownerId) {
        Map<UUID, MapBotsLiveDto.Bot> mine = live.get(ownerId);
        if (mine == null) {
            return Map.of();
        }
        long minT = Instant.now().minus(KEEP).toEpochMilli();
        Map<UUID, MapBotsLiveDto.Bot> out = new ConcurrentHashMap<>();
        mine.forEach((id, p) -> {
            if (p.t() >= minT) {
                out.put(id, p);
            }
        });
        return out;
    }

    /**
     * Botning so'nggi {@link #TRAIL_KEEP} daqiqadagi jonli yo'l nuqtalari ({@code fromMs} dan beri).
     * {@link GameBotTrackService#list} bazadagi yo'lning oxiriga ulab beradi.
     */
    public List<long[]> recentTrail(long ownerId, UUID botId, long fromMs) {
        Map<UUID, List<long[]>> userTrails = trails.get(ownerId);
        if (userTrails == null) {
            return List.of();
        }
        long cutoff = Math.max(fromMs, Instant.now().minus(TRAIL_KEEP).toEpochMilli());
        List<long[]> res = new ArrayList<>();
        userTrails.computeIfPresent(botId, (id, pts) -> {
            for (long[] p : pts) {
                if (p[0] >= cutoff) {
                    res.add(new long[]{p[0], p[1], p[2], p[3]});
                }
            }
            return pts;
        });
        return res;
    }

    private static List<long[]> extractBatchPoints(MapBotsLiveRequest.Bot b, long minT) {
        if (b.points() == null || b.points().isEmpty()) {
            return List.of(new long[]{b.t(), b.x(), b.y(), 0});
        }
        List<long[]> list = new ArrayList<>(b.points().size());
        for (long[] p : b.points()) {
            if (p[0] >= minT) {
                list.add(new long[]{p[0], p[1], p[2], p[3]});
            }
        }
        if (list.isEmpty()) {
            return List.of(new long[]{b.t(), b.x(), b.y(), 0});
        }
        list.sort(Comparator.comparingLong(p -> p[0]));
        return List.copyOf(list);
    }

    private static List<long[]> mergeTrail(List<long[]> prev, List<long[]> batch, long trailMinT) {
        List<long[]> out = new ArrayList<>((prev != null ? prev.size() : 0) + batch.size());
        if (prev != null) {
            for (long[] p : prev) {
                if (p[0] >= trailMinT) {
                    out.add(p);
                }
            }
        }
        for (long[] p : batch) {
            if (p[0] < trailMinT) {
                continue;
            }
            if (out.isEmpty() || p[0] > out.get(out.size() - 1)[0]) {
                out.add(new long[]{p[0], p[1], p[2], p[3]});
            }
        }
        if (out.size() > MAX_TRAIL_POINTS) {
            out = new ArrayList<>(out.subList(out.size() - MAX_TRAIL_POINTS, out.size()));
        }
        return out.isEmpty() ? null : out;
    }

    /**
     * Bot shu foydalanuvchinikimi. Yangi bot (yo'li hali kelmagan) shu yerning o'zida egasiga
     * yoziladi — xuddi yo'l qabul qilingandagidek.
     */
    private boolean owns(User uploader, MapBotsLiveRequest.Bot b) {
        Long owner = owners.get(b.id());
        if (owner == null) {
            String name = b.name() == null || b.name().isBlank() ? null : b.name().strip();
            jdbc.update("""
                            INSERT INTO game_bots (id, owner_id, name, last_x, last_y, last_seen_at)
                            VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING""",
                    b.id(), uploader.getId(), name, b.x(), b.y(), Timestamp.from(Instant.ofEpochMilli(b.t())));
            owner = jdbc.queryForObject("SELECT owner_id FROM game_bots WHERE id = ?", Long.class, b.id());
            if (owner == null) {
                return false;
            }
            owners.put(b.id(), owner);
        }
        if (!owner.equals(uploader.getId())) {
            log.debug("Botlar joyi: {} boshqa foydalanuvchiniki ({})", b.id(), uploader.getUsername());
            return false;
        }
        return true;
    }
}
