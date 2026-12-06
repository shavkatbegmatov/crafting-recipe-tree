package com.crafttree.service;

import com.crafttree.dto.MapChunkDto;
import com.crafttree.dto.MapChunksIngestRequest;
import com.crafttree.dto.MapIngestResultDto;
import com.crafttree.dto.MapOverviewDto;
import com.crafttree.entity.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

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

    private final JdbcTemplate jdbc;

    @Transactional
    public MapIngestResultDto ingest(User uploader, MapChunksIngestRequest req) {
        Instant now = Instant.now();
        if (req.capturedAt().isAfter(now.plus(MarketService.MAX_CLOCK_SKEW))
                || req.capturedAt().isBefore(MarketService.MIN_CAPTURED_AT)) {
            throw new IllegalArgumentException("capturedAt is out of range");
        }
        Set<Long> seen = new HashSet<>();
        Timestamp at = Timestamp.from(req.capturedAt());
        List<Object[]> rows = new ArrayList<>(req.chunks().size());
        for (MapChunksIngestRequest.Chunk c : req.chunks()) {
            if (!seen.add(((long) c.x() << 32) | c.y())) {
                throw new IllegalArgumentException("Duplicate chunk: " + c.x() + "," + c.y());
            }
            rows.add(new Object[]{c.x(), c.y(), c.terrain(), c.visible(), dominant(c.terrain(), c.visible()),
                    explored(c.terrain(), c.visible()), rocks(c.terrain(), c.visible()), at, uploader.getId()});
        }
        // Recorder eski holatni qayta yuborsa (uzilishdan keyin) — yangisini bosib ketmasin.
        int[] res = jdbc.batchUpdate("""
                INSERT INTO game_map_chunks (cx, cy, terrain, visible, dominant, explored, rocks, captured_at,
                    uploaded_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (cx, cy) DO UPDATE SET terrain = EXCLUDED.terrain, visible = EXCLUDED.visible,
                    dominant = EXCLUDED.dominant, explored = EXCLUDED.explored, rocks = EXCLUDED.rocks,
                    captured_at = EXCLUDED.captured_at,
                    uploaded_by = EXCLUDED.uploaded_by, updated_at = now()
                WHERE game_map_chunks.captured_at <= EXCLUDED.captured_at""", rows);
        int saved = 0;
        for (int r : res) {
            if (r != 0) {
                saved++;   // JDBC drayveri ba'zan SUCCESS_NO_INFO (-2) qaytaradi
            }
        }
        log.info("Xarita: {} chunk yozildi, {} eskiroq ({})", saved, rows.size() - saved, uploader.getUsername());
        return new MapIngestResultDto(saved, rows.size() - saved);
    }

    public MapOverviewDto overview() {
        List<int[]> chunks = jdbc.query(
                "SELECT cx, cy, dominant, explored, rocks FROM game_map_chunks ORDER BY cy, cx",
                (rs, i) -> new int[]{rs.getInt(1), rs.getInt(2), rs.getInt(3), rs.getInt(4), rs.getInt(5)});
        Timestamp updated = jdbc.queryForObject("SELECT max(updated_at) FROM game_map_chunks", Timestamp.class);
        return new MapOverviewDto(CHUNK_SIZE, updated == null ? null : updated.toInstant(), chunks);
    }

    public List<MapChunkDto> chunks(int x0, int y0, int x1, int y1) {
        if (x1 < x0 || y1 < y0) {
            throw new IllegalArgumentException("Empty area");
        }
        if ((long) (x1 - x0 + 1) * (y1 - y0 + 1) > MAX_AREA) {
            throw new IllegalArgumentException("Area is too large (max " + MAX_AREA + " chunks)");
        }
        return jdbc.query("""
                        SELECT cx, cy, terrain, visible, captured_at FROM game_map_chunks
                        WHERE cx BETWEEN ? AND ? AND cy BETWEEN ? AND ?""",
                (rs, i) -> new MapChunkDto(rs.getInt(1), rs.getInt(2), rs.getBytes(3), rs.getBytes(4),
                        rs.getTimestamp(5).toInstant()),
                x0, x1, y0, y1);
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
