package com.crafttree.service;

import com.crafttree.dto.MapChunksIngestRequest;
import com.crafttree.dto.MapChunksIngestRequest.Chunk;
import com.crafttree.dto.MapHistoryDto;
import com.crafttree.dto.MapIngestResultDto;
import com.crafttree.entity.User;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.RowMapper;

import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.*;

/** {@link GameMapService}: chunk'larni qabul qilish, umumiy ko'rinish hisobi va hudud chegarasi. */
@ExtendWith(MockitoExtension.class)
class GameMapServiceTest {

    @Mock
    JdbcTemplate jdbc;

    @Mock
    ApplicationEventPublisher events;

    @InjectMocks
    GameMapService service;

    final User uploader = User.builder().id(1L).username("admin").build();

    private static byte[] fill(int value) {
        byte[] b = new byte[MapChunksIngestRequest.CELLS];
        Arrays.fill(b, (byte) value);
        return b;
    }

    @Test
    @DisplayName("asosiy jins: fazo ko'p bo'lsa ham tog' jinsi tanlanadi; jins yo'q bo'lsa — fazo")
    void dominant() {
        byte[] hidden = fill(GameMapService.UNEXPLORED);
        byte[] t = fill(GameMapService.SPACE);
        Arrays.fill(t, 0, 300, (byte) 23);      // DenseOre
        Arrays.fill(t, 300, 400, (byte) 26);    // WaterIce
        assertThat(GameMapService.dominant(t, hidden)).isEqualTo(23);
        assertThat(GameMapService.dominant(fill(GameMapService.SPACE), hidden)).isEqualTo(GameMapService.SPACE);
        // ochilgan hujayrada o'yinchi ko'rgan qiymat ustun: 300 ta DenseOre aslida Regolith ekan
        byte[] v = fill(GameMapService.UNEXPLORED);
        Arrays.fill(v, 0, 300, (byte) 16);
        assertThat(GameMapService.dominant(t, v)).isEqualTo(16);
    }

    @Test
    @DisplayName("jinslar maskasi: bit (kod - 14), fazo va xizmat kodlari kirmaydi")
    void rocks() {
        byte[] t = fill(GameMapService.SPACE);
        t[0] = 23;                              // DenseOre (yashirin)
        t[1] = 26;                              // WaterIce, lekin o'yinchi uni CryoIce deb ko'rgan
        t[2] = 44;                              // Protofluid
        byte[] v = fill(GameMapService.UNEXPLORED);
        v[1] = 28;
        assertThat(GameMapService.rocks(t, v)).isEqualTo((1 << 9) | (1 << 14) | (1 << 30));
        assertThat(GameMapService.rocks(fill(GameMapService.SPACE), fill(GameMapService.UNEXPLORED))).isZero();
    }

    @Test
    @DisplayName("ochilgan ulush fazodan tashqari hujayralar bo'yicha hisoblanadi")
    void explored() {
        byte[] t = fill(GameMapService.SPACE);
        Arrays.fill(t, 0, 512, (byte) 16);      // yarmi — Regolith, yarmi — fazo
        byte[] v = fill(GameMapService.UNEXPLORED);
        Arrays.fill(v, 0, 256, (byte) 16);      // jinsning yarmi ochilgan
        Arrays.fill(v, 512, 1024, (byte) GameMapService.HIDDEN_EMPTY);
        assertThat(GameMapService.explored(t, v)).isEqualTo(50);
        assertThat(GameMapService.explored(fill(GameMapService.SPACE), v)).isZero();
    }

    /** Bazada turgan chunk: {@code jdbc.query(... FOR UPDATE)} shu qatorni beradi. */
    private void stored(int cx, int cy, byte[] terrain, byte[] visible, Instant at, Long by) {
        doAnswer(inv -> {
            RowCallbackHandler h = inv.getArgument(1);
            ResultSet rs = mock(ResultSet.class);
            when(rs.getInt(1)).thenReturn(cx);
            when(rs.getInt(2)).thenReturn(cy);
            when(rs.getBytes(3)).thenReturn(terrain);
            when(rs.getBytes(4)).thenReturn(visible);
            when(rs.getTimestamp(5)).thenReturn(Timestamp.from(at));
            when(rs.getLong(6)).thenReturn(by == null ? 0L : by);
            when(rs.wasNull()).thenReturn(by == null);
            h.processRow(rs);
            return null;
        }).when(jdbc).query(startsWith("SELECT cx, cy, terrain, visible"), any(RowCallbackHandler.class), any(Object[].class));
    }

