package com.crafttree.service;

import com.crafttree.dto.MapBlocksDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static com.crafttree.dto.MapChunksIngestRequest.CHUNK_SIZE;

/**
 * Aniq ruda bloklarini xaritadan topish: eng qimmat rudalar (Родий, Циркон, Инертные газы, …) faqat 4×3
 * bloklardan chiqadi va butun xaritada sanoqli. Har so'rovda shu jins turgan chunk'larning old qatlami
 * o'qiladi (ko'pi bilan bir necha MB) — alohida indeks saqlanmaydi, xarita doim o'zgarib turadi.
 */
@Service
@RequiredArgsConstructor
public class MapBlockService {

    /** Javobdagi bloklar chegarasi — eng yaqinlari. */
    static final int MAX_BLOCKS = 400;

    private final JdbcTemplate jdbc;

    /** Hudud chegarasi, chunk'larda (ikkala uchi ham kiradi). */
    public record Area(int x0, int y0, int x1, int y1) {
    }

    private record Chunk(int x, int y, byte[] visible, long capturedAt) {
    }

    /** {@code area} — {@code null} bo'lsa butun xarita; {@code x}, {@code y} — boshlang'ich hujayra. */
    @Transactional(readOnly = true)
    public MapBlocksDto find(int rock, String shapeCode, int x, int y, Area area) {
        MapTiling.Shape shape = MapTiling.Shape.of(shapeCode);
        // 2×1 dan faqat jinsning asosiy rudasi chiqadi — uni qidirish behuda, bloklari esa yuz minglab
        if (shape == MapTiling.Shape.S2X1 || !MapTiling.shapes(rock).contains(shape)) {
            throw new IllegalArgumentException("Rock " + rock + " has no " + shapeCode + " ore blocks");
        }
        Area a = area == null ? new Area(0, 0, 0xFFFF, 0xFFFF) : area;
        Map<Long, Chunk> chunks = new HashMap<>();
        jdbc.query("""
                        SELECT cx, cy, visible, captured_at FROM game_map_chunks
                        WHERE rocks & ? <> 0 AND cx BETWEEN ? AND ? AND cy BETWEEN ? AND ?""",
                (RowCallbackHandler) rs -> {
                    Chunk c = new Chunk(rs.getInt(1), rs.getInt(2), rs.getBytes(3), rs.getTimestamp(4).getTime());
                    chunks.put(key(c.x, c.y), c);
                },
                1 << (rock - GameMapService.MASK_FIRST), a.x0, a.x1, a.y0, a.y1);

        MapTiling.Cells cells = (cx, cy) -> {
            Chunk c = chunks.get(key(cx >> 5, cy >> 5));
            return c == null ? -1 : c.visible[(cy & 31) * CHUNK_SIZE + (cx & 31)];
        };
        List<long[]> found = new ArrayList<>();
        for (Chunk c : chunks.values()) {
            for (int i = 0; i < c.visible.length; i++) {
                if (c.visible[i] != rock) {
                    continue;
                }
                MapTiling.Block b = MapTiling.blockAt(cells, c.x * CHUNK_SIZE + i % CHUNK_SIZE,
                        c.y * CHUNK_SIZE + i / CHUNK_SIZE, rock, shape);
                if (b != null) {
                    found.add(new long[]{b.x(), b.y(), b.w(), b.h(), c.capturedAt});
                }
            }
        }
        found.sort(Comparator.<long[]>comparingDouble(b -> distance(b, x, y))
                .thenComparingLong(b -> b[1]).thenComparingLong(b -> b[0]));
        return new MapBlocksDto(found.size(), List.copyOf(found.subList(0, Math.min(MAX_BLOCKS, found.size()))));
    }

    private static double distance(long[] b, int x, int y) {
        return Math.hypot(b[0] + b[2] / 2.0 - x, b[1] + b[3] / 2.0 - y);
    }

    private static long key(int x, int y) {
        return ((long) x << 32) | (y & 0xFFFFFFFFL);
    }
}
