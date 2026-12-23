package com.crafttree.service;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/**
 * O'yindagi jins bloklari (2×1 … 4×3) — frontend {@code utils/mapTiling.ts} bilan bir xil. Bloklar joyi
 * oldindan belgilangan: 128 × 128 hujayrali takrorlanuvchi namuna ({@code map/tiling.b64}, tuzilishi —
 * {@code mapTilingData.ts} izohida). Blok faqat hamma hujayrasida shu jins turgan bo'lsa butun; hujayra
 * uni qoplaydigan eng katta butun blokka kiradi.
 */
final class MapTiling {

    /** Tartibi muhim: o'yin kattasidan boshlab tekshiradi, ma'lumot ham shu tartibda. */
    enum Shape {
        S4X3("4x3", 4, 3), S3X2("3x2", 3, 2), S2X2("2x2", 2, 2), S2X1("2x1", 2, 1);

        final String code;
        final int longSide;
        final int shortSide;

        Shape(String code, int longSide, int shortSide) {
            this.code = code;
            this.longSide = longSide;
            this.shortSide = shortSide;
        }

        static Shape of(String code) {
            return Arrays.stream(values()).filter(s -> s.code.equals(code)).findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("Unknown block shape: " + code));
        }
    }

    /** Blok: boshi (yuqori-chap hujayra, dunyo koordinatasi) va o'lchami. */
    record Block(int x, int y, int w, int h) {
    }

    /** Hujayrada hozir turgan narsa (old qatlam) kodi; noma'lum bo'lsa — manfiy. */
    @FunctionalInterface
    interface Cells {
        int at(int x, int y);
    }

    private static final int PERIOD = 128;
    private static final int AREA = PERIOD * PERIOD;
    private static final Set<Shape> ALL = EnumSet.allOf(Shape.class);
    private static final Set<Shape> LARGE = EnumSet.of(Shape.S4X3, Shape.S3X2);
    /** Jins → unda uchraydigan bloklar (o'yin qoidalaridagi {@code lootByShape}). */
    private static final Map<Integer, Set<Shape>> ROCK_SHAPES = Map.of(
            21, ALL, 22, ALL, 23, ALL, 24, ALL, 25, ALL, 29, ALL, 27, LARGE, 28, LARGE);

    /** Hujayra → uni qoplaydigan blok (0 — yo'q): {@code 1 + dx + dy·4 + w·16 + h·128}. */
    private static final Map<Shape, short[]> LUTS = load();

    private MapTiling() {
    }

    /** Jinsda uchraydigan bloklar; ruda chiqmaydigan jinsda — bo'sh. */
    static Set<Shape> shapes(int rock) {
        return ROCK_SHAPES.getOrDefault(rock, Set.of());
    }

    /**
     * {@code (x, y)} — shu shakldagi {@code rock} blokining boshi bo'lsa va blok butun bo'lsa — o'zi, aks holda
     * {@code null}. Hamma hujayrasini kattaroq butun bloklar qoplagan bo'lsa ham {@code null}.
     */
    static Block blockAt(Cells cells, int x, int y, int rock, Shape shape) {
        int v = LUTS.get(shape)[(y & 127) * PERIOD + (x & 127)];
        if ((v & 15) != 1) {
            return null;
        }
        Block b = new Block(x, y, (v >> 4) & 7, v >> 7);
        if (!filled(cells, b, rock)) {
            return null;
        }
        for (int dy = 0; dy < b.h; dy++) {
            for (int dx = 0; dx < b.w; dx++) {
                if (!coveredByLarger(cells, x + dx, y + dy, rock, shape)) {
                    return b;
                }
            }
        }
        return null;
    }

    private static boolean coveredByLarger(Cells cells, int x, int y, int rock, Shape shape) {
        for (Shape s : Shape.values()) {
            if (s == shape) {
                return false;
            }
            if (!shapes(rock).contains(s)) {
                continue;
            }
            int v = LUTS.get(s)[(y & 127) * PERIOD + (x & 127)];
            if (v != 0) {
                int offset = (v & 15) - 1;
                if (filled(cells, new Block(x - (offset & 3), y - (offset >> 2), (v >> 4) & 7, v >> 7), rock)) {
                    return true;
                }
            }
        }
        return false;
    }

    private static boolean filled(Cells cells, Block b, int rock) {
        for (int dy = 0; dy < b.h; dy++) {
            for (int dx = 0; dx < b.w; dx++) {
                if (cells.at(b.x + dx, b.y + dy) != rock) {
                    return false;
                }
            }
        }
        return true;
    }

    private static Map<Shape, short[]> load() {
        byte[] data;
        try (InputStream in = MapTiling.class.getResourceAsStream("/map/tiling.b64")) {
            if (in == null) {
                throw new IllegalStateException("map/tiling.b64 is missing");
            }
            data = Base64.getDecoder().decode(new String(in.readAllBytes(), StandardCharsets.US_ASCII).trim());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        Map<Shape, short[]> out = new EnumMap<>(Shape.class);
        int at = 0;
        for (Shape s : Shape.values()) {
            boolean square = s.longSide == s.shortSide;
            short[] lut = new short[AREA];
            int orient = at + AREA / 8;
            int n = 0;
            for (int i = 0; i < AREA; i++) {
                if (!bit(data, at, i)) {
                    continue;
                }
                boolean wide = square || bit(data, orient, n);
                n++;
                int w = wide ? s.longSide : s.shortSide;
                int h = wide ? s.shortSide : s.longSide;
                for (int dy = 0; dy < h; dy++) {
                    for (int dx = 0; dx < w; dx++) {
                        int x = ((i & 127) + dx) % PERIOD;
                        int y = ((i >> 7) + dy) % PERIOD;
                        lut[y * PERIOD + x] = (short) (1 + dx + dy * 4 + w * 16 + h * 128);
                    }
                }
            }
            at = orient + (square ? 0 : (n + 7) / 8);
            out.put(s, lut);
        }
        return out;
    }

    private static boolean bit(byte[] data, int at, int i) {
        return ((data[at + (i >> 3)] >> (i & 7)) & 1) == 1;
    }
}