    /** Birinchi {@code n} hujayrasi ochilgan (jins 16), qolgani ochilmagan "visible" qatlami. */
    private static byte[] opened(int from, int to) {
        byte[] v = fill(GameMapService.UNEXPLORED);
        Arrays.fill(v, from, to, (byte) 16);
        return v;
    }

    @SuppressWarnings("unchecked")
    private List<Object[]> written() {
        ArgumentCaptor<List<Object[]>> rows = ArgumentCaptor.forClass(List.class);
        verify(jdbc).batchUpdate(startsWith("INSERT INTO game_map_chunks"), rows.capture());
        return rows.getValue();
    }

    @Test
    @DisplayName("merge: asos ustun, faqat asos ko'rmagan hujayraga boshqasi ko'rgani qo'yiladi")
    void merge() {
        byte[] base = opened(0, 10);
        byte[] other = opened(5, 20);
        other[0] = 23;
        byte[] out = GameMapService.merge(base, other);
        assertThat(out[0]).isEqualTo((byte) 16);           // asosniki qoldi
        assertThat(out[15]).isEqualTo((byte) 16);          // boshqasidan qo'shildi
        assertThat(out[25]).isEqualTo((byte) GameMapService.UNEXPLORED);
        assertThat(base[15]).isEqualTo((byte) GameMapService.UNEXPLORED);   // asl massiv o'zgarmaydi
    }

    @Test
    @DisplayName("ingest: boshqa o'yinchining yangi chunki ochilgan joyni 'ochilmagan'ga qaytarmaydi")
    void ingestNewerKeepsExplored() {
        Instant old = Instant.now().minusSeconds(60);
        stored(164, 558, fill(16), opened(0, 100), old, 2L);
        var req = new MapChunksIngestRequest(Instant.now().minusSeconds(5), List.of(
                new Chunk(164, 558, fill(16), opened(0, 10))));

        assertThat(service.ingest(uploader, req)).isEqualTo(new MapIngestResultDto(1, 0));
        Object[] row = written().get(0);
        assertThat((byte[]) row[3]).isEqualTo(opened(0, 100));
        assertThat(((Timestamp) row[7]).toInstant()).isEqualTo(req.capturedAt());
        assertThat(row[8]).isEqualTo(1L);
    }

    @Test
    @DisplayName("ingest: eskirgan chunk faqat yangi hujayra qo'shsa yoziladi, vaqt va muallif o'zgarmaydi")
    void ingestOlderAddsCells() {
        Instant newer = Instant.now().minusSeconds(5);
        stored(164, 558, fill(16), opened(0, 100), newer, 2L);
        var req = new MapChunksIngestRequest(Instant.now().minusSeconds(60), List.of(
                new Chunk(164, 558, fill(16), opened(100, 200))));

        assertThat(service.ingest(uploader, req)).isEqualTo(new MapIngestResultDto(1, 0));
        Object[] row = written().get(0);
        assertThat((byte[]) row[3]).isEqualTo(opened(0, 200));
        assertThat(((Timestamp) row[7]).toInstant()).isEqualTo(newer);
        assertThat(row[8]).isEqualTo(2L);
    }

    @Test
    @DisplayName("ingest: hech narsa qo'shmaydigan eskirgan chunk o'tkazib yuboriladi")
    void ingestOlderNothingNew() {
        stored(164, 558, fill(16), opened(0, 100), Instant.now().minusSeconds(5), 2L);
        var req = new MapChunksIngestRequest(Instant.now().minusSeconds(60), List.of(
                new Chunk(164, 558, fill(16), opened(10, 50))));

        assertThat(service.ingest(uploader, req)).isEqualTo(new MapIngestResultDto(0, 1));
        verify(jdbc, never()).batchUpdate(anyString(), anyList());
    }

