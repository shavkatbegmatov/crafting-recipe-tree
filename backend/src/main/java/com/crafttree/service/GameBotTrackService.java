package com.crafttree.service;

import com.crafttree.dto.MapBotsDto;
import com.crafttree.dto.MapBotsIngestRequest;
import com.crafttree.dto.MapBotsLiveDto;
import com.crafttree.dto.MapIngestResultDto;
import com.crafttree.entity.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static com.crafttree.dto.MapChunksIngestRequest.CHUNK_SIZE;

/**
 * Botlar yo'li: recorder yuborgan burilish nuqtalarini saqlash va xaritaga berish.
 * <p>
 * Bot — uni birinchi yuborgan recorder token egasiniki; boshqa foydalanuvchi o'sha bot uchun
 * yuborgan nuqtalar tashlanadi. Har kim faqat o'z botlarini ko'radi. Nuqtalar {@link #RETENTION}
 * dan keyin o'chiriladi.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GameBotTrackService {

    static final Duration RETENTION = Duration.ofDays(30);
    static final int MAX_HOURS = 720;
    /** Bitta bot uchun javobdagi nuqtalar chegarasi — ko'p bo'lsa siyraklashtiriladi. */
    static final int MAX_RESPONSE_POINTS = 20_000;
    /** Dunyo hujayrasi koordinatasi chegarasi (chunk koordinatasi u16). */
    static final long MAX_CELL = 65_536L * CHUNK_SIZE - 1;

    private final JdbcTemplate jdbc;
    private final GameBotLiveService liveService;

    @Transactional
    public MapIngestResultDto ingest(User uploader, MapBotsIngestRequest req) {
        Instant now = Instant.now();
        long maxT = now.plus(MarketService.MAX_CLOCK_SKEW).toEpochMilli();
        long minT = MarketService.MIN_CAPTURED_AT.toEpochMilli();
        if (req.capturedAt().toEpochMilli() > maxT || req.capturedAt().toEpochMilli() < minT) {
            throw new IllegalArgumentException("capturedAt is out of range");
        }
        int total = 0;
        Set<UUID> ids = new HashSet<>();
        for (MapBotsIngestRequest.Bot bot : req.bots()) {
            if (!ids.add(bot.id())) {
                throw new IllegalArgumentException("Duplicate bot: " + bot.id());
            }
            for (long[] p : bot.points()) {
                validatePoint(p, minT, maxT);
            }
            total += bot.points().size();
        }
        if (total > MapBotsIngestRequest.MAX_POINTS) {
            throw new IllegalArgumentException("Too many points (max " + MapBotsIngestRequest.MAX_POINTS + ")");
        }

        int saved = 0;
        int skipped = 0;
        for (MapBotsIngestRequest.Bot bot : req.bots()) {
            long[] last = latest(bot.points());
            String name = bot.name() == null || bot.name().isBlank() ? null : bot.name().strip();
            // Bot boshqa foydalanuvchiniki bo'lsa WHERE yangilashga yo'l qo'ymaydi — 0 qator.
            int owned = jdbc.update("""
                            INSERT INTO game_bots (id, owner_id, name, last_x, last_y, last_seen_at)
                            VALUES (?, ?, ?, ?, ?, ?)
                            ON CONFLICT (id) DO UPDATE SET
                                name = COALESCE(EXCLUDED.name, game_bots.name),
                                last_x = CASE WHEN game_bots.last_seen_at IS NULL
                                    OR EXCLUDED.last_seen_at >= game_bots.last_seen_at
                                    THEN EXCLUDED.last_x ELSE game_bots.last_x END,
                                last_y = CASE WHEN game_bots.last_seen_at IS NULL
                                    OR EXCLUDED.last_seen_at >= game_bots.last_seen_at
                                    THEN EXCLUDED.last_y ELSE game_bots.last_y END,
                                last_seen_at = GREATEST(game_bots.last_seen_at, EXCLUDED.last_seen_at),
                                updated_at = now()
                            WHERE game_bots.owner_id = EXCLUDED.owner_id""",
                    bot.id(), uploader.getId(), name, (int) last[1], (int) last[2],
                    Timestamp.from(Instant.ofEpochMilli(last[0])));
            if (owned == 0) {
                log.warn("Botlar yo'li: {} boshqa foydalanuvchiniki — {} nuqta tashlandi ({})",
                        bot.id(), bot.points().size(), uploader.getUsername());
                skipped += bot.points().size();
                continue;
            }
            List<Object[]> rows = new ArrayList<>(bot.points().size());
            for (long[] p : bot.points()) {
                rows.add(new Object[]{bot.id(), Timestamp.from(Instant.ofEpochMilli(p[0])), (int) p[1], (int) p[2],
                        p[3] == 1});
            }
            int[] res = jdbc.batchUpdate("""
                    INSERT INTO game_bot_track_points (bot_id, t, x, y, seg_start) VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT (bot_id, t) DO NOTHING""", rows);
            for (int r : res) {
                if (r != 0) {
                    saved++;   // JDBC drayveri ba'zan SUCCESS_NO_INFO (-2) qaytaradi
                } else {
                    skipped++;
                }
            }
        }
        jdbc.update("DELETE FROM game_bot_track_points WHERE t < ?", Timestamp.from(now.minus(RETENTION)));
        log.info("Botlar yo'li: {} nuqta yozildi, {} o'tkazib yuborildi ({})", saved, skipped,
                uploader.getUsername());
        return new MapIngestResultDto(saved, skipped);
    }

    /** Foydalanuvchining botlari va so'nggi {@code hours} soatdagi yo'li. */
    public MapBotsDto list(User user, int hours) {
        if (hours < 1 || hours > MAX_HOURS) {
            throw new IllegalArgumentException("hours must be 1.." + MAX_HOURS);
        }
        Instant from = Instant.now().minus(Duration.ofHours(hours));
        Map<UUID, List<long[]>> points = new LinkedHashMap<>();
        jdbc.query("""
                        SELECT p.bot_id, p.t, p.x, p.y, p.seg_start FROM game_bot_track_points p
                        JOIN game_bots b ON b.id = p.bot_id
                        WHERE b.owner_id = ? AND p.t >= ?
                        ORDER BY p.bot_id, p.t""",
                rs -> {
                    points.computeIfAbsent(rs.getObject(1, UUID.class), k -> new ArrayList<>())
                            .add(new long[]{rs.getTimestamp(2).getTime(), rs.getInt(3), rs.getInt(4),
                                    rs.getBoolean(5) ? 1 : 0});
                },
                user.getId(), Timestamp.from(from));
        // Recorder har necha soniyada yuborgan joy bazadagidan (yo'l bilan kechikib keladi) yangiroq bo'lishi mumkin
        Map<UUID, MapBotsLiveDto.Bot> live = liveService.latest(user.getId());
        List<MapBotsDto.Bot> bots = jdbc.query("""
                        SELECT id, name, last_seen_at, last_x, last_y FROM game_bots
                        WHERE owner_id = ? ORDER BY name NULLS LAST, id""",
                (rs, i) -> {
                    UUID id = rs.getObject(1, UUID.class);
                    Timestamp seen = rs.getTimestamp(3);
                    Instant seenAt = seen == null ? null : seen.toInstant();
                    Integer x = (Integer) rs.getObject(4);
                    Integer y = (Integer) rs.getObject(5);
                    String name = rs.getString(2);
                    MapBotsLiveDto.Bot now = live.get(id);
                    if (now != null && (seenAt == null || now.t() > seenAt.toEpochMilli())) {
                        seenAt = Instant.ofEpochMilli(now.t());
                        x = now.x();
                        y = now.y();
                        if (name == null) {
                            name = now.name();
                        }
                    }
                    return new MapBotsDto.Bot(id, name, seenAt, x, y,
                            thin(points.getOrDefault(id, List.of()), MAX_RESPONSE_POINTS));
                },
                user.getId());
        return new MapBotsDto(from, bots);
    }

    static void validatePoint(long[] p, long minT, long maxT) {
        if (p == null || p.length != 4) {
            throw new IllegalArgumentException("Point must be [t, x, y, seg]");
        }
        if (p[0] < minT || p[0] > maxT) {
            throw new IllegalArgumentException("Point time is out of range");
        }
        if (p[1] < 0 || p[1] > MAX_CELL || p[2] < 0 || p[2] > MAX_CELL) {
            throw new IllegalArgumentException("Point coordinates are out of range");
        }
        if (p[3] != 0 && p[3] != 1) {
            throw new IllegalArgumentException("Point seg must be 0 or 1");
        }
    }

    /** Eng kech nuqta (bot hozir qayerda). */
    static long[] latest(List<long[]> points) {
        long[] best = points.get(0);
        for (long[] p : points) {
            if (p[0] > best[0]) {
                best = p;
            }
        }
        return best;
    }

    /**
     * Nuqtalar {@code max} dan ko'p bo'lsa — har k-chisi qoladi; bo'laklarning boshi va oxiri hamda
     * eng oxirgi nuqta (bot hozirgi joyi) har doim saqlanadi.
     */
    static List<long[]> thin(List<long[]> points, int max) {
        int n = points.size();
        if (n <= max) {
            return points;
        }
        int k = (n + max - 1) / max;
        List<long[]> out = new ArrayList<>(max * 2);
        for (int i = 0; i < n; i++) {
            boolean segStart = points.get(i)[3] == 1;
            boolean segEnd = i + 1 < n && points.get(i + 1)[3] == 1;
            if (i % k == 0 || segStart || segEnd || i == n - 1) {
                out.add(points.get(i));
            }
        }
        return out;
    }
}
