package com.crafttree.service;

import com.crafttree.dto.BotTelemetryDto;
import com.crafttree.dto.MapBotsLiveDto;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.User;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static com.crafttree.dto.MapChunksIngestRequest.CELLS;
import static com.crafttree.dto.MapChunksIngestRequest.CHUNK_SIZE;

/**
 * Xaritada boy va noyob konlar haqida ogohlantirishlar (sayt va Telegram):
 * <ul>
 *   <li>yangi hudud (ilgari bazada bo'lmagan chunk'lar) ochilganda;</li>
 *   <li>jonli bot foydali kon yoniga kelganda yoki qaziy boshlaganda (5×5 hujayra doirasida).</li>
 * </ul>
 * Takror xabar chiqmasligi uchun xotirada vaqtinchalik sovish ({@link #COOLDOWN}) saqlanadi.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class MapDepositAlertService {

    static final Duration COOLDOWN = Duration.ofMinutes(30);
    static final Duration CHUNK_CACHE_TTL = Duration.ofMinutes(2);
    static final int MAX_CHUNK_ALERTS_PER_INGEST = 3;
    /** Bundan ko'p qismi bo'sh (qazib olingan) chunk haqida xabar berilmaydi, %. */
    private static final int MAX_HOLLOW_PCT = 70;
    /** Protofluid xabarida: shuncha ulushi (%) bor jinslar aytiladi, jinsi bundan kam (hujayra) chunk'da — taxminsiz. */
    private static final int LIKELY_SHARE_PCT = 15;
    private static final int LIKELY_MIN_CELLS = 30;
    private static final int MAX_COOLDOWN_ENTRIES = 5000;
    private static final int MAX_CHUNK_CACHE_ENTRIES = 2000;
    private static final ObjectMapper JSON = new ObjectMapper();

    /**
     * Ustuvorlik tartibida kuzatiladigan boy/noyob tog' jinslari. Protofluid (45) oxirida: uning o'zi
     * qazilmaydi, lekin o'rnida keyin yangi jins paydo bo'ladi — xabar matni ham alohida, yonida haqiqiy
     * kon bo'lsa avval o'sha haqida yoziladi.
     */
    static final List<RockSpec> TRACKED_ROCKS = List.of(
            new RockSpec(31, "reactiveSulfide", 80, 3),
            new RockSpec(24, "denseOre", 120, 4),
            new RockSpec(25, "silicateRock", 120, 4),
            new RockSpec(29, "cryoIce", 120, 4),
            new RockSpec(30, "pressurizedIce", 120, 4),
            new RockSpec(45, "protofluid", 8, 1)
    );
    /** Protofluid o'rnida qayta o'sadigan jinslar (17..31), frontend {@code map.cell.*} kalitlari bilan. */
    private static final List<String> REGROWING = List.of("regolith", "chondrite", "breccia", "sinterCrust",
            "sulfideRock", "metallicRock", "phosphateRock", "denseOre", "silicateRock", "consolidatedRock", "waterIce",
            "carbonaceousRock", "cryoIce", "pressurizedIce", "reactiveSulfide");
    private static final int REGROWING_FIRST = 17;
    private static final Map<Integer, RockSpec> ROCK_BY_CODE = TRACKED_ROCKS.stream()
            .collect(Collectors.toMap(RockSpec::code, Function.identity()));

    private record RockSpec(int code, String key, int minChunkCells, int minBotCells) {
    }

    private record SatelliteBox(String id, int x, int y, int w, int h) {
        boolean contains(int cx, int cy) {
            return cx >= x && cx < x + w && cy >= y && cy < y + h;
        }
    }

    private static final List<SatelliteBox> SATELLITES = List.of(
            new SatelliteBox("corda", 0, 0, 83, 82),
            new SatelliteBox("valetudo", 83, 0, 38, 38),
            new SatelliteBox("karpo", 0, 85, 136, 147),
            new SatelliteBox("dia", 156, 0, 139, 133),
            new SatelliteBox("harpalyke", 137, 134, 152, 137),
            new SatelliteBox("euporie", 0, 233, 78, 71),
            new SatelliteBox("elara", 0, 312, 312, 156),
            new SatelliteBox("callirrhoe", 0, 468, 310, 310),
            new SatelliteBox("helike", 0, 778, 153, 153),
            new SatelliteBox("thyone", 153, 778, 148, 134),
            new SatelliteBox("nz2", 323, 0, 20, 14)
    );

    /** Yangi ochilgan chunk ma'lumoti. */
    public record ChunkSummary(int cx, int cy, byte[] terrain, byte[] visible) {
    }

    private record CachedChunk(byte[] terrain, byte[] visible, Instant fetchedAt) {
    }

    private record ChunkCandidate(RockSpec spec, int cx, int cy, int tileX, int tileY, int count, List<String> likely) {
    }

    private final JdbcTemplate jdbc;
    private final NotificationService notificationService;

    private final Map<String, Instant> cooldowns = new ConcurrentHashMap<>();
    private final Map<Long, CachedChunk> chunkCache = new ConcurrentHashMap<>();

    /** Kod bo'yicha kuzatiladigan jins kaliti; oddiy jins bo'lsa null. */
    public static String rockKey(int code) {
        RockSpec s = ROCK_BY_CODE.get(code);
        return s != null ? s.key() : null;
    }

    /**
     * Protofluid o'rnida paydo bo'lishi kutiladigan jinslar, ko'pidan: bir joyda doim bir xil jinslar qayta
     * chiqadi, shuning uchun shu chunk'da hozir turganlari (xarita tarixida aytilgan rudalarning 90% i to'g'ri
     * chiqqan). Ma'lumot kam bo'lsa — bo'sh.
     */
    static List<String> likelyRocks(byte[] terrain, byte[] visible) {
        int[] counts = new int[REGROWING.size()];
        int total = 0;
        for (int i = 0; i < CELLS; i++) {
            int k = GameMapService.standing(terrain, visible, i) - REGROWING_FIRST;
            if (k >= 0 && k < counts.length) {
                counts[k]++;
                total++;
            }
        }
        if (total < LIKELY_MIN_CELLS) {
            return List.of();
        }
        int min = total * LIKELY_SHARE_PCT;
        return IntStream.range(0, counts.length).boxed()
                .filter(k -> counts[k] * 100 >= min)
                .sorted(Comparator.comparingInt((Integer k) -> counts[k]).reversed())
                .map(REGROWING::get)
                .toList();
    }

    private static List<String> likelyFor(RockSpec spec, byte[] terrain, byte[] visible) {
        return "protofluid".equals(spec.key()) ? likelyRocks(terrain, visible) : List.of();
    }

    /** Chunk qaysi yo'ldoshga tegishli; noma'lum bo'lsa null. */
    public static String satelliteId(int cx, int cy) {
        for (SatelliteBox s : SATELLITES) {
            if (s.contains(cx, cy)) {
                return s.id();
            }
        }
        return null;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onChunksDiscovered(MapChunksDiscovered event) {
        try {
            int sent = onNewChunks(event.uploader(), event.chunks(), Instant.now());
            if (sent > 0) {
                log.info("Xarita kon xabari: user={}, {} bildirishnoma", event.uploader().getUsername(), sent);
            }
        } catch (RuntimeException e) {
            log.warn("Map deposit chunk check failed ({}): {}", event.uploader().getUsername(), e.toString());
        }
    }

    /** Yangi ochilgan chunk'lardan yirik/noyob konlarni aniqlab bildirishnoma yuboradi. */
    int onNewChunks(User uploader, List<ChunkSummary> chunks, Instant now) {
        if (uploader == null || chunks == null || chunks.isEmpty()) {
            return 0;
        }
        Map<String, ChunkCandidate> bestByTileRock = new LinkedHashMap<>();
        for (ChunkSummary c : chunks) {
            if (c.terrain() == null || c.visible() == null
                    || c.terrain().length < CELLS || c.visible().length < CELLS) {
                continue;
            }
            if (GameMapService.hollow(c.terrain(), c.visible()) >= MAX_HOLLOW_PCT) {
                continue;
            }
            int[] counts = new int[256];
            for (int i = 0; i < CELLS; i++) {
                counts[GameMapService.standing(c.terrain(), c.visible(), i)]++;
            }
            int tx = Math.floorDiv(c.cx(), 16);
            int ty = Math.floorDiv(c.cy(), 16);
            for (RockSpec spec : TRACKED_ROCKS) {
                int cnt = counts[spec.code()];
                if (cnt < spec.minChunkCells()) {
                    continue;
                }
                String key = spec.code() + "|" + tx + "," + ty;
                ChunkCandidate prev = bestByTileRock.get(key);
                if (prev == null || cnt > prev.count()) {
                    bestByTileRock.put(key, new ChunkCandidate(spec, c.cx(), c.cy(), tx, ty, cnt,
                            likelyFor(spec, c.terrain(), c.visible())));
                }
            }
        }
        if (bestByTileRock.isEmpty()) {
            return 0;
        }

        List<ChunkCandidate> sorted = new ArrayList<>(bestByTileRock.values());
        sorted.sort(Comparator.comparingInt((ChunkCandidate c) -> TRACKED_ROCKS.indexOf(c.spec()))
                .thenComparing(Comparator.comparingInt(ChunkCandidate::count).reversed()));

        int sent = 0;
        for (ChunkCandidate cand : sorted) {
            if (sent >= MAX_CHUNK_ALERTS_PER_INGEST) {
                break;
            }
            String cdKey = uploader.getId() + "|chunk|" + cand.spec().code() + "|" + cand.tileX() + "," + cand.tileY();
            if (!claimCooldown(cdKey, now)) {
                continue;
            }
            int wx = cand.cx() * CHUNK_SIZE + CHUNK_SIZE / 2;
            int wy = cand.cy() * CHUNK_SIZE + CHUNK_SIZE / 2;
            String link = "/map?x=" + wx + "&y=" + wy + "&z=6";
            String params = buildParams("chunk", null, null, cand.spec(), wx, wy,
                    satelliteId(cand.cx(), cand.cy()), cand.count(), cand.likely());
            notificationService.notifyUser(uploader, NotificationType.MAP_DEPOSIT_ALERT, null, link, params);
            sent++;
        }
        return sent;
    }

    /** Jonli botlar atrofida (5×5 hujayra) foydali/noyob kon borligini tekshiradi. */
    public int checkLiveBots(User owner, List<MapBotsLiveDto.Bot> liveBots, Instant now) {
        if (owner == null || liveBots == null || liveBots.isEmpty()) {
            return 0;
        }
        long nowMs = now.toEpochMilli();
        int sent = 0;
        for (MapBotsLiveDto.Bot b : liveBots) {
            if (nowMs - b.t() > BotWatchService.LIVE_MAX_AGE_MS) {
                continue;
            }
            BotTelemetryDto tel = b.telemetry();
            if (tel != null && tel.baseId() != null) {
                continue;
            }
            int cx = Math.floorDiv(b.x(), CHUNK_SIZE);
            int cy = Math.floorDiv(b.y(), CHUNK_SIZE);
            CachedChunk chunk = loadChunk(cx, cy, now);
            if (chunk == null) {
                continue;
            }
            int lx0 = Math.max(0, b.x() - cx * CHUNK_SIZE - 2);
            int lx1 = Math.min(CHUNK_SIZE - 1, b.x() - cx * CHUNK_SIZE + 2);
            int ly0 = Math.max(0, b.y() - cy * CHUNK_SIZE - 2);
            int ly1 = Math.min(CHUNK_SIZE - 1, b.y() - cy * CHUNK_SIZE + 2);

            int[] counts = new int[256];
            for (int ly = ly0; ly <= ly1; ly++) {
                int rowOff = ly * CHUNK_SIZE;
                for (int lx = lx0; lx <= lx1; lx++) {
                    counts[GameMapService.standing(chunk.terrain(), chunk.visible(), rowOff + lx)]++;
                }
            }
            RockSpec hit = null;
            for (RockSpec spec : TRACKED_ROCKS) {
                if (counts[spec.code()] >= spec.minBotCells()) {
                    hit = spec;
                    break;
                }
            }
            if (hit == null) {
                continue;
            }
            String cdKey = owner.getId() + "|bot|" + b.id() + "|" + hit.code();
            if (!claimCooldown(cdKey, now)) {
                continue;
            }
            String botName = b.name() != null && !b.name().isBlank()
                    ? b.name()
                    : "Bot " + b.id().toString().substring(0, 8);
            String link = "/map?x=" + b.x() + "&y=" + b.y() + "&z=6";
            String params = buildParams("bot", b.id().toString(), botName, hit, b.x(), b.y(),
                    satelliteId(cx, cy), counts[hit.code()], likelyFor(hit, chunk.terrain(), chunk.visible()));
            notificationService.notifyUser(owner, NotificationType.MAP_DEPOSIT_ALERT, null, link, params);
            sent++;
        }
        return sent;
    }

    private CachedChunk loadChunk(int cx, int cy, Instant now) {
        long k = (((long) cx) << 32) | (cy & 0xFFFFFFFFL);
        CachedChunk cached = chunkCache.get(k);
        if (cached != null && now.isBefore(cached.fetchedAt().plus(CHUNK_CACHE_TTL))) {
            return cached;
        }
        List<CachedChunk> rows = jdbc.query(
                "SELECT terrain, visible FROM game_map_chunks WHERE cx = ? AND cy = ?",
                (rs, i) -> new CachedChunk(rs.getBytes(1), rs.getBytes(2), now),
                cx, cy);
        if (rows.isEmpty()) {
            return null;
        }
        CachedChunk row = rows.get(0);
        if (row.terrain() == null || row.visible() == null
                || row.terrain().length < CELLS || row.visible().length < CELLS) {
            return null;
        }
        if (chunkCache.size() > MAX_CHUNK_CACHE_ENTRIES) {
            chunkCache.clear();
        }
        chunkCache.put(k, row);
        return row;
    }

    private boolean claimCooldown(String key, Instant now) {
        Instant prev = cooldowns.get(key);
        if (prev != null && now.isBefore(prev.plus(COOLDOWN))) {
            return false;
        }
        if (cooldowns.size() > MAX_COOLDOWN_ENTRIES) {
            Instant cutoff = now.minus(COOLDOWN);
            cooldowns.values().removeIf(t -> t.isBefore(cutoff));
        }
        cooldowns.put(key, now);
        return true;
    }

    private static String buildParams(String trigger, String botId, String botName, RockSpec spec,
                                      int x, int y, String satellite, int cells, List<String> likely) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("trigger", trigger);
        if (botId != null) {
            m.put("botId", botId);
        }
        if (botName != null) {
            m.put("botName", botName);
        }
        m.put("rockKey", spec.key());
        m.put("rockCode", spec.code());
        m.put("x", x);
        m.put("y", y);
        if (satellite != null) {
            m.put("satellite", satellite);
        }
        m.put("cells", cells);
        if (!likely.isEmpty()) {
            m.put("likely", likely);
        }
        try {
            return JSON.writeValueAsString(m);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