    @Test
    @DisplayName("ingest: yangi chunk'lar yoziladi")
    void ingest() {
        var req = new MapChunksIngestRequest(Instant.now().minusSeconds(5), List.of(
                new Chunk(164, 558, fill(16), fill(1)), new Chunk(165, 558, fill(23), fill(23))));

        MapIngestResultDto res = service.ingest(uploader, req);

        assertThat(res).isEqualTo(new MapIngestResultDto(2, 0));
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<Object[]>> rows = ArgumentCaptor.forClass(List.class);
        verify(jdbc).batchUpdate(startsWith("INSERT INTO game_map_chunks"), rows.capture());
        Object[] second = rows.getValue().get(1);
        assertThat(second[0]).isEqualTo(165);
        assertThat(second[4]).isEqualTo(23);    // dominant
        assertThat(second[5]).isEqualTo(100);   // hammasi ochilgan
        assertThat(second[6]).isEqualTo(1 << 9);
        assertThat(second[8]).isEqualTo(1L);
    }

    @Test
    @DisplayName("ingest: takror chunk va kelajakdagi vaqt rad etiladi")
    void ingestRejects() {
        var dup = new MapChunksIngestRequest(Instant.now(), List.of(
                new Chunk(1, 2, fill(16), fill(1)), new Chunk(1, 2, fill(16), fill(1))));
        assertThatThrownBy(() -> service.ingest(uploader, dup)).isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Duplicate");
        var future = new MapChunksIngestRequest(Instant.now().plus(Duration.ofHours(1)),
                List.of(new Chunk(1, 2, fill(16), fill(1))));
        assertThatThrownBy(() -> service.ingest(uploader, future)).isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(jdbc);
    }

    @Test
    @DisplayName("hudud: 400 chunk'dan katta yoki teskari hudud rad etiladi")
    void chunksArea() {
        assertThatThrownBy(() -> service.chunks(0, 0, 20, 19)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.chunks(5, 5, 4, 5)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.chunksAt(0, 0, 20, 19, Instant.now()))
                .isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(jdbc);
    }

    @SuppressWarnings("unchecked")
    private List<Object[]> versionsWritten() {
        ArgumentCaptor<List<Object[]>> rows = ArgumentCaptor.forClass(List.class);
        verify(jdbc).batchUpdate(startsWith("INSERT INTO game_map_chunk_versions"), rows.capture());
        return rows.getValue();
    }

    @Test
    @DisplayName("tarix: yangi chunk versiya sifatida yoziladi")
    void historyNewChunk() {
        var req = new MapChunksIngestRequest(Instant.now().minusSeconds(5), List.of(
                new Chunk(164, 558, fill(23), fill(23))));

        service.ingest(uploader, req);

        Object[] v = versionsWritten().get(0);
        assertThat(v[0]).isEqualTo(164);
        assertThat(((Timestamp) v[2]).toInstant()).isEqualTo(req.capturedAt());
        assertThat((byte[]) v[4]).isEqualTo(fill(23));
        assertThat(v[5]).isEqualTo(23);         // dominant
        assertThat(v[8]).isEqualTo(1L);
    }

    @Test
    @DisplayName("tarix: mazmuni o'zgarmagan yangi holat versiya qo'shmaydi, o'zgargani qo'shadi")
    void historyOnlyChanges() {
        Instant old = Instant.now().minusSeconds(60);
        stored(164, 558, fill(16), opened(0, 100), old, 2L);
        var same = new MapChunksIngestRequest(Instant.now().minusSeconds(5), List.of(
                new Chunk(164, 558, fill(16), opened(0, 100))));
        service.ingest(uploader, same);
        verify(jdbc, never()).batchUpdate(startsWith("INSERT INTO game_map_chunk_versions"), anyList());

        var more = new MapChunksIngestRequest(Instant.now().minusSeconds(4), List.of(
                new Chunk(164, 558, fill(16), opened(0, 150))));
        service.ingest(uploader, more);
        Object[] v = versionsWritten().get(0);
        assertThat((byte[]) v[4]).isEqualTo(opened(0, 150));
        assertThat(((Timestamp) v[2]).toInstant()).isEqualTo(more.capturedAt());
    }

    @Test
    @DisplayName("tarix: eskirgan chunk qo'shgan hujayralar o'sha (eski) versiyaga yoziladi")
    void historyOlderUpdatesThatVersion() {
        Instant newer = Instant.now().minusSeconds(5);
        stored(164, 558, fill(16), opened(0, 100), newer, 2L);
        service.ingest(uploader, new MapChunksIngestRequest(Instant.now().minusSeconds(60), List.of(
                new Chunk(164, 558, fill(16), opened(100, 200)))));

        Object[] v = versionsWritten().get(0);
        assertThat(((Timestamp) v[2]).toInstant()).isEqualTo(newer);
        assertThat((byte[]) v[4]).isEqualTo(opened(0, 200));
        assertThat(v[8]).isEqualTo(2L);
    }

