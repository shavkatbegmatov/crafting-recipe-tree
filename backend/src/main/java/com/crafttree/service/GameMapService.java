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
 * Hujayra qiymatlari o'yindagi {@code Cell} enum kodlari. {@code terrain} — tog' jinsi (o'yin uni
 * tuman ostidagi joylar uchun ham yuboradi), {@code visible} — o'yinchi ko'rgan qatlam:
 * {@value #UNEXPLORED} = hali ochilmagan, {@value #HIDDEN_EMPTY} = bo'sh fazo. Fazo
 * {@code terrain}da {@value #SPACE} (BackBurning). Ochilgan hujayrada {@code visible} aniqroq
 * (o'yinchi ko'rgan haqiqiy qiymat), ochilmaganida — {@code terrain}.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GameMapService {

    static final int UNEXPLORED = 1;
    static final int HIDDEN_EMPTY = 7;
    static final int SPACE = 11;
    /** Tog' jinslari oralig'i (TectonicMass..ReactiveSulfide) — umumiy ko'rinishda ustun qo'yiladi. */
    static final int ROCK_FIRST = 14;
    static final int ROCK_LAST = 30;
    /** {@code rocks} bit maskasi: bit {@code kod - MASK_FIRST}, kodlar 14..44 (TectonicMass..Protofluid). */
    static final int MASK_FIRST = 14;
    static final int MASK_LAST = 44;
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
        if (req.capturedAt().isAfter(now.plus(MarketService.MAX_CLOCK_SKEW))
                || req.capturedAt().isBefore(MarketService.MIN_CAPTURED_AT)) {
            throw new IllegalArgumentException("capturedAt is out of range");
        }
        Set<Long> seen = new HashSet<>();
        for (MapChunksIngestRequest.Chunk c : req.chunks()) {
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
            Instant at = req.capturedAt();
            Long by = uploader.getId();
            if (old == null) {
                discovered.add(new MapDepositAlertService.ChunkSummary(c.x(), c.y(), terrain, visible));
            } else {
                // Xaritani bir nechta o'yinchi yuboradi, har birining "visible" qatlami o'z tumani bilan:
                // yangisi asos bo'ladi, lekin u ko'rmagan hujayraga boshqasi ko'rgani qoladi —
                // ochilgan joy "ochilmagan"ga qaytmaydi. Eskirgan holat faqat yangi hujayra qo'shsa yoziladi.
                boolean newer = !at.isBefore(old.capturedAt());
                visible = merge(newer ? visible : old.visible(), newer ? old.visible() : visible);
                if (!newer) {
                    if (Arrays.equals(visible, old.visible())) {
                        continue;
                    }
                    terrain = old.terrain();
                    at = old.capturedAt();
                    by = old.uploadedBy();
                }
            }
            int dominant = dominant(terrain, visible);
            int explored = explored(terrain, visible);
            int rocks = rocks(terrain, visible);
            rows.add(new Object[]{c.x(), c.y(), terrain, visible, dominant, explored, rocks, Timestamp.from(at), by});
            // Tarixga faqat mazmuni o'zgargan holat yoziladi (vaqti bir xil bo'lsa — o'sha versiya yangilanadi)
            if (old == null || !Arrays.equals(terrain, old.terrain()) || !Arrays.equals(visible, old.visible())) {
                versions.add(new Object[]{c.x(), c.y(), Timestamp.from(at), terrain, visible, dominant, explored,
                        rocks, by});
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
     * Ikki "visible" qatlamini birlashtiradi: {@code base} hujayralari ustun, faqat {@code base}
     * ko'rmagan ({@value #UNEXPLORED}/{@value #HIDDEN_EMPTY}) hujayraga {@code other} ko'rgani qo'yiladi.
     */
    static byte[] merge(byte[] base, byte[] other) {
        byte[] out = base.clone();
        for (int i = 0; i < out.length && i < other.length; i++) {
            if (!seen(out[i]) && seen(other[i])) {
                out[i] = other[i];
            }
        }
        return out;
    }

    private static boolean seen(byte cell) {
        int v = cell & 0xFF;
        return v != UNEXPLORED && v != HIDDEN_EMPTY;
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

    /** Hujayraning eng aniq ma'lum qiymati: ochilgan bo'lsa o'yinchi ko'rgani, aks holda {@code terrain}. */
    static int known(byte[] terrain, byte[] visible, int i) {
        int v = visible[i] & 0xFF;
        return v == UNEXPLORED || v == HIDDEN_EMPTY ? terrain[i] & 0xFF : v;
    }

    /** Eng ko'p uchraydigan tog' jinsi; jins bo'lmasa — eng ko'p qiymat (masalan fazo). */
    static int dominant(byte[] terrain, byte[] visible) {
        int[] count = new int[256];
        for (int i = 0; i < CELLS; i++) {
            count[known(terrain, visible, i)]++;
        }
        int best = -1;
        for (int v = ROCK_FIRST; v <= ROCK_LAST; v++) {
            if (count[v] > 0 && (best < 0 || count[v] > count[best])) {
                best = v;
            }
        }
        if (best >= 0) {
            return best;
        }
        best = 0;
        for (int v = 1; v < 256; v++) {
            if (count[v] > count[best]) {
                best = v;
            }
        }
        return best;
    }

    /** Chunk'da uchraydigan jinslar/qurilmalar: bit {@code kod - MASK_FIRST}. */
    static int rocks(byte[] terrain, byte[] visible) {
        int mask = 0;
        for (int i = 0; i < CELLS; i++) {
            int v = known(terrain, visible, i);
            if (v >= MASK_FIRST && v <= MASK_LAST) {
                mask |= 1 << (v - MASK_FIRST);
            }
        }
        return mask;
    }

    /** Fazo bo'lmagan hujayralardan o'yinchi ochganlari ulushi, %. */
    static int explored(byte[] terrain, byte[] visible) {
        int land = 0;
        int open = 0;
        for (int i = 0; i < CELLS; i++) {
            if ((terrain[i] & 0xFF) == SPACE) {
                continue;
            }
            land++;
            int v = visible[i] & 0xFF;
            if (v != UNEXPLORED && v != HIDDEN_EMPTY) {
                open++;
            }
        }
        return land == 0 ? 0 : Math.round(open * 100f / land);
    }
}
