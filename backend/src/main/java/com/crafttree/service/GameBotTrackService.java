package com.crafttree.service;

import com.crafttree.dto.BotTelemetryDto;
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
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;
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
    /** Bitta bot uchun javobdagi nuqtalar chegarasi — ko'p bo'lsa geometriyaga ko'ra siyraklashtiriladi. */
    static final int MAX_RESPONSE_POINTS = 40_000;
    /** Yo'l nuqtasi jonli holatdan shunchagacha keyin bo'lsa ham holat hali o'sha (ikki yozuv biroz farq qiladi). */
    static final Duration STATE_LAG = Duration.ofMinutes(2);
    /** Dunyo hujayrasi koordinatasi chegarasi (chunk koordinatasi u16). */
    static final long MAX_CELL = 65_536L * CHUNK_SIZE - 1;
    static final double MAX_SPEED = 35.0;
    static final double JUMP_SLACK = 30.0;
    static final long GAP_MS = 60_000L;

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

    /** Bot haqida qisqacha holat (Telegram /bots uchun — yo'l nuqtalarini yuklamasdan). */
    public record BotSummary(UUID id, String name, Instant lastSeenAt, Integer lastX, Integer lastY,
                             BotTelemetryDto telemetry) {
    }

    /** Foydalanuvchining botlari holati (jonli ma'lumot bilan birlashtirilgan, yo'l nuqtalarisiz). */
    @Transactional(readOnly = true)
    public List<BotSummary> summary(User user) {
        Map<UUID, MapBotsLiveDto.Bot> live = liveService.latest(user.getId());
        return jdbc.query("""
                        SELECT id, name, last_seen_at, last_x, last_y FROM game_bots
                        WHERE owner_id = ? ORDER BY name NULLS LAST, id""",
                (rs, i) -> toSummary(rs, live),
                user.getId());
    }

    /** Foydalanuvchining botlari va so'nggi {@code hours} soatdagi yo'li. */
    public MapBotsDto list(User user, int hours) {
        if (hours < 1 || hours > MAX_HOURS) {
            throw new IllegalArgumentException("hours must be 1.." + MAX_HOURS);
        }
        Instant from = Instant.now().minus(Duration.ofHours(hours));
        long fromMs = from.toEpochMilli();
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
                    BotSummary s = toSummary(rs, live);
                    List<long[]> merged = mergeLiveTrail(
                            points.getOrDefault(s.id(), List.of()),
                            liveService.recentTrail(user.getId(), s.id(), fromMs));
                    return new MapBotsDto.Bot(s.id(), s.name(), s.lastSeenAt(), s.lastX(), s.lastY(),
                            thin(merged, MAX_RESPONSE_POINTS), s.telemetry());
                },
                user.getId());
        return new MapBotsDto(from, bots);
    }

    private static BotSummary toSummary(java.sql.ResultSet rs, Map<UUID, MapBotsLiveDto.Bot> live)
            throws java.sql.SQLException {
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
        // bot shu holatdan keyin ham yurgan bo'lsa (yo'li bazada yangiroq) — yuki va energiyasi eskirgan
        boolean actual = now != null && now.t() >= seenAt.minus(STATE_LAG).toEpochMilli();
        return new BotSummary(id, name, seenAt, x, y, actual ? now.telemetry() : null);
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

    static List<long[]> mergeLiveTrail(List<long[]> dbPoints, List<long[]> livePoints) {
        if (livePoints == null || livePoints.isEmpty()) {
            return dbPoints;
        }
        long lastDbT = dbPoints.isEmpty() ? Long.MIN_VALUE : dbPoints.get(dbPoints.size() - 1)[0];
        List<long[]> tail = new ArrayList<>();
        for (long[] p : livePoints) {
            if (p[0] > lastDbT) {
                tail.add(p);
            }
        }
        if (tail.isEmpty()) {
            return dbPoints;
        }
        List<long[]> merged = new ArrayList<>(dbPoints.size() + tail.size());
        merged.addAll(dbPoints);
        for (long[] p : tail) {
            boolean segStart = p[3] == 1 || merged.isEmpty() || isJump(merged.get(merged.size() - 1), p);
            merged.add(new long[]{p[0], p[1], p[2], segStart ? 1 : 0});
        }
        return merged;
    }

    private static boolean isJump(long[] a, long[] b) {
        long dtMs = b[0] - a[0];
        if (dtMs > GAP_MS) {
            return true;
        }
        double dt = Math.max(0.0, dtMs / 1000.0);
        long dist = Math.max(Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2]));
        return dist > MAX_SPEED * dt + JUMP_SLACK;
    }

    private record ThinNode(double err, int idx) {
    }

    private static double pointToSegmentDist(long[] p, long[] a, long[] b) {
        double dx = (double) b[1] - a[1];
        double dy = (double) b[2] - a[2];
        double lenSq = dx * dx + dy * dy;
        double k = lenSq == 0.0 ? 0.0
                : Math.max(0.0, Math.min(1.0, (((double) p[1] - a[1]) * dx + ((double) p[2] - a[2]) * dy) / lenSq));
        return Math.hypot((double) p[1] - (a[1] + k * dx), (double) p[2] - (a[2] + k * dy));
    }

    /**
     * Nuqtalar {@code max} dan ko'p bo'lsa — eng kichik geometrik og'ishli oraliq nuqtalardan
     * boshlab olib tashlanadi (Visvalingam-Whyatt / masofa usuli); burilish burchaklari saqlanadi,
     * bo'laklarning boshi va oxiri hamda eng oxirgi nuqta har doim qoladi.
     */
    static List<long[]> thin(List<long[]> points, int max) {
        int n = points.size();
        if (n <= max) {
            return points;
        }
        int[] prev = new int[n];
        int[] next = new int[n];
        boolean[] removed = new boolean[n];
        double[] err = new double[n];
        PriorityQueue<ThinNode> pq = new PriorityQueue<>(
                Comparator.comparingDouble(ThinNode::err).thenComparingInt(ThinNode::idx));

        for (int i = 0; i < n; i++) {
            boolean segStart = i == 0 || points.get(i)[3] == 1;
            boolean segEnd = i == n - 1 || points.get(i + 1)[3] == 1;
            prev[i] = segStart ? -1 : i - 1;
            next[i] = segEnd ? -1 : i + 1;
        }
        for (int i = 0; i < n; i++) {
            if (prev[i] != -1 && next[i] != -1) {
                err[i] = pointToSegmentDist(points.get(i), points.get(prev[i]), points.get(next[i]));
                pq.add(new ThinNode(err[i], i));
            }
        }

        int remaining = n;
        while (remaining > max && !pq.isEmpty()) {
            ThinNode node = pq.poll();
            int i = node.idx();
            if (removed[i] || Double.compare(node.err(), err[i]) != 0) {
                continue;
            }
            removed[i] = true;
            remaining--;
            int a = prev[i];
            int b = next[i];
            next[a] = b;
            prev[b] = a;
            if (prev[a] != -1 && next[a] != -1) {
                err[a] = pointToSegmentDist(points.get(a), points.get(prev[a]), points.get(next[a]));
                pq.add(new ThinNode(err[a], a));
            }
            if (prev[b] != -1 && next[b] != -1) {
                err[b] = pointToSegmentDist(points.get(b), points.get(prev[b]), points.get(next[b]));
                pq.add(new ThinNode(err[b], b));
            }
        }

        List<long[]> out = new ArrayList<>(remaining);
        for (int i = 0; i < n; i++) {
            if (!removed[i]) {
                out.add(points.get(i));
            }
        }
        return out;
    }
}
