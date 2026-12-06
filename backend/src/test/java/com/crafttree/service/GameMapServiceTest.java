package com.crafttree.service;

import com.crafttree.dto.MapChunksIngestRequest;
import com.crafttree.dto.MapChunksIngestRequest.Chunk;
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
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.*;

/** {@link GameMapService}: chunk'larni qabul qilish, umumiy ko'rinish hisobi va hudud chegarasi. */
@ExtendWith(MockitoExtension.class)
class GameMapServiceTest {

    @Mock
    JdbcTemplate jdbc;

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

    @Test
    @DisplayName("ingest: chunk'lar upsert qilinadi, eskirganlari o'tkazib yuborilgan deb sanaladi")
    void ingest() {
        when(jdbc.batchUpdate(startsWith("INSERT INTO game_map_chunks"), anyList())).thenReturn(new int[]{1, 0});
        var req = new MapChunksIngestRequest(Instant.now().minusSeconds(5), List.of(
                new Chunk(164, 558, fill(16), fill(1)), new Chunk(165, 558, fill(23), fill(23))));

        MapIngestResultDto res = service.ingest(uploader, req);

        assertThat(res).isEqualTo(new MapIngestResultDto(1, 1));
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
