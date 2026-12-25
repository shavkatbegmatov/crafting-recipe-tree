package com.crafttree.service;

import com.crafttree.dto.BotTelemetryDto;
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
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Botlarning hozirgi joyi real vaqtda: recorder har necha soniyada yuboradi, sayt bot egasiga
 * {@value #USER_QUEUE} orqali darhol uzatadi. Joy faqat xotirada turadi ({@link #STATE_KEEP} gacha) —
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
    /**
     * To'xtab qolgan botning oxirgi holati (yuki, energiyasi) shuncha vaqt ko'rinadi: o'yin undan xabar
     * yubormay qo'yadi, egasi esa ko'pincha bir necha soatdan keyin qaraydi.
     */
    static final Duration STATE_KEEP = Duration.ofHours(24);
    /** Xotirada saqlanadigan oxirgi jonli yo'l nuqtalari muddati va soni (sahifa yangilanganda yo'qolmasin). */
    static final Duration TRAIL_KEEP = Duration.ofMinutes(10);
    static final int MAX_TRAIL_POINTS = 2_000;
    static final long ACTIVITY_GRACE_MS = 15_000L;
    /** Qazish qadami shundan beri kelmagan bo'lsa — seans tugagan (recorder 12 s da o'zi ham olib tashlaydi). */
    public static final long EXTRACTION_STALE_MS = 30_000L;
    static final long WATCH_CHECK_INTERVAL_MS = 15_000L;
    private static final double MAX_TELEMETRY_VALUE = 1e12;
    private static final double MAX_EXTRACTION_SEC = 1e8;

    private final JdbcTemplate jdbc;
    private final SimpMessagingTemplate messaging;
    private final BotWatchService botWatchService;
    private final MapDepositAlertService mapDepositAlertService;

    /** bot id → egasi (bazadagi {@code game_bots.owner_id}); egalik o'zgarmaydi. */
    private final Map<UUID, Long> owners = new ConcurrentHashMap<>();
    /** egasi → bot id → oxirgi joy. */
    private final Map<Long, Map<UUID, MapBotsLiveDto.Bot>> live = new ConcurrentHashMap<>();
    /** egasi → bot id → oxirgi {@link #TRAIL_KEEP} daqiqadagi jonli nuqtalar. */
    private final Map<Long, Map<UUID, List<long[]>>> trails = new ConcurrentHashMap<>();
    /** bot id → oxirgi harakat / qazish vaqti (zZz aniqlash uchun). */
    private final Map<UUID, BotActivity> activities = new ConcurrentHashMap<>();
    /** egasi → oxirgi BotWatch tekshiruvi vaqti (unix ms). */
    private final Map<Long, Long> lastWatchCheck = new ConcurrentHashMap<>();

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
            validateTelemetry(b, maxT);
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
        boolean urgentChange = false;
        for (MapBotsLiveRequest.Bot b : req.bots()) {
            // eski joy (uzilishdan keyin kelgan) jonli emas; boshqaning boti — tashlanadi
            if (b.t() < minT || !owns(uploader, b)) {
                skipped++;
                continue;
            }
            String name = b.name() == null || b.name().isBlank() ? null : b.name().strip();
            List<long[]> batchPoints = extractBatchPoints(b, minT);
            boolean[] botAccepted = new boolean[1];
            boolean[] botUrgent = new boolean[1];
            MapBotsLiveDto.Bot next = mine.compute(b.id(), (id, old) -> {
                if (old != null && b.t() < old.t()) {
                    return old;
                }
                // uzoq tanaffusdan oldingi energiya va yuk yangi xabarga qo'shilmaydi
                BotTelemetryDto oldTel = old != null && old.t() >= minT ? old.telemetry() : null;
                BotTelemetryDto telemetry = buildTelemetry(b, oldTel, minT);
                botUrgent[0] = isUrgentChange(oldTel, telemetry);
                botAccepted[0] = true;
                String resolvedName = name != null ? name : (old != null ? old.name() : null);
                return new MapBotsLiveDto.Bot(b.id(), resolvedName, b.t(), b.x(), b.y(), batchPoints, telemetry);
            });
            if (botAccepted[0] && next != null) {
                accepted.add(next);
                if (botUrgent[0]) {
                    urgentChange = true;
                }
                userTrails.compute(b.id(), (id, p) -> mergeTrail(p, batchPoints, trailMinT));
            } else {
                skipped++;
            }
        }
        long stateMinT = now.minus(STATE_KEEP).toEpochMilli();
        mine.values().removeIf(p -> p.t() < stateMinT);

        if (!accepted.isEmpty()) {
            try {
                messaging.convertAndSendToUser(uploader.getUsername(), USER_QUEUE, new MapBotsLiveDto(accepted));
            } catch (RuntimeException e) {
                log.warn("Botlar joyi yuborilmadi ({}): {}", uploader.getUsername(), e.getMessage());
            }
            long nowMs = now.toEpochMilli();
            long prevCheck = lastWatchCheck.getOrDefault(uploader.getId(), 0L);
            if (urgentChange || nowMs - prevCheck >= WATCH_CHECK_INTERVAL_MS) {
                lastWatchCheck.put(uploader.getId(), nowMs);
                try {
                    botWatchService.checkLive(uploader, new ArrayList<>(mine.values()), now);
                } catch (RuntimeException e) {
                    log.warn("Bot watch check failed ({}): {}", uploader.getUsername(), e.getMessage());
                }
                if (mapDepositAlertService != null) {
                    try {
                        mapDepositAlertService.checkLiveBots(uploader, new ArrayList<>(mine.values()), now);
                    } catch (RuntimeException e) {
                        log.warn("Map deposit live check failed ({}): {}", uploader.getUsername(), e.getMessage());
                    }
                }
            }
        }
        return new MapIngestResultDto(accepted.size(), skipped);
    }

    /** Foydalanuvchi botlarining oxirgi ma'lum joyi va holati ({@link #STATE_KEEP} dan yangilari). */
    public Map<UUID, MapBotsLiveDto.Bot> latest(long ownerId) {
        Map<UUID, MapBotsLiveDto.Bot> mine = live.get(ownerId);
        if (mine == null) {
            return Map.of();
        }
        long minT = Instant.now().minus(STATE_KEEP).toEpochMilli();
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

    private static void validateTelemetry(MapBotsLiveRequest.Bot b, long maxT) {
        validateNumber("cargoKg", b.cargoKg());
        validateNumber("energy", b.energy());
        validateNumber("hull", b.hull());
        if (b.queueLen() != null && b.queueLen() < 0) {
            throw new IllegalArgumentException("queueLen must be >= 0");
        }
        if (b.cargo() != null) {
            for (MapBotsLiveRequest.CargoItem c : b.cargo()) {
                if (c.code().isBlank() || !Double.isFinite(c.amount()) || c.amount() < 0.0 || c.amount() > MAX_TELEMETRY_VALUE) {
                    throw new IllegalArgumentException("Invalid cargo item");
                }
            }
        }
        MapBotsLiveRequest.Extraction ext = b.extraction();
        if (ext != null) {
            if (ext.at() > maxT || ext.at() < MarketService.MIN_CAPTURED_AT.toEpochMilli()) {
                throw new IllegalArgumentException("Invalid extraction time");
            }
            if (!Double.isFinite(ext.elapsed()) || ext.elapsed() < 0.0 || ext.elapsed() > MAX_EXTRACTION_SEC) {
                throw new IllegalArgumentException("extraction.elapsed is out of range");
            }
            Set<String> codes = new HashSet<>();
            for (MapBotsLiveRequest.ExtractionItem i : ext.items()) {
                if (i.code().isBlank() || !codes.add(i.code().strip())) {
                    throw new IllegalArgumentException("Invalid extraction item");
                }
                validateNumber("extraction.amount", i.amount());
                validateNumber("extraction.rate", i.rate());
                validateNumber("extraction.missed", i.missed());
            }
        }
    }

    private static void validateNumber(String field, Double v) {
        if (v != null && (!Double.isFinite(v) || v < 0.0 || v > MAX_TELEMETRY_VALUE)) {
            throw new IllegalArgumentException(field + " is out of range");
        }
    }

    private static boolean hasTelemetry(MapBotsLiveRequest.Bot b) {
        return b.cargoKg() != null || b.energy() != null || b.hull() != null
                || b.baseId() != null || b.hasProgram() != null || b.queueLen() != null;
    }

    private BotTelemetryDto buildTelemetry(MapBotsLiveRequest.Bot b, BotTelemetryDto prev, long minT) {
        boolean fullUpdate = hasTelemetry(b);
        Double cargoKg = b.cargoKg() != null ? b.cargoKg() : (prev != null ? prev.cargoKg() : null);
        List<BotTelemetryDto.CargoItem> cargo;
        Boolean cargoFull;
        if (cargoKg != null && cargoKg <= 0.0) {
            cargo = List.of();
            cargoFull = true;
        } else if (b.cargo() != null) {
            cargo = b.cargo().stream()
                    .filter(c -> c.amount() > 0.0)
                    .map(c -> new BotTelemetryDto.CargoItem(c.code().strip(), c.amount()))
                    .toList();
            cargoFull = b.cargoFull();
        } else {
            cargo = prev != null ? prev.cargo() : null;
            cargoFull = prev != null ? prev.cargoFull() : null;
        }
        Double energy = b.energy() != null ? b.energy() : (prev != null ? prev.energy() : null);
        Double hull = b.hull() != null ? b.hull() : (prev != null ? prev.hull() : null);
        String baseId = fullUpdate
                ? (b.baseId() != null && !b.baseId().isBlank() ? b.baseId().strip() : null)
                : (prev != null ? prev.baseId() : null);
        String baseName = fullUpdate
                ? (baseId != null && b.baseName() != null && !b.baseName().isBlank() ? b.baseName().strip() : null)
                : (prev != null ? prev.baseName() : null);
        Boolean hasProgram = b.hasProgram() != null ? b.hasProgram() : (prev != null ? prev.hasProgram() : null);
        Integer queueLen = b.queueLen() != null ? b.queueLen() : (prev != null ? prev.queueLen() : null);

        // Qazish: yangisi kelsa — u; to'liq telemetriyada yo'q bo'lsa — recorder seansni tugatgan;
        // faqat joy kelsa — oldingisi (eskirmagan bo'lsa).
        BotTelemetryDto.Extraction extraction;
        if (b.extraction() != null) {
            extraction = toExtraction(b.extraction());
        } else if (fullUpdate || prev == null) {
            extraction = null;
        } else {
            extraction = prev.extraction();
        }
        if (extraction != null && (b.t() - extraction.at() > EXTRACTION_STALE_MS || baseId != null)) {
            extraction = null;
        }
        boolean extracting = extraction != null && b.t() - extraction.at() <= ACTIVITY_GRACE_MS
                && extraction.items().stream().anyMatch(i -> i.rate() > 0.0);
        long minedAt = extracting ? Math.min(b.t(), extraction.at()) : Long.MIN_VALUE;

        BotActivity act = activities.compute(b.id(), (id, cur) -> {
            BotActivity a = cur;
            if (a == null || a.lastSeenAt < minT) {
                a = BotActivity.start(b.t(), b.x(), b.y(), cargoKg);
            } else {
                a.update(b.t(), b.x(), b.y(), cargoKg);
            }
            if (minedAt != Long.MIN_VALUE) {
                a.lastMinedAt = Math.max(a.lastMinedAt, minedAt);
                a.lastActiveAt = Math.max(a.lastActiveAt, minedAt);
                a.extracting = true;
            }
            return a;
        });

        String status;
        if (baseId != null) {
            status = "docked";
        } else if (extracting) {
            status = "mining";
        } else if (Boolean.FALSE.equals(hasProgram) && Integer.valueOf(0).equals(queueLen)) {
            status = "idle";
        } else if ((act.lastMinedAt > act.firstSeenAt || act.extracting)
                && b.t() - act.lastMinedAt <= ACTIVITY_GRACE_MS) {
            status = "mining";
        } else if (act.lastMovedAt > act.firstSeenAt && b.t() - act.lastMovedAt <= ACTIVITY_GRACE_MS) {
            status = "moving";
        } else if (b.t() - act.lastActiveAt >= ACTIVITY_GRACE_MS) {
            status = "idle";
        } else {
            status = "moving";
        }
        return new BotTelemetryDto(cargoKg, cargo, energy, hull, baseId, baseName, hasProgram, queueLen, status,
                act.lastActiveAt, extraction, cargoFull);
    }

    /**
     * Recorder holati → DTO: kodlar tozalanadi, avval hozir qazilayotganlar (tezlik bo'yicha), keyin
     * seansda oldinroq olinganlar (miqdor bo'yicha) — recorder tartibiga tayanilmaydi.
     */
    static BotTelemetryDto.Extraction toExtraction(MapBotsLiveRequest.Extraction e) {
        long startedAt = e.at() - Math.round(e.elapsed() * 1000.0);
        List<BotTelemetryDto.ExtractionItem> items = e.items().stream()
                .filter(i -> i.amount() > 0.0 || (i.missed() != null && i.missed() > 0.0))
                .map(i -> new BotTelemetryDto.ExtractionItem(
                        i.code().strip(),
                        i.amount(),
                        i.rate() != null ? i.rate() : 0.0,
                        i.missed() != null && i.missed() > 0.0 ? i.missed() : null))
                .sorted(Comparator.comparingDouble(BotTelemetryDto.ExtractionItem::rate).reversed()
                        .thenComparing(Comparator.comparingDouble(BotTelemetryDto.ExtractionItem::amount).reversed())
                        .thenComparing(BotTelemetryDto.ExtractionItem::code))
                .toList();
        return new BotTelemetryDto.Extraction(startedAt, e.at(), items);
    }

    private static boolean isUrgentChange(BotTelemetryDto prev, BotTelemetryDto cur) {
        if (cur == null) {
            return false;
        }
        if (prev == null) {
            return BotTelemetryDto.outOfEnergy(cur.energy());
        }
        if (!Objects.equals(prev.baseId(), cur.baseId())) {
            return true;
        }
        if (BotTelemetryDto.outOfEnergy(prev.energy()) != BotTelemetryDto.outOfEnergy(cur.energy())) {
            return true;
        }
        return !Objects.equals(prev.status(), cur.status()) && "idle".equals(cur.status());
    }

    private static final class BotActivity {
        long firstSeenAt;
        long lastSeenAt;
        long lastMovedAt;
        long lastMinedAt;
        long lastActiveAt;
        int lastX;
        int lastY;
        double lastCargoKg;
        /** Qazish {@code SCBotExtractionInfo} dan ma'lum (trum o'sishidan taxmin emas). */
        boolean extracting;

        static BotActivity start(long t, int x, int y, Double cargoKg) {
            BotActivity a = new BotActivity();
            a.firstSeenAt = t;
            a.lastSeenAt = t;
            a.lastMovedAt = t;
            a.lastMinedAt = t;
            a.lastActiveAt = t;
            a.lastX = x;
            a.lastY = y;
            a.lastCargoKg = cargoKg != null ? cargoKg : 0.0;
            return a;
        }

        void update(long t, int x, int y, Double cargoKg) {
            if (t < lastSeenAt) {
                return;
            }
            if (x != lastX || y != lastY) {
                lastMovedAt = t;
                lastActiveAt = Math.max(lastActiveAt, t);
                lastX = x;
                lastY = y;
            }
            if (cargoKg != null) {
                if (cargoKg > lastCargoKg + 0.01) {
                    lastMinedAt = t;
                    lastActiveAt = Math.max(lastActiveAt, t);
                }
                lastCargoKg = cargoKg;
            }
            lastSeenAt = t;
        }
    }
}
