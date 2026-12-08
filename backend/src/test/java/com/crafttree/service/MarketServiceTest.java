package com.crafttree.service;

import com.crafttree.dto.MarketBaseNamesRequest;
import com.crafttree.dto.MarketIngestRequest;
import com.crafttree.dto.MarketIngestRequest.Item;
import com.crafttree.dto.MarketIngestRequest.Order;
import com.crafttree.dto.MarketIngestResultDto;
import com.crafttree.dto.MarketLatestDto;
import com.crafttree.dto.MarketSeenRequest;
import com.crafttree.dto.MarketSeenResultDto;
import com.crafttree.dto.MarketTimelineDto;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.GameVersion;
import com.crafttree.entity.MarketBase;
import com.crafttree.entity.MarketSnapshot;
import com.crafttree.entity.User;
import com.crafttree.repository.CraftItemRepository;
import com.crafttree.repository.MarketBaseRepository;
import com.crafttree.repository.MarketSnapshotRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.ArgumentMatchers;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.*;

/** {@link MarketService}: snapshot qabul qilish (validatsiya, takror, eng yaxshi narx hisobi). */
@ExtendWith(MockitoExtension.class)
class MarketServiceTest {

    @Mock
    MarketBaseRepository baseRepository;
    @Mock
    MarketSnapshotRepository snapshotRepository;
    @Mock
    CraftItemRepository craftItemRepository;
    @Mock
    GameVersionService gameVersionService;
    @Mock
    JdbcTemplate jdbc;
    @Mock
    ApplicationEventPublisher events;

    @InjectMocks
    MarketService service;

    private static final String DIA = "d1a00000-0000-4000-8000-000000000003";
    private final User uploader = User.builder().id(1L).username("admin").build();

    private static MarketIngestRequest request(Instant at, List<Item> items) {
        return request(at, items, 2);
    }

    private static MarketIngestRequest request(Instant at, List<Item> items, Integer units) {
        return new MarketIngestRequest(DIA, "Хаб «Диа»", at, "capture", null, items, units);
    }

    private static Item zircon() {
        return new Item("Zircon", 19,
                List.of(new Order(65.0, 120.0, "NPC", true), new Order(66.5, 30.0, "Bob", false)),
                List.of(new Order(63.15, 50.0, "Ann", false), new Order(60.0, null, null, false)));
    }

    @Test
    @DisplayName("ingest: yangi hab yaratiladi, order va eng yaxshi narx qatorlari yoziladi")
    void ingestCreates() {
        Instant at = Instant.now().minusSeconds(5);
        when(snapshotRepository.findByBaseIdAndCapturedAtAndSource(DIA, at, "capture")).thenReturn(Optional.empty());
        when(baseRepository.findById(DIA)).thenReturn(Optional.empty());
        when(baseRepository.saveAndFlush(any())).thenAnswer(inv -> inv.getArgument(0));
        when(snapshotRepository.saveAndFlush(any())).thenAnswer(inv -> {
            MarketSnapshot s = inv.getArgument(0);
            s.setId(42L);
            return s;
        });

        MarketIngestResultDto res = service.ingest(uploader, request(at, List.of(zircon())));

        assertThat(res).isEqualTo(new MarketIngestResultDto("created", 42L));
        ArgumentCaptor<MarketBase> base = ArgumentCaptor.forClass(MarketBase.class);
        verify(baseRepository).saveAndFlush(base.capture());
        assertThat(base.getValue().getName()).isEqualTo("Хаб «Диа»");

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<Object[]>> orders = ArgumentCaptor.forClass(List.class);
        verify(jdbc).batchUpdate(startsWith("INSERT INTO market_orders"), orders.capture());
        assertThat(orders.getValue()).hasSize(4);
        assertThat(orders.getValue().get(0)).containsExactly(42L, "Zircon", "ask", (short) 0, 65.0, 120.0, "NPC", true);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<Object[]>> prices = ArgumentCaptor.forClass(List.class);
        verify(jdbc).batchUpdate(startsWith("INSERT INTO market_prices"), prices.capture());
        Object[] row = prices.getValue().get(0);
        // snapshot, base, vaqt, kod, indeks, best ask, best bid, ask hajmi, bid hajmi
        assertThat(row[3]).isEqualTo("Zircon");
        assertThat(row[4]).isEqualTo(19);
        assertThat(row[5]).isEqualTo(65.0);
        assertThat(row[6]).isEqualTo(63.15);
        assertThat(row[7]).isEqualTo(150.0);
        assertThat(row[8]).isEqualTo(50.0);

        // Narx bildirishnomalari uchun hodisa: hab nomi va eng yaxshi narxlar
        verify(events).publishEvent(new MarketSnapshotIngested(DIA, "Хаб «Диа»",
                List.of(new MarketSnapshotIngested.Quote("Zircon", 65.0, 63.15))));
        // Yangi hab — oxirgi kuzatuv shu snapshot; ochiq sahifalarga jonli xabar
        assertThat(base.getValue().getLastSeenAt()).isEqualTo(at);
        verify(events).publishEvent(new MarketLiveUpdate(DIA, MarketLiveUpdate.SNAPSHOT, at, at));
    }

