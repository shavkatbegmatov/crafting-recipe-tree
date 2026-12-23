package com.crafttree.service;

import com.crafttree.service.MapTiling.Block;
import com.crafttree.service.MapTiling.Cells;
import com.crafttree.service.MapTiling.Shape;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/** {@link MapTiling}: frontend {@code mapTiling.golden.test.ts} dagi soxta xaritada aynan o'sha natija. */
class MapTilingTest {

    private static final int SIDE = 256;
    private static final int ROCK = 25;

    private static Cells cells() {
        int[] map = new int[SIDE * SIDE];
        long seed = 20261224;
        for (int i = 0; i < map.length; i++) {
            seed = (seed * 1103515245L + 12345L) & 0x7fffffffL;
            map[i] = (seed >> 16) % 100 < 6 ? 1 : ROCK;
        }
        return (x, y) -> x < 0 || y < 0 || x >= SIDE || y >= SIDE ? -1 : map[y * SIDE + x];
    }

    private static List<Block> find(Cells cells, Shape shape) {
        List<Block> out = new ArrayList<>();
        for (int y = 0; y < SIDE; y++) {
            for (int x = 0; x < SIDE; x++) {
                Block b = MapTiling.blockAt(cells, x, y, ROCK, shape);
                if (b != null) {
                    out.add(b);
                }
            }
        }
        return out;
    }

    @Test
    void sameAsFrontend() {
        Map<Shape, long[]> golden = Map.of(Shape.S4X3, new long[]{302, 81_003}, Shape.S3X2, new long[]{3735, 517_195},
                Shape.S2X2, new long[]{3429, 229_927}, Shape.S2X1, new long[]{9024, 103_881});
        Cells cells = cells();
        golden.forEach((shape, expected) -> {
            List<Block> blocks = find(cells, shape);
            long sum = 0;
            for (Block b : blocks) {
                sum = (sum + b.x() * 31L + b.y() * 1009L + b.w() * 7L + b.h() * 13L) % 1_000_003;
            }
            assertThat(new long[]{blocks.size(), sum}).as(shape.code).isEqualTo(expected);
        });
    }

    @Test
    void sameTableAsFrontend() throws IOException {
        Path ts = Path.of("../frontend/src/utils/mapTilingData.ts");
        assumeTrue(Files.exists(ts), "frontend manbasi yo'q");
        try (var in = MapTiling.class.getResourceAsStream("/map/tiling.b64")) {
            assertThat(Files.readString(ts)).contains("'" + new String(in.readAllBytes(), StandardCharsets.US_ASCII).trim() + "'");
        }
    }

    @Test
    void rocksWithoutOreHaveNoBlocks() {
        assertThat(MapTiling.shapes(25)).hasSize(4);
        assertThat(MapTiling.shapes(28)).containsExactlyInAnyOrder(Shape.S4X3, Shape.S3X2);
        assertThat(MapTiling.shapes(17)).isEmpty();
    }
}
