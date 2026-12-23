package com.crafttree.service;

import com.crafttree.dto.MapChunkDto;
import com.crafttree.dto.MapChunksIngestRequest;
import com.crafttree.dto.MapHistoryDto;
import com.crafttree.dto.MapIngestResultDto;
import com.crafttree.dto.MapOverviewDto;
import com.crafttree.entity.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;

import static com.crafttree.dto.MapChunksIngestRequest.CELLS;
import static com.crafttree.dto.MapChunksIngestRequest.CHUNK_SIZE;

/**
 * O'yin xaritasi: recorder yuborgan chunk'larni saqlash va sahifaga berish.
 * <p>
 * Hujayra qiymatlari o'yindagi {@code Cell} enum kodlari (15 = TectonicMass … 31 = ReactiveSulfide).
 * {@code visible} — old qatlam: hujayrada hozir turgan narsa. {@value #EMPTY} (Empty) — bo'sh joy:
 * qazilgan tunnel yoki g'or, {@value #DARKNESS} (Darkness) — hali ko'rilmagan qorong'i joy.
 * {@code terrain} — orqa qatlam: bo'sh hujayraning tubidagi jins; jinssiz fon — {@value #SPACE} (Back).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GameMapService {

    static final int EMPTY = 1;
    static final int DARKNESS = 7;
    static final int SPACE = 11;
    /** Tog' jinslari oralig'i (TectonicMass..ReactiveSulfide) — umumiy ko'rinishda ustun qo'yiladi. */
    static final int ROCK_FIRST = 15;
    static final int ROCK_LAST = 31;
    /** {@code rocks} bit maskasi: bit {@code kod - MASK_FIRST}, kodlar 15..45 (TectonicMass..Protofluid). */
    static final int MASK_FIRST = 15;
    static final int MASK_LAST = 45;
    /**
     * Shu paytgacha yozilgan chunk'larda qazib olingan joy jins bo'lib qolgan bo'lishi mumkin: eski kod
     * {@link #EMPTY}ni "ko'rilmagan" deb, ustiga avvalgi jinsni qaytarib qo'yardi. Ularga eskiroq holat
     * kelsa ham bo'sh hujayralari olinadi ({@link #dug}); recorder xaritani bir marta qayta yuboradi.
     */
    static final Instant MERGE_FIXED = Instant.parse("2026-12-24T00:00:00Z");
    /** Bitta so'rovda beriladigan chunk'lar chegarasi (~1 MB JSON). */
    static final int MAX_AREA = 400;
    /** Tarix davri chegarasi (soat) — botlar yo'li bilan bir xil. */
    static final int MAX_HISTORY_HOURS = GameBotTrackService.MAX_HOURS;
    /** Tarix javobidagi o'zgarishlar chegarasi; ko'p bo'lsa eng yangilari qoladi. */
    static final int MAX_HISTORY_CHANGES = 300_000;
    /** Shundan eski versiyalar chunk uchun soatiga bittagacha siyraklashtiriladi. */
    static final Duration HISTORY_FULL = Duration.ofDays(2);
    /** Shundan eski versiyalardan har chunk'ning faqat o'sha paytdagi holati qoladi. */
    static final Duration HISTORY_RETENTION = GameBotTrackService.RETENTION;
    /** Siyraklashtirish ingest paytida, ko'pi bilan shuncha vaqtda bir marta bajariladi. */
    static final Duration THIN_EVERY = Duration.ofHours(1);
    /**
     * Tarix yozila boshlaganda (V40) mavjud chunk'lar shu shartli vaqt bilan yozilgan — "eng erta ma'lum
     * holat". Tarix boshi — undan keyingi birinchi haqiqiy versiya.
     */
    static final Instant HISTORY_SEED = Instant.parse("2000-01-01T00:00:00Z");

    private final JdbcTemplate jdbc;
    private final ApplicationEventPublisher events;
    private final AtomicReference<Instant> lastThin = new AtomicReference<>(Instant.EPOCH);

    @Transactional
    public MapIngestResultDto ingest(User uploader, MapChunksIngestRequest req) {
        Instant now = Instant.now();
        checkCapturedAt(req.capturedAt(), now);
        Set<Long> seen = new HashSet<>();
        for (MapChunksIngestRequest.Chunk c : req.chunks()) {
            checkCapturedAt(req.capturedAt(c), now);
            if (!seen.add(key(c.x(), c.y()))) {
                throw new IllegalArgumentException("Duplicate chunk: " + c.x() + "," + c.y());
            }
        }
        Map<Long, Stored> stored = lockStored(req.chunks());
        List<Object[]> rows = new ArrayList<>(req.chunks().size());
        List<Object[]> versions = new ArrayList<>(req.chunks().size());
        List<MapDepositAlertService.ChunkSummary> discovered = new ArrayList<>();
        for (MapChunksIngestRequest.Chunk c : req.chunks()) {
            Stored old = stored.get(key(c.x(), c.y()));
            byte[] terrain = c.terrain();
            byte[] visible = c.visible();
            Instant at = req.capturedAt(c);
            Long by = uploader.getId();
            if (old == null) {
                discovered.add(new MapDepositAlertService.ChunkSummary(c.x(), c.y(), terrain, visible));
            } else {
                // Xaritani bir nechta o'yinchi yuboradi, har birining "visible" qatlami o'z tumani bilan:
                // yangisi asos bo'ladi, lekin u ko'rmagan (qorong'i) hujayraga boshqasi ko'rgani qoladi.
                // Eskirgan holat faqat yangi hujayra qo'shsa yoziladi.
                boolean newer = !at.isBefore(old.capturedAt());
                byte[] baseVisible = newer ? visible : old.visible();
                byte[] otherVisible = newer ? old.visible() : visible;
                terrain = merge(baseVisible, otherVisible, newer ? terrain : old.terrain(),
                        newer ? old.terrain() : terrain);
                visible = merge(baseVisible, otherVisible, baseVisible, otherVisible);
                if (!newer) {
                    if (old.capturedAt().isBefore(MERGE_FIXED)) {
                        visible = dug(visible, c.visible());
                    }
                    if (Arrays.equals(visible, old.visible())) {
                        continue;
                    }
                    at = old.capturedAt();
                    by = old.uploadedBy();
                }
            }
            int[] sum = summary(terrain, visible);
            rows.add(new Object[]{c.x(), c.y(), terrain, visible, sum[0], sum[1], sum[2], Timestamp.from(at), by});
            // Tarixga faqat mazmuni o'zgargan holat yoziladi (vaqti bir xil bo'lsa — o'sha versiya yangilanadi)
            if (old == null || !Arrays.equals(terrain, old.terrain()) || !Arrays.equals(visible, old.visible())) {
                versions.add(new Object[]{c.x(), c.y(), Timestamp.from(at), terrain, visible, sum[0], sum[1],
                        sum[2], by});
            }
        }
        if (!rows.isEmpty()) {
            jdbc.batchUpdate("""
                    INSERT INTO game_map_chunks (cx, cy, terrain, visible, dominant, explored, rocks, captured_at,
                        uploaded_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (cx, cy) DO UPDATE SET terrain = EXCLUDED.terrain, visible = EXCLUDED.visible,
                        dominant = EXCLUDED.dominant, explored = EXCLUDED.explored, rocks = EXCLUDED.rocks,
                        captured_at = EXCLUDED.captured_at,
                        uploaded_by = EXCLUDED.uploaded_by, updated_at = now()""", rows);
        }
        if (!versions.isEmpty()) {
            jdbc.batchUpdate("""
                    INSERT INTO game_map_chunk_versions (cx, cy, captured_at, terrain, visible, dominant, explored,
                        rocks, uploaded_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (cx, cy, captured_at) DO UPDATE SET terrain = EXCLUDED.terrain,
                        visible = EXCLUDED.visible, dominant = EXCLUDED.dominant, explored = EXCLUDED.explored,
                        rocks = EXCLUDED.rocks, uploaded_by = EXCLUDED.uploaded_by""", versions);
        }
        Instant last = lastThin.get();
        if (last.plus(THIN_EVERY).isBefore(now) && lastThin.compareAndSet(last, now)) {
            thinHistory(now);
        }
        if (!discovered.isEmpty() && events != null) {
            events.publishEvent(new MapChunksDiscovered(uploader, discovered));
        }
        int saved = rows.size();
        int skipped = req.chunks().size() - saved;
        log.info("Xarita: {} chunk yozildi, {} eskiroq ({})", saved, skipped, uploader.getUsername());
        return new MapIngestResultDto(saved, skipped);
    }

    private static void checkCapturedAt(Instant at, Instant now) {
        if (at.isAfter(now.plus(MarketService.MAX_CLOCK_SKEW)) || at.isBefore(MarketService.MIN_CAPTURED_AT)) {
            throw new IllegalArgumentException("capturedAt is out of range");
        }
    }

    /** Bazadagi chunk: birlashtirish uchun kerakli qismi. */
    record Stored(byte[] terrain, byte[] visible, Instant capturedAt, Long uploadedBy) {
    }

    private static long key(int x, int y) {
        return ((long) x << 32) | (y & 0xFFFFFFFFL);
    }

    /**
     * Shu chunk'larning bazadagi holati, qatorlar qulflanadi — bir vaqtda kelgan ikkinchi recorder
     * birlashtirilgan natijani o'qiydi, ustidan yozib yubormaydi.
     */
    private Map<Long, Stored> lockStored(List<MapChunksIngestRequest.Chunk> chunks) {
        String values = chunks.stream().map(c -> "(?, ?)").collect(Collectors.joining(", "));
        Object[] args = new Object[chunks.size() * 2];
        for (int i = 0; i < chunks.size(); i++) {
            args[2 * i] = chunks.get(i).x();
            args[2 * i + 1] = chunks.get(i).y();
        }
        Map<Long, Stored> out = new HashMap<>();
        jdbc.query("SELECT cx, cy, terrain, visible, captured_at, uploaded_by FROM game_map_chunks "
                        + "WHERE (cx, cy) IN (" + values + ") FOR UPDATE",
                (RowCallbackHandler) rs -> {
                    long by = rs.getLong(6);
                    out.put(key(rs.getInt(1), rs.getInt(2)), new Stored(rs.getBytes(3), rs.getBytes(4),
                            rs.getTimestamp(5).toInstant(), rs.wasNull() ? null : by));
                },
                args);
        return out;
    }

    /**
     * Ikki holatning bitta qatlamini birlashtiradi: {@code base} hujayralari ustun, faqat {@code base}
     * ko'rmagan ({@value #DARKNESS}), {@code other} esa ko'rgan hujayraga {@code other}niki qo'yiladi.
     * Bo'sh hujayra ham ko'rilgan hisoblanadi — aks holda qazib olingan jins xaritada qolib ketadi.
     */
    static byte[] merge(byte[] baseVisible, byte[] otherVisible, byte[] base, byte[] other) {
        byte[] out = base.clone();
        for (int i = 0; i < CELLS; i++) {
            if (baseVisible[i] == DARKNESS && otherVisible[i] != DARKNESS) {
                out[i] = other[i];
            }
        }
        return out;
    }

    /** {@code visible}da jins turgan, lekin eskiroq {@code older} holatda bo'sh bo'lgan hujayralar — bo'sh. */
    static byte[] dug(byte[] visible, byte[] older) {
        byte[] out = visible.clone();
        for (int i = 0; i < CELLS; i++) {
            if (older[i] == EMPTY && isRock(out[i])) {
                out[i] = EMPTY;
            }
        }
        return out;
    }

    private static boolean isRock(int code) {
        return code >= ROCK_FIRST && code <= ROCK_LAST;
    }

    public MapOverviewDto overview() {
        List<int[]> chunks = jdbc.query(
                "SELECT cx, cy, dominant, explored, rocks FROM game_map_chunks ORDER BY cy, cx",
                (rs, i) -> new int[]{rs.getInt(1), rs.getInt(2), rs.getInt(3), rs.getInt(4), rs.getInt(5)});
        Timestamp updated = jdbc.queryForObject("SELECT max(updated_at) FROM game_map_chunks", Timestamp.class);
        return new MapOverviewDto(CHUNK_SIZE, updated == null ? null : updated.toInstant(), chunks);
    }

    public List<MapChunkDto> chunks(int x0, int y0, int x1, int y1) {
        checkArea(x0, y0, x1, y1);
        return jdbc.query("""
                        SELECT cx, cy, terrain, visible, captured_at FROM game_map_chunks
                        WHERE cx BETWEEN ? AND ? AND cy BETWEEN ? AND ?""",
                GameMapService::chunkRow, x0, x1, y0, y1);
    }

    /** Hududdagi chunk'lar {@code at} paytidagi holatida (har biri uchun shu paytgacha oxirgi versiya). */
    public List<MapChunkDto> chunksAt(int x0, int y0, int x1, int y1, Instant at) {
        checkArea(x0, y0, x1, y1);
        return jdbc.query("""
                        SELECT DISTINCT ON (cx, cy) cx, cy, terrain, visible, captured_at
                          FROM game_map_chunk_versions
                         WHERE cx BETWEEN ? AND ? AND cy BETWEEN ? AND ? AND captured_at <= ?
                         ORDER BY cx, cy, captured_at DESC""",
                GameMapService::chunkRow, x0, x1, y0, y1, Timestamp.from(at));
    }

    private static void checkArea(int x0, int y0, int x1, int y1) {
        if (x1 < x0 || y1 < y0) {
            throw new IllegalArgumentException("Empty area");
        }
        if ((long) (x1 - x0 + 1) * (y1 - y0 + 1) > MAX_AREA) {
            throw new IllegalArgumentException("Area is too large (max " + MAX_AREA + " chunks)");
        }
    }

    private static MapChunkDto chunkRow(ResultSet rs, int i) throws SQLException {
        return new MapChunkDto(rs.getInt(1), rs.getInt(2), rs.getBytes(3), rs.getBytes(4),
                rs.getTimestamp(5).toInstant());
    }

    /**
     * So'nggi {@code hours} soatdagi xarita tarixi: davr boshidagi holat va o'zgarishlar (ixcham
     * massivlar, {@link MapHistoryDto}). Hujayralar bu yerda yo'q — ular {@link #chunksAt} bilan.
     */
    @Transactional(readOnly = true)
    public MapHistoryDto history(int hours) {
        if (hours < 1 || hours > MAX_HISTORY_HOURS) {
            throw new IllegalArgumentException("hours must be 1.." + MAX_HISTORY_HOURS);
        }
        Instant to = Instant.now();
        Instant from = to.minus(Duration.ofHours(hours));
        List<long[]> changes = new ArrayList<>(jdbc.query("""
                        SELECT captured_at, cx, cy, dominant, explored, rocks FROM game_map_chunk_versions
                         WHERE captured_at > ?
                         ORDER BY captured_at DESC, cy DESC, cx DESC
                         LIMIT ?""",
                GameMapService::versionRow, Timestamp.from(from), MAX_HISTORY_CHANGES + 1));
        boolean truncated = changes.size() > MAX_HISTORY_CHANGES;
        if (truncated) {
            // eng yangilari qoladi; davr boshi — eng eski qolgan o'zgarish (u boshlang'ich holatga o'tadi)
            long start = changes.get(MAX_HISTORY_CHANGES - 1)[0];
            from = Instant.ofEpochMilli(start);
            changes.removeIf(c -> c[0] <= start);
        }
        Collections.reverse(changes);
        List<long[]> base = jdbc.query("""
                        SELECT DISTINCT ON (cx, cy) captured_at, cx, cy, dominant, explored, rocks
                          FROM game_map_chunk_versions
                         WHERE captured_at <= ?
                         ORDER BY cx, cy, captured_at DESC""",
                GameMapService::versionRow, Timestamp.from(from));
        Timestamp first = jdbc.queryForObject(
                "SELECT min(captured_at) FROM game_map_chunk_versions WHERE captured_at > ?", Timestamp.class,
                Timestamp.from(HISTORY_SEED));
        return new MapHistoryDto(first == null ? to : first.toInstant(), from, to, truncated, base, changes);
    }

    private static long[] versionRow(ResultSet rs, int i) throws SQLException {
        return new long[]{rs.getTimestamp(1).getTime(), rs.getInt(2), rs.getInt(3), rs.getInt(4), rs.getInt(5),
                rs.getInt(6)};
    }

    /**
     * Tarixni siyraklashtirish: {@link #HISTORY_FULL}dan eski versiyalardan chunk uchun soatiga oxirgisi,
     * {@link #HISTORY_RETENTION}dan eskilaridan esa faqat o'sha chegaradagi holat (oxirgisi) qoladi —
     * eski davrni ko'rganda chunk yo'qolib qolmasin.
     */
    void thinHistory(Instant now) {
        int hourly = jdbc.update("""
                DELETE FROM game_map_chunk_versions v
                 USING (SELECT cx, cy, captured_at,
                               row_number() OVER (PARTITION BY cx, cy, date_trunc('hour', captured_at)
                                                  ORDER BY captured_at DESC) AS rn
                          FROM game_map_chunk_versions
                         WHERE captured_at < ?) d
                 WHERE v.cx = d.cx AND v.cy = d.cy AND v.captured_at = d.captured_at AND d.rn > 1""",
                Timestamp.from(now.minus(HISTORY_FULL)));
        Timestamp cutoff = Timestamp.from(now.minus(HISTORY_RETENTION));
        int expired = jdbc.update("""
                DELETE FROM game_map_chunk_versions v
                 WHERE v.captured_at < ?
                   AND EXISTS (SELECT 1 FROM game_map_chunk_versions n
                                WHERE n.cx = v.cx AND n.cy = v.cy
                                  AND n.captured_at > v.captured_at AND n.captured_at < ?)""",
                cutoff, cutoff);
        if (hourly + expired > 0) {
            log.info("Xarita tarixi siyraklashtirildi: {} soatlik, {} eskirgan versiya o'chirildi", hourly, expired);
        }
    }

    /** Hujayrada hozir turgan narsa ({@link #EMPTY} — bo'sh); qorong'i joyda — orqa qatlam. */
    static int standing(byte[] terrain, byte[] visible, int i) {
        int v = visible[i] & 0xFF;
        return v == DARKNESS ? terrain[i] & 0xFF : v;
    }

    /**
     * Chunk'da turgan jinslardan eng ko'pi. Jins qolmagan bo'lsa — bo'sh hujayralar tubidagi eng ko'p
     * jins, u ham bo'lmasa — eng ko'p qiymat (masalan fazo).
     */
    static int dominant(byte[] terrain, byte[] visible) {
        int[] standing = new int[256];
        int[] known = new int[256];
        for (int i = 0; i < CELLS; i++) {
            int v = standing(terrain, visible, i);
            standing[v]++;
            known[v == EMPTY ? terrain[i] & 0xFF : v]++;
        }
        int best = mostCommon(standing, ROCK_FIRST, ROCK_LAST);
        if (best < 0) {
            best = mostCommon(known, ROCK_FIRST, ROCK_LAST);
        }
        return best < 0 ? mostCommon(known, 0, 255) : best;
    }

    private static int mostCommon(int[] count, int first, int last) {
        int best = -1;
        for (int v = first; v <= last; v++) {
            if (count[v] > 0 && (best < 0 || count[v] > count[best])) {
                best = v;
            }
        }
        return best;
    }

    /** Chunk'da turgan jinslar/qurilmalar: bit {@code kod - MASK_FIRST}. */
    static int rocks(byte[] terrain, byte[] visible) {
        int mask = 0;
        for (int i = 0; i < CELLS; i++) {
            int v = standing(terrain, visible, i);
            if (v >= MASK_FIRST && v <= MASK_LAST) {
                mask |= 1 << (v - MASK_FIRST);
            }
        }
        return mask;
    }

    /** Fazo bo'lmagan hujayralardan bo'shlari (qazilgan tunnel, g'or) ulushi, % — {@code explored} ustuni. */
    static int hollow(byte[] terrain, byte[] visible) {
        int land = 0;
        int empty = 0;
        for (int i = 0; i < CELLS; i++) {
            int v = standing(terrain, visible, i);
            if (v == SPACE || (v == EMPTY && (terrain[i] & 0xFF) == SPACE)) {
                continue;
            }
            land++;
            if (v == EMPTY) {
                empty++;
            }
        }
        return land == 0 ? 0 : Math.round(empty * 100f / land);
    }

    /** Hujayralardan hisoblanadigan ustunlar: {@code dominant, explored, rocks}. */
    public static int[] summary(byte[] terrain, byte[] visible) {
        return new int[]{dominant(terrain, visible), hollow(terrain, visible), rocks(terrain, visible)};
    }
}