    @Test
    @DisplayName("ingest: eskiroq snapshot habning oxirgi kuzatuv vaqtini orqaga surmaydi")
    void ingestOlderKeepsLastSeen() {
        Instant seen = Instant.now().minusSeconds(10);
        Instant at = seen.minusSeconds(600);
        MarketBase existing = MarketBase.builder().id(DIA).name("Хаб «Диа»").lastSeenAt(seen).build();
        when(snapshotRepository.findByBaseIdAndCapturedAtAndSource(DIA, at, "capture")).thenReturn(Optional.empty());
        when(baseRepository.findById(DIA)).thenReturn(Optional.of(existing));
        when(snapshotRepository.saveAndFlush(any())).thenAnswer(inv -> inv.getArgument(0));

        service.ingest(uploader, request(at, List.of(zircon())));

        assertThat(existing.getLastSeenAt()).isEqualTo(seen);
        verify(events).publishEvent(new MarketLiveUpdate(DIA, MarketLiveUpdate.SNAPSHOT, at, seen));
    }

    private void latestSnapshot(Instant at) {
        when(snapshotRepository.findFirstByBaseIdOrderByCapturedAtDescIdDesc(DIA))
                .thenReturn(Optional.of(MarketSnapshot.builder().id(5L).capturedAt(at).build()));
    }

    private static MarketSeenRequest seen(Instant snapshotAt, Instant seenAt) {
        return new MarketSeenRequest(List.of(new MarketSeenRequest.Entry(DIA, snapshotAt, seenAt)));
    }

    @Test
    @DisplayName("confirmSeen: saytdagi oxirgi snapshot tasdiqlansa — oxirgi kuzatuv vaqti yangilanadi")
    void confirmSeenUpdates() {
        Instant at = Instant.parse("2026-12-08T10:00:00.123Z");
        Instant now = Instant.now().minusSeconds(1);
        latestSnapshot(at);
        when(jdbc.queryForObject(startsWith("UPDATE market_bases SET last_seen_at"),
                any(org.springframework.jdbc.core.RowMapper.class), any(), any(), eq(DIA))).thenReturn(now);

        MarketSeenResultDto res = service.confirmSeen(uploader, seen(at, now));

        assertThat(res).isEqualTo(new MarketSeenResultDto(1, List.of(), List.of()));
        verify(events).publishEvent(new MarketLiveUpdate(DIA, MarketLiveUpdate.SEEN, at, now));
    }

    @Test
    @DisplayName("confirmSeen: saytda yangiroq (boshqa) snapshot bo'lsa — stale, hech narsa yozilmaydi")
    void confirmSeenStale() {
        Instant at = Instant.parse("2026-12-08T10:00:00Z");
        latestSnapshot(at.plusSeconds(30));

        MarketSeenResultDto res = service.confirmSeen(uploader, seen(at, Instant.now()));

        assertThat(res).isEqualTo(new MarketSeenResultDto(0, List.of(DIA), List.of()));
        verifyNoInteractions(jdbc);
        verifyNoInteractions(events);
    }

    @Test
    @DisplayName("confirmSeen: snapshot saytga hali yetmagan bo'lsa — pending")
    void confirmSeenPending() {
        Instant at = Instant.parse("2026-12-08T10:00:00Z");
        latestSnapshot(at.minusSeconds(300));

        assertThat(service.confirmSeen(uploader, seen(at, Instant.now())))
                .isEqualTo(new MarketSeenResultDto(0, List.of(), List.of(DIA)));
        when(snapshotRepository.findFirstByBaseIdOrderByCapturedAtDescIdDesc(DIA)).thenReturn(Optional.empty());
        assertThat(service.confirmSeen(uploader, seen(at, Instant.now())))
                .isEqualTo(new MarketSeenResultDto(0, List.of(), List.of(DIA)));
        verifyNoInteractions(jdbc);
    }