    @Test
    @DisplayName("tarix: siyraklashtirish soatiga ko'pi bilan bir marta bajariladi")
    void historyThinnedHourly() {
        for (int i = 0; i < 3; i++) {
            service.ingest(uploader, new MapChunksIngestRequest(Instant.now().minusSeconds(5), List.of(
                    new Chunk(164 + i, 558, fill(16), fill(1)))));
        }
        // bitta siyraklashtirish — ikkita DELETE (soatlik va eskirgan)
        verify(jdbc, times(2)).update(startsWith("DELETE FROM game_map_chunk_versions"), any(Object[].class));
    }

    @SuppressWarnings("unchecked")
    private void historyRows(List<long[]> changes, List<long[]> base) {
        when(jdbc.query(startsWith("SELECT captured_at, cx"), any(RowMapper.class), any(), any()))
                .thenReturn(changes);
        when(jdbc.query(startsWith("SELECT DISTINCT ON (cx, cy) captured_at"), any(RowMapper.class), any()))
                .thenReturn(base);
    }

    @Test
    @DisplayName("tarix: o'zgarishlar vaqt bo'yicha o'sib boradi, boshlang'ich holat davr boshida")
    void history() {
        historyRows(
                List.of(new long[]{3_000, 1, 1, 16, 50, 4}, new long[]{2_000, 1, 2, 23, 10, 0}),
                List.of(new long[]{1_000, 1, 1, 16, 20, 4}));
        Instant first = Instant.parse("2026-12-08T10:00:00Z");
        when(jdbc.queryForObject(startsWith("SELECT min(captured_at)"), eq(Timestamp.class), any(Object[].class)))
                .thenReturn(Timestamp.from(first));

        MapHistoryDto res = service.history(24);

        assertThat(res.truncated()).isFalse();
        assertThat(res.changes()).extracting(c -> c[0]).containsExactly(2_000L, 3_000L);
        assertThat(res.base()).hasSize(1);
        assertThat(Duration.between(res.from(), res.to())).isEqualTo(Duration.ofHours(24));
        // tarix boshi — shartli boshlang'ich holatdan keyingi birinchi haqiqiy versiya
        assertThat(res.since()).isEqualTo(first);
    }

    @Test
    @DisplayName("tarix: hali haqiqiy versiya yo'q — tarix boshi hozir")
    void historySinceNow() {
        historyRows(List.of(), List.of(new long[]{946_684_800_000L, 1, 1, 16, 20, 4}));

        MapHistoryDto res = service.history(24);

        assertThat(res.since()).isEqualTo(res.to());
    }

    @Test
    @DisplayName("tarix: o'zgarishlar ko'p bo'lsa eng yangilari qoladi, davr boshi suriladi")
    void historyTruncates() {
        int max = GameMapService.MAX_HISTORY_CHANGES;
        List<long[]> rows = new ArrayList<>();
        for (int i = 0; i <= max; i++) {
            rows.add(new long[]{10_000_000L - i, 1, 1, 16, 0, 0});   // kamayish tartibida, ikkita eng eskisi
        }
        historyRows(rows, List.of());

        MapHistoryDto res = service.history(720);

        assertThat(res.truncated()).isTrue();
        long start = 10_000_000L - (max - 1);
        assertThat(res.from()).isEqualTo(Instant.ofEpochMilli(start));
        assertThat(res.changes()).hasSize(max - 1);
        assertThat(res.changes().get(0)[0]).isEqualTo(start + 1);
    }

    @Test
    @DisplayName("tarix: davr 1..720 soat")
    void historyHours() {
        assertThatThrownBy(() -> service.history(0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.history(721)).isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(jdbc);
    }

    @Test
    @DisplayName("validatsiya: hujayra massivi aynan 1024 bayt bo'lishi shart")
    void validation() {
        Validator validator = Validation.buildDefaultValidatorFactory().getValidator();
        var ok = new MapChunksIngestRequest(Instant.now(), List.of(new Chunk(1, 2, fill(16), fill(1))));
        assertThat(validator.validate(ok)).isEmpty();
        var bad = new MapChunksIngestRequest(Instant.now(), List.of(new Chunk(1, 2, new byte[1023], fill(1))));
        assertThat(validator.validate(bad)).isNotEmpty();
    }
}
