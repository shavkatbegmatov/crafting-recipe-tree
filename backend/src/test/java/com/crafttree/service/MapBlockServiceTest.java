package com.crafttree.service;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;

import java.sql.ResultSet;
import java.sql.Timestamp;
import java.util.Arrays;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** {@link MapBlockService}: chunk chegarasidan o'tadigan bloklar, tartib va noto'g'ri so'rovlar. */
class MapBlockServiceTest {

    final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    final MapBlockService service = new MapBlockService(jdbc);

    /** 4 × 4 chunk'lik (128 × 128 hujayra) to'liq silikat; {@code emptyX, emptyY} hujayrasi qazib olingan. */
    private void silicate(int emptyX, int emptyY) {
        doAnswer(inv -> {
            RowCallbackHandler h = inv.getArgument(1);
            for (int cy = 0; cy < 4; cy++) {
                for (int cx = 0; cx < 4; cx++) {
                    byte[] visible = new byte[1024];
                    Arrays.fill(visible, (byte) 25);
                    if (emptyX >> 5 == cx && emptyY >> 5 == cy) {
                        visible[(emptyY & 31) * 32 + (emptyX & 31)] = 1;
                    }
                    ResultSet rs = mock(ResultSet.class);
                    when(rs.getInt(1)).thenReturn(cx);
                    when(rs.getInt(2)).thenReturn(cy);
                    when(rs.getBytes(3)).thenReturn(visible);
                    when(rs.getTimestamp(4)).thenReturn(new Timestamp(1000L * (cy * 4 + cx)));
                    h.processRow(rs);
                }
            }
            return null;
        }).when(jdbc).query(anyString(), any(RowCallbackHandler.class), any(Object[].class));
    }

    @Test
    void findsWholeBlocksNearestFirst() {
        silicate(-1, -1);
        var res = service.find(25, "4x3", 64, 64, null);
        assertThat(res.total()).isEqualTo(res.blocks().size()).isBetween(140, 165);
        double last = 0;
        boolean crossesChunk = false;
        for (long[] b : res.blocks()) {
            double d = Math.hypot(b[0] + b[2] / 2.0 - 64, b[1] + b[3] / 2.0 - 64);
            assertThat(d).isGreaterThanOrEqualTo(last);
            last = d;
            assertThat(b[2] * b[3]).isEqualTo(12);
            assertThat(b[4]).isEqualTo(1000 * ((b[1] >> 5) * 4 + (b[0] >> 5)));
            crossesChunk |= b[0] >> 5 != (b[0] + b[2] - 1) >> 5;
        }
        assertThat(crossesChunk).isTrue();

        // bitta hujayrasi qazilgan blok endi butun emas
        long[] first = res.blocks().get(0);
        silicate((int) first[0], (int) first[1]);
        var after = service.find(25, "4x3", 64, 64, null);
        assertThat(after.total()).isEqualTo(res.total() - 1);
        assertThat(after.blocks()).noneMatch(b -> b[0] == first[0] && b[1] == first[1]);
    }

    @Test
    void limitsResponse() {
        silicate(-1, -1);
        var res = service.find(25, "3x2", 0, 0, null);
        assertThat(res.total()).isGreaterThan(MapBlockService.MAX_BLOCKS);
        assertThat(res.blocks()).hasSize(MapBlockService.MAX_BLOCKS);
    }

    @Test
    void rejectsImpossibleBlocks() {
        assertThatThrownBy(() -> service.find(28, "2x2", 0, 0, null)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.find(25, "2x1", 0, 0, null)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.find(17, "4x3", 0, 0, null)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.find(25, "5x5", 0, 0, null)).isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(jdbc);
    }
}