    @Test
    @DisplayName("confirmSeen: kelajakdagi vaqt rad etiladi")
    void confirmSeenFuture() {
        Instant at = Instant.parse("2026-12-08T10:00:00Z");
        assertThatThrownBy(() -> service.confirmSeen(uploader, seen(at, Instant.now().plus(Duration.ofHours(1)))))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("ingest: avval yuborilgan snapshot qayta yozilmaydi")
    void ingestDuplicate() {
        Instant at = Instant.now().minusSeconds(5);
        MarketSnapshot existing = MarketSnapshot.builder().id(7L).build();
        when(snapshotRepository.findByBaseIdAndCapturedAtAndSource(DIA, at, "capture")).thenReturn(Optional.of(existing));

        assertThat(service.ingest(uploader, request(at, List.of(zircon()))))
                .isEqualTo(new MarketIngestResultDto("duplicate", 7L));
        verify(snapshotRepository, never()).saveAndFlush(any());
        verifyNoInteractions(jdbc);
    }

    @Test
    @DisplayName("ingest: mavjud hab nomi yangilanadi, bo'sh nom eskisini o'chirmaydi")
    void ingestRenamesBase() {
        Instant at = Instant.now().minusSeconds(5);
        MarketBase base = MarketBase.builder().id(DIA).name("eski").build();
        when(snapshotRepository.findByBaseIdAndCapturedAtAndSource(any(), any(), any())).thenReturn(Optional.empty());
        when(baseRepository.findById(DIA)).thenReturn(Optional.of(base));
        when(snapshotRepository.saveAndFlush(any())).thenAnswer(inv -> inv.getArgument(0));

        service.ingest(uploader, request(at, List.of(zircon())));
        assertThat(base.getName()).isEqualTo("Хаб «Диа»");

        service.ingest(uploader, new MarketIngestRequest(DIA, "  ", at.plusSeconds(1), "capture", null, List.of(zircon()), 2));
        assertThat(base.getName()).isEqualTo("Хаб «Диа»");
    }

    @Test
    @DisplayName("validate: kelajakdagi vaqt, takror item va bo'sh item rad etiladi")
    void validateRejects() {
        Instant future = Instant.now().plus(Duration.ofHours(1));
        assertThatThrownBy(() -> service.validate(request(future, List.of(zircon()))))
                .isInstanceOf(IllegalArgumentException.class);

        Instant now = Instant.now();
        assertThatThrownBy(() -> service.validate(request(now, List.of(zircon(), zircon()))))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Duplicate");

        Item empty = new Item("Water", 23, List.of(), List.of());
        assertThatThrownBy(() -> service.validate(request(now, List.of(empty))))
                .isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(jdbc);
    }

    @Test
    @DisplayName("eng yaxshi narx va hajm: skrinshotda miqdor noma'lum — hajm null")
    void bestPriceAndVolume() {
        List<Order> asks = List.of(new Order(12.0, null, null, false), new Order(11.5, null, null, false));
        assertThat(MarketService.bestPrice(asks, true)).isEqualTo(11.5);
        assertThat(MarketService.bestPrice(asks, false)).isEqualTo(12.0);
        assertThat(MarketService.bestPrice(List.of(), true)).isNull();
        assertThat(MarketService.volume("Zircon", asks, 2)).isNull();
        assertThat(MarketService.volume("Zircon", List.of(new Order(1.0, 2.5, null, false), new Order(1.0, null, null, false)), 2))
                .isEqualTo(2.5);
    }

    @Test
    @DisplayName("eski recorder (units yo'q): dona itemlar miqdori ×100 bo'lib yoziladi, kg itemlar o'zgarmaydi")
    void legacyPieceAmountsNormalized() {
        Instant at = Instant.now().minusSeconds(5);
        when(snapshotRepository.findByBaseIdAndCapturedAtAndSource(any(), any(), any())).thenReturn(Optional.empty());
        when(baseRepository.findById(DIA)).thenReturn(Optional.of(MarketBase.builder().id(DIA).build()));
        when(snapshotRepository.saveAndFlush(any())).thenAnswer(inv -> {
            MarketSnapshot s = inv.getArgument(0);
            s.setId(43L);
            return s;
        });
        // Eski recorder: 7 dona Filter -> 0.07, 128 dona Block -> 1.28
        Item filter = new Item("Filter", 49, List.of(new Order(120.0, 0.07, "Bob", false)),
                List.of(new Order(100.0, 1.28, "Ann", false)));

        service.ingest(uploader, request(at, List.of(filter, zircon()), null));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<Object[]>> orders = ArgumentCaptor.forClass(List.class);
        verify(jdbc).batchUpdate(startsWith("INSERT INTO market_orders"), orders.capture());
        assertThat(orders.getValue().get(0)[5]).isEqualTo(7.0);
        assertThat(orders.getValue().get(1)[5]).isEqualTo(128.0);
        assertThat(orders.getValue().get(2)[5]).isEqualTo(120.0);   // Zircon — kg, o'zgarmaydi

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<Object[]>> prices = ArgumentCaptor.forClass(List.class);
        verify(jdbc).batchUpdate(startsWith("INSERT INTO market_prices"), prices.capture());
        assertThat(prices.getValue().get(0)[7]).isEqualTo(7.0);
        assertThat(prices.getValue().get(0)[8]).isEqualTo(128.0);
    }

    @Test
    @DisplayName("renameBases: nomsiz hab nomlanadi; noma'lum hab yaratilmaydi; bo'sh yoki bir xil nom — o'zgarishsiz")
    void renameBases() {
        String west = "70a05000-0000-4000-8000-000000000012";
        MarketBase nameless = MarketBase.builder().id(west).name(null).build();
        MarketBase dia = MarketBase.builder().id(DIA).name("Хаб «Диа»").build();
        when(baseRepository.findById(west)).thenReturn(Optional.of(nameless));
        when(baseRepository.findById(DIA)).thenReturn(Optional.of(dia));
        when(baseRepository.findById("70a05000-0000-4000-8000-000000000013")).thenReturn(Optional.empty());

        var result = service.renameBases(uploader, new MarketBaseNamesRequest(List.of(
                new MarketBaseNamesRequest.Entry(west, " Западный транзит Эупорие "),
                new MarketBaseNamesRequest.Entry(DIA, "Хаб «Диа»"),
                new MarketBaseNamesRequest.Entry("70a05000-0000-4000-8000-000000000013", "Восточный транзит Эупорие"),
                new MarketBaseNamesRequest.Entry(DIA, "  "))));

        assertThat(result.updated()).isEqualTo(1);
        assertThat(nameless.getName()).isEqualTo("Западный транзит Эупорие");
        assertThat(dia.getName()).isEqualTo("Хаб «Диа»");
        verify(baseRepository, never()).saveAndFlush(any());
        verify(baseRepository, never()).save(any());
    }

    @Test
    @DisplayName("o'yin kodi sayt itemi nomiga mos: MeteoricIron ≡ Meteoric Iron ≡ meteoric-iron")
    void normalize() {
        assertThat(MarketService.normalize("MeteoricIron"))
                .isEqualTo(MarketService.normalize("Meteoric Iron"))
                .isEqualTo(MarketService.normalize("meteoric-iron"));
    }

    @Test
    @DisplayName("katalog: itemga yozilgan o'yin kodi nom bo'yicha taxmindan ustun")
    void catalogPrefersGameCode() {
        when(gameVersionService.getCurrent()).thenReturn(GameVersion.builder().id(2L).version("5.9.0").build());
        // Ro'yxatda birinchi turgan "Drill" nomli item kodi yo'q — u "Drill" kodini egallab qolmasligi kerak.
        CraftItem byName = CraftItem.builder().id(1L).name("Бур").nameEn("Drill").itemKey("drill").build();
        CraftItem byCode = CraftItem.builder().id(2L).name("Бур Mk1").nameEn("Drill Mk1")
                .itemKey("drill-mk1").gameCode("Drill").build();
        CraftItem plain = CraftItem.builder().id(3L).name("Циркон").nameEn("Zircon").itemKey("zircon").build();
        when(craftItemRepository.findAllByVersion(2L)).thenReturn(List.of(byName, byCode, plain));

        var catalog = service.catalogByCode();

        assertThat(catalog.get(MarketService.normalize("Drill"))).isSameAs(byCode);
        assertThat(catalog.get(MarketService.normalize("Zircon"))).isSameAs(plain);
        assertThat(catalog.get(MarketService.normalize("DrillMk1"))).isSameAs(byCode);
    }

    private void timelineRows(List<long[]> rows) {
        when(jdbc.query(startsWith("WITH w AS"), ArgumentMatchers.<RowMapper<long[]>>any(),
                any(), any(), any(), any(), any())).thenReturn(rows);
    }

    @Test
    @DisplayName("timeline: snapshotlar vaqt bo'yicha o'sib boradi; o'zgarish davrdan oldingi snapshotdan hisoblanadi")
    void timelineOrdersAndLooksBack() {
        OffsetDateTime before = OffsetDateTime.now(ZoneOffset.UTC).minusDays(9);
        when(baseRepository.existsById(DIA)).thenReturn(true);
        when(jdbc.queryForObject(startsWith("SELECT max(captured_at)"), eq(OffsetDateTime.class), any(), any()))
                .thenReturn(before);
        // so'rov eng yangisidan boshlab qaytaradi
        timelineRows(List.of(new long[]{3, 3_000, 40, 2, 0}, new long[]{2, 2_000, 41, 0, 1}));

        MarketTimelineDto res = service.timeline(DIA, 7);

        assertThat(res.baseId()).isEqualTo(DIA);
        assertThat(res.truncated()).isFalse();
        assertThat(res.snapshots()).extracting(s -> s[0]).containsExactly(2L, 3L);
        assertThat(res.from()).isBetween(Instant.now().minus(Duration.ofDays(7)).minusSeconds(5),
                Instant.now().minus(Duration.ofDays(7)));
        // narxlar oynasi davrdan oldingi snapshotdan boshlanadi, snapshotlar esa — davr boshidan
        verify(jdbc).query(startsWith("WITH w AS"), ArgumentMatchers.<RowMapper<long[]>>any(),
                eq(DIA), eq(before), eq(DIA), any(OffsetDateTime.class), eq(MarketService.MAX_TIMELINE + 1));
    }

    @Test
    @DisplayName("timeline: chegaradan ko'p bo'lsa eng yangilari qoladi va truncated belgilanadi")
    void timelineTruncates() {
        when(baseRepository.existsById(DIA)).thenReturn(true);
        List<long[]> rows = new java.util.ArrayList<>();
        for (int i = MarketService.MAX_TIMELINE + 1; i >= 1; i--) {
            rows.add(new long[]{i, i * 1000L, 10, 1, 0});
        }
        timelineRows(rows);

        MarketTimelineDto res = service.timeline(DIA, 90);

        assertThat(res.truncated()).isTrue();
        assertThat(res.snapshots()).hasSize(MarketService.MAX_TIMELINE);
        assertThat(res.snapshots().get(0)[0]).isEqualTo(2L);
        assertThat(res.snapshots().get(res.snapshots().size() - 1)[0]).isEqualTo(MarketService.MAX_TIMELINE + 1L);
    }

    @Test
    @DisplayName("timeline: noma'lum hab — 404")
    void timelineUnknownBase() {
        when(baseRepository.existsById(DIA)).thenReturn(false);
        assertThatThrownBy(() -> service.timeline(DIA, 7))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("MARKET_BASE_NOT_FOUND");
    }

    private MarketSnapshot snapshotWithLatest(long id, Instant at, long latestId, Instant latestAt, Instant lastSeen) {
        MarketBase base = MarketBase.builder().id(DIA).name("Хаб «Диа»").lastSeenAt(lastSeen).build();
        MarketSnapshot snap = MarketSnapshot.builder().id(id).base(base).capturedAt(at).source("capture").build();
        when(snapshotRepository.findById(id)).thenReturn(Optional.of(snap));
        when(snapshotRepository.findFirstByBaseIdOrderByCapturedAtDescIdDesc(DIA)).thenReturn(Optional.of(
                id == latestId ? snap : MarketSnapshot.builder().id(latestId).base(base).capturedAt(latestAt).build()));
        when(gameVersionService.getCurrent()).thenThrow(new IllegalStateException("no version"));
        return snap;
    }

    @Test
    @DisplayName("snapshot: o'tgan snapshot — o'sha narxlar, seenAt yo'q; hab ma'lumoti hozirgi holat bo'yicha")
    void snapshotPast() {
        Instant at = Instant.now().minus(Duration.ofHours(5));
        Instant latestAt = Instant.now().minusSeconds(60);
        Instant lastSeen = Instant.now().minusSeconds(5);
        snapshotWithLatest(7L, at, 9L, latestAt, lastSeen);

        MarketLatestDto res = service.snapshot(7L);

        assertThat(res.snapshotId()).isEqualTo(7L);
        assertThat(res.capturedAt()).isEqualTo(at);
        assertThat(res.seenAt()).isNull();
        assertThat(res.base().lastCapturedAt()).isEqualTo(latestAt);
        assertThat(res.base().lastSeenAt()).isEqualTo(lastSeen);
    }

    @Test
    @DisplayName("snapshot: eng oxirgisi so'ralsa — seenAt /latest'dagidek")
    void snapshotLatest() {
        Instant at = Instant.now().minusSeconds(60);
        Instant lastSeen = Instant.now().minusSeconds(5);
        snapshotWithLatest(9L, at, 9L, at, lastSeen);

        assertThat(service.snapshot(9L).seenAt()).isEqualTo(lastSeen);
    }

    @Test
    @DisplayName("snapshot: noma'lum id — 404")
    void snapshotUnknown() {
        when(snapshotRepository.findById(1L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.snapshot(1L))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("MARKET_SNAPSHOT_NOT_FOUND");
    }
}
