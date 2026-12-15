package com.crafttree.service;

import com.crafttree.dto.*;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.MarketBase;
import com.crafttree.entity.MarketSnapshot;
import com.crafttree.entity.User;
import com.crafttree.repository.CraftItemRepository;
import com.crafttree.repository.MarketBaseRepository;
import com.crafttree.repository.MarketSnapshotRepository;
import com.crafttree.util.GameUnits;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * ERZ market narxlari: recorder yuborgan snapshotlarni saqlash va sayt uchun o'qish.
 * <p>
 * Snapshot va hab — JPA; order'lar va har item bo'yicha eng yaxshi narxlar
 * ({@code market_orders}, {@code market_prices}) esa ko'p qatorli bo'lgani uchun JDBC batch
 * bilan yoziladi va agregat so'rovlar bilan o'qiladi.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class MarketService {

    /** Recorder soati biroz oldinda bo'lishi mumkin — kelajakdagi vaqtga shuncha ruxsat. */
    static final Duration MAX_CLOCK_SKEW = Duration.ofMinutes(10);
    static final Instant MIN_CAPTURED_AT = Instant.parse("2025-01-01T00:00:00Z");
    static final int MAX_HISTORY_DAYS = 365;
    static final int MAX_HISTORY_POINTS = 5000;
    /** Vaqt shkalasidagi snapshotlar chegarasi (~kuniga 200 snapshotda 90 kundan ko'p). */
    static final int MAX_TIMELINE = 20_000;
    /** O'zgarish qaysi davr bo'yicha hisoblanadi. */
    static final Duration CHANGE_WINDOW = Duration.ofHours(24);
    /** Odatiy narx statistikasining eng uzun davri — barcha hablar bir so'rovda o'qiladi. */
    static final int MAX_STATS_DAYS = 30;

    private final MarketBaseRepository baseRepository;
    private final MarketSnapshotRepository snapshotRepository;
    private final CraftItemRepository craftItemRepository;
    private final GameVersionService gameVersionService;
    private final JdbcTemplate jdbc;
    private final ApplicationEventPublisher events;

    // ------------------------------------------------------------------ ingest

    @Transactional
    public MarketIngestResultDto ingest(User uploader, MarketIngestRequest req) {
        validate(req);

        Optional<MarketSnapshot> dup = snapshotRepository.findByBaseIdAndCapturedAtAndSource(
                req.baseId(), req.capturedAt(), req.source());
        if (dup.isPresent()) {
            return new MarketIngestResultDto("duplicate", dup.get().getId());
        }

        String baseName = blankToNull(req.baseName());
        MarketBase base = baseRepository.findById(req.baseId()).orElse(null);
        if (base == null) {
            base = baseRepository.saveAndFlush(MarketBase.builder().id(req.baseId()).name(baseName)
                    .lastSeenAt(req.capturedAt()).build());
        } else {
            if (baseName != null && !baseName.equals(base.getName())) {
                base.setName(baseName);
            }
            if (base.getLastSeenAt() == null || req.capturedAt().isAfter(base.getLastSeenAt())) {
                base.setLastSeenAt(req.capturedAt());
            }
        }

        MarketSnapshot snapshot = snapshotRepository.saveAndFlush(MarketSnapshot.builder()
                .base(base)
                .capturedAt(req.capturedAt())
                .source(req.source())
                .uploadedBy(uploader)
                .note(blankToNull(req.note()))
                .build());

        Long sid = snapshot.getId();
        OffsetDateTime at = OffsetDateTime.ofInstant(req.capturedAt(), ZoneOffset.UTC);
        List<Object[]> orderRows = new ArrayList<>();
        List<Object[]> priceRows = new ArrayList<>();
        List<MarketSnapshotIngested.Quote> quotes = new ArrayList<>();
        for (MarketIngestRequest.Item item : req.items()) {
            addOrders(orderRows, sid, item.code(), "ask", item.asks(), req.units());
            addOrders(orderRows, sid, item.code(), "bid", item.bids(), req.units());
            Double bestAsk = bestPrice(item.asks(), true);
            Double bestBid = bestPrice(item.bids(), false);
            quotes.add(new MarketSnapshotIngested.Quote(item.code(), bestAsk, bestBid));
            priceRows.add(new Object[]{
                    sid, req.baseId(), at, item.code(), item.index(),
                    bestAsk,
                    bestBid,
                    volume(item.code(), item.asks(), req.units()),
                    volume(item.code(), item.bids(), req.units())});
        }
        if (!orderRows.isEmpty()) {
            jdbc.batchUpdate("INSERT INTO market_orders (snapshot_id, item_code, side, rank, price, amount_kg, owner, npc) "
                    + "VALUES (?, ?, ?, ?, ?, ?, ?, ?)", orderRows);
        }
        jdbc.batchUpdate("INSERT INTO market_prices (snapshot_id, base_id, captured_at, item_code, item_index, "
                + "best_ask, best_bid, ask_volume_kg, bid_volume_kg) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", priceRows);

        log.info("Market snapshot #{}: base={}, {} item, {} order ({}, {})", sid, req.baseId(),
                req.items().size(), orderRows.size(), req.source(), uploader.getUsername());
        // Narx bildirishnomalari commit'dan keyin tekshiriladi (PriceAlertService)
        events.publishEvent(new MarketSnapshotIngested(req.baseId(), base.getName(), quotes));
        // Ochiq sahifalar narxni darhol yangilasin (MarketLiveBroadcaster)
        events.publishEvent(new MarketLiveUpdate(req.baseId(), MarketLiveUpdate.SNAPSHOT,
                req.capturedAt(), base.getLastSeenAt()));
        return new MarketIngestResultDto("created", sid);
    }

    /**
     * Recorder market ochiq turganini va narxlar o'zgarmaganini tasdiqlaydi. Tasdiq faqat recorder
     * ko'rsatgan snapshot saytda hali ham eng oxirgisi bo'lsa qabul qilinadi; saytda boshqa
     * (yangiroq) snapshot bo'lsa hab {@code stale} qaytadi — recorder o'zi ko'rgan narxlarni yangi
     * snapshot sifatida yuboradi. Shunday qilib bir habda ikki o'yinchi bo'lsa ham saytdagi
     * "hozirgi" narx doim eng so'nggi kuzatilgan narx bo'ladi.
     */
    @Transactional
    public MarketSeenResultDto confirmSeen(User uploader, MarketSeenRequest req) {
        Instant now = Instant.now();
        int confirmed = 0;
        List<String> stale = new ArrayList<>();
        List<String> pending = new ArrayList<>();
        Set<String> done = new HashSet<>();
        for (MarketSeenRequest.Entry e : req.bases()) {
            if (!done.add(e.baseId())) {
                continue;
            }
            Instant seenAt = e.seenAt();
            if (seenAt.isAfter(now.plus(MAX_CLOCK_SKEW)) || seenAt.isBefore(MIN_CAPTURED_AT)) {
                throw new IllegalArgumentException("seenAt is out of range");
            }
            Optional<MarketSnapshot> last = snapshotRepository.findFirstByBaseIdOrderByCapturedAtDescIdDesc(e.baseId());
            if (last.isEmpty()) {
                pending.add(e.baseId());
                continue;
            }
            Instant latestAt = last.get().getCapturedAt().truncatedTo(ChronoUnit.MICROS);
            Instant claimed = e.snapshotAt().truncatedTo(ChronoUnit.MICROS);
            if (latestAt.isAfter(claimed)) {
                stale.add(e.baseId());
                continue;
            }
            if (latestAt.isBefore(claimed)) {
                pending.add(e.baseId());
                continue;
            }
            if (!seenAt.isAfter(latestAt)) {
                confirmed++;
                continue;
            }
            Instant lastSeen = jdbc.queryForObject("""
                    UPDATE market_bases SET last_seen_at = greatest(coalesce(last_seen_at, ?), ?)
                     WHERE id = ? RETURNING last_seen_at
                    """, (rs, i) -> instant(rs, "last_seen_at"),
                    OffsetDateTime.ofInstant(seenAt, ZoneOffset.UTC),
                    OffsetDateTime.ofInstant(seenAt, ZoneOffset.UTC), e.baseId());
            confirmed++;
            events.publishEvent(new MarketLiveUpdate(e.baseId(), MarketLiveUpdate.SEEN, latestAt, lastSeen));
        }
        if (!stale.isEmpty()) {
            log.info("Market seen ({}): {} tasdiq, eskirgan: {}", uploader.getUsername(), confirmed, stale);
        }
        return new MarketSeenResultDto(confirmed, stale, pending);
    }

    void validate(MarketIngestRequest req) {
        Instant now = Instant.now();
        if (req.capturedAt().isAfter(now.plus(MAX_CLOCK_SKEW)) || req.capturedAt().isBefore(MIN_CAPTURED_AT)) {
            throw new IllegalArgumentException("capturedAt is out of range");
        }
        Set<String> codes = new HashSet<>();
        for (MarketIngestRequest.Item item : req.items()) {
            if (!codes.add(item.code())) {
                throw new IllegalArgumentException("Duplicate item code: " + item.code());
            }
            if (item.asks().isEmpty() && item.bids().isEmpty()) {
                throw new IllegalArgumentException("Item has no orders: " + item.code());
            }
        }
    }

    /** Miqdor dona itemda dona, qolganida kg ({@link GameUnits}); eski recorder yuborgani shu yerda tuzatiladi. */
    private static void addOrders(List<Object[]> rows, Long sid, String code, String side,
                                  List<MarketIngestRequest.Order> orders, Integer units) {
        for (int rank = 0; rank < orders.size(); rank++) {
            MarketIngestRequest.Order o = orders.get(rank);
            rows.add(new Object[]{sid, code, side, (short) rank, o.price(),
                    GameUnits.normalize(code, o.amountKg(), units),
                    blankToNull(o.owner()), o.npc()});
        }
    }

    /** Eng yaxshi narx: sotishda (ask) eng arzoni, xaridda (bid) eng qimmati. */
    static Double bestPrice(List<MarketIngestRequest.Order> orders, boolean lowest) {
        Double best = null;
        for (MarketIngestRequest.Order o : orders) {
            if (best == null || (lowest ? o.price() < best : o.price() > best)) {
                best = o.price();
            }
        }
        return best;
    }

    /** Umumiy hajm; skrinshotdagidek miqdor umuman ma'lum bo'lmasa — {@code null}. */
    static Double volume(String code, List<MarketIngestRequest.Order> orders, Integer units) {
        double sum = 0;
        boolean any = false;
        for (MarketIngestRequest.Order o : orders) {
            Double amount = GameUnits.normalize(code, o.amountKg(), units);
            if (amount != null) {
                sum += amount;
                any = true;
            }
        }
        return any ? sum : null;
    }

    /**
     * Recorder bilgan hab nomlari. Recorder nomni o'yindan snapshot yuborilgandan keyin bilishi
     * mumkin — u holda sayt habi nomsiz qolardi ("#000012"). Faqat narxi yozilgan (mavjud) hablar
     * nomlanadi: bu yerda hab yaratilmaydi, aks holda ro'yxatda bo'sh hablar paydo bo'lardi.
     * Bo'sh nom e'tiborsiz — mavjud nom o'chirilmaydi.
     */
    @Transactional
    public MarketBaseNamesResultDto renameBases(User uploader, MarketBaseNamesRequest req) {
        int updated = 0;
        for (MarketBaseNamesRequest.Entry e : req.bases()) {
            String name = blankToNull(e.name());
            if (name == null) {
                continue;
            }
            MarketBase base = baseRepository.findById(e.id()).orElse(null);
            if (base == null || name.equals(base.getName())) {
                continue;
            }
            log.info("Market hab nomi: {} {} -> {} ({})", base.getId(), base.getName(), name, uploader.getUsername());
            base.setName(name);
            updated++;
        }
        return new MarketBaseNamesResultDto(updated);
    }

    // ------------------------------------------------------------------ o'qish

    @Transactional(readOnly = true)
    public List<MarketBaseDto> bases() {
        return jdbc.query("""
                SELECT b.id, b.name, count(s.id) AS cnt, max(s.captured_at) AS last_at,
                       greatest(b.last_seen_at, max(s.captured_at)) AS seen_at
                  FROM market_bases b
                  LEFT JOIN market_snapshots s ON s.base_id = b.id
                 GROUP BY b.id, b.name, b.last_seen_at
                 ORDER BY max(s.captured_at) DESC NULLS LAST, b.id
                """, (rs, i) -> new MarketBaseDto(
                rs.getString("id"), rs.getString("name"), rs.getLong("cnt"), instant(rs, "last_at"),
                instant(rs, "seen_at")));
    }

    @Transactional(readOnly = true)
    public MarketLatestDto latest(String baseId) {
        MarketBase base = baseRepository.findById(baseId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "MARKET_BASE_NOT_FOUND"));
        Optional<MarketSnapshot> last = snapshotRepository.findFirstByBaseIdOrderByCapturedAtDescIdDesc(baseId);
        Instant capturedAt = last.map(MarketSnapshot::getCapturedAt).orElse(null);
        Instant seenAt = later(base.getLastSeenAt(), capturedAt);
        MarketBaseDto baseDto = new MarketBaseDto(base.getId(), base.getName(),
                snapshotRepository.countByBaseId(baseId), capturedAt, seenAt);
        if (last.isEmpty()) {
            return new MarketLatestDto(baseDto, null, null, null, null, List.of());
        }
        return view(baseDto, last.get(), seenAt);
    }

    /**
     * Istalgan (o'tgan) snapshot — {@link #latest} bilan bir xil ko'rinishda: narxlar, order kitobi va
     * shu snapshotga nisbatan 24 soatlik o'zgarish. {@code seenAt} faqat eng oxirgi snapshotda bor;
     * o'tgan snapshot narxlari keyingi snapshotgacha amal qilgan (vaqt shkalasi buni biladi).
     */
    @Transactional(readOnly = true)
    public MarketLatestDto snapshot(long snapshotId) {
        MarketSnapshot snap = snapshotRepository.findById(snapshotId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "MARKET_SNAPSHOT_NOT_FOUND"));
        MarketBase base = snap.getBase();
        Optional<MarketSnapshot> last = snapshotRepository.findFirstByBaseIdOrderByCapturedAtDescIdDesc(base.getId());
        Instant lastAt = last.map(MarketSnapshot::getCapturedAt).orElse(null);
        MarketBaseDto baseDto = new MarketBaseDto(base.getId(), base.getName(),
                snapshotRepository.countByBaseId(base.getId()), lastAt, later(base.getLastSeenAt(), lastAt));
        boolean isLatest = last.isPresent() && last.get().getId().equals(snap.getId());
        return view(baseDto, snap, isLatest ? later(base.getLastSeenAt(), snap.getCapturedAt()) : null);
    }

    /**
     * Habning so'nggi {@code days} kundagi snapshotlari va har birida nechta item narxi o'zgargani —
     * sahifadagi vaqt shkalasi. O'zgarish item bo'yicha oldingi yozuv bilan solishtiriladi; davr
     * boshidagi snapshot ham to'g'ri hisoblansin deb davrdan oldingi bitta snapshot qo'shib o'qiladi.
     */
    @Transactional(readOnly = true)
    public MarketTimelineDto timeline(String baseId, int days) {
        if (!baseRepository.existsById(baseId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "MARKET_BASE_NOT_FOUND");
        }
        int d = Math.max(1, Math.min(days, MAX_HISTORY_DAYS));
        OffsetDateTime from = OffsetDateTime.now(ZoneOffset.UTC).minusDays(d);
        OffsetDateTime before = jdbc.queryForObject(
                "SELECT max(captured_at) FROM market_snapshots WHERE base_id = ? AND captured_at < ?",
                OffsetDateTime.class, baseId, from);
        List<long[]> rows = new ArrayList<>(jdbc.query("""
                WITH w AS (
                    SELECT snapshot_id, item_code, best_ask, best_bid, ask_volume_kg, bid_volume_kg,
                           lag(snapshot_id) OVER item_order AS prev_id,
                           lag(best_ask) OVER item_order AS prev_ask,
                           lag(best_bid) OVER item_order AS prev_bid,
                           lag(ask_volume_kg) OVER item_order AS prev_ask_volume,
                           lag(bid_volume_kg) OVER item_order AS prev_bid_volume
                      FROM market_prices
                     WHERE base_id = ? AND captured_at >= ?
                    WINDOW item_order AS (PARTITION BY item_code ORDER BY captured_at, snapshot_id)
                ), c AS (
                    SELECT snapshot_id, item_code,
                           prev_id IS NULL OR best_ask IS DISTINCT FROM prev_ask
                               OR best_bid IS DISTINCT FROM prev_bid AS price_changed,
                           ask_volume_kg IS DISTINCT FROM prev_ask_volume
                               OR bid_volume_kg IS DISTINCT FROM prev_bid_volume AS volume_changed
                      FROM w
                )
                SELECT s.id, s.captured_at, s.source, count(c.item_code) AS items,
                       count(c.item_code) FILTER (WHERE c.price_changed) AS changed,
                       count(c.item_code) FILTER (WHERE NOT c.price_changed AND c.volume_changed) AS volumes
                  FROM market_snapshots s
                  LEFT JOIN c ON c.snapshot_id = s.id
                 WHERE s.base_id = ? AND s.captured_at >= ?
                 GROUP BY s.id, s.captured_at, s.source
                 ORDER BY s.captured_at DESC, s.id DESC
                 LIMIT ?
                """, (rs, i) -> new long[]{
                rs.getLong("id"),
                rs.getObject("captured_at", OffsetDateTime.class).toInstant().toEpochMilli(),
                rs.getLong("items"),
                rs.getLong("changed"),
                MarketSnapshot.SOURCE_SCREENSHOT.equals(rs.getString("source")) ? 1 : 0,
                rs.getLong("volumes")},
                baseId, before != null ? before : from, baseId, from, MAX_TIMELINE + 1));
        boolean truncated = rows.size() > MAX_TIMELINE;
        if (truncated) {
            rows.remove(rows.size() - 1);
        }
        Collections.reverse(rows);
        return new MarketTimelineDto(baseId, from.toInstant(), truncated, rows);
    }

    /** Snapshot narxlari va order kitobi; {@code seenAt} — chaqiruvchi hisoblagani. */
    private MarketLatestDto view(MarketBaseDto baseDto, MarketSnapshot snap, Instant seenAt) {
        String baseId = baseDto.id();
        Map<String, List<MarketOrderDto>> asks = new HashMap<>();
        Map<String, List<MarketOrderDto>> bids = new HashMap<>();
        jdbc.query("SELECT item_code, side, price, amount_kg, owner, npc FROM market_orders "
                + "WHERE snapshot_id = ? ORDER BY item_code, side, rank", rs -> {
            MarketOrderDto o = new MarketOrderDto(rs.getDouble("price"), dbl(rs, "amount_kg"),
                    rs.getString("owner"), rs.getBoolean("npc"));
            ("ask".equals(rs.getString("side")) ? asks : bids)
                    .computeIfAbsent(rs.getString("item_code"), k -> new ArrayList<>()).add(o);
        }, snap.getId());

        Map<String, Double[]> reference = referencePrices(baseId, snap);
        Map<String, CraftItem> catalog = catalogByCode();

        List<MarketItemPriceDto> items = jdbc.query("""
                SELECT item_code, item_index, best_ask, best_bid, ask_volume_kg, bid_volume_kg
                  FROM market_prices
                 WHERE snapshot_id = ?
                 ORDER BY item_index NULLS LAST, item_code
                """, (rs, i) -> {
            String code = rs.getString("item_code");
            CraftItem ci = catalog.get(normalize(code));
            Double[] ref = reference.getOrDefault(code, new Double[2]);
            return new MarketItemPriceDto(code, intOrNull(rs, "item_index"),
                    ci != null ? ci.getId() : null,
                    ci != null ? ci.getName() : null,
                    ci != null ? ci.getNameUz() : null,
                    ci != null ? ci.getNameEn() : null,
                    ci != null ? ci.getNameUzCyr() : null,
                    ci != null ? ci.getImageUrl() : null,
                    dbl(rs, "best_ask"), dbl(rs, "best_bid"),
                    dbl(rs, "ask_volume_kg"), dbl(rs, "bid_volume_kg"),
                    GameUnits.isPieces(code),
                    ref[0], ref[1],
                    asks.getOrDefault(code, List.of()), bids.getOrDefault(code, List.of()));
        }, snap.getId());

        return new MarketLatestDto(baseDto, snap.getId(), snap.getCapturedAt(), seenAt, snap.getSource(), items);
    }

    /**
     * Hablarning eng oxirgi snapshotlaridagi order kitoblari: hab → item kaliti
     * ({@link #normalize}) → kitob. Hajmi noma'lum order'lar miqdori 0 ({@link RouteFinder} ularni
     * hisobga olmaydi).
     */
    @Transactional(readOnly = true)
    public Map<String, Map<String, RouteFinder.Book>> latestBooks(Collection<String> baseIds) {
        Map<String, Map<String, RouteFinder.Book>> out = new HashMap<>();
        if (baseIds.isEmpty()) {
            return out;
        }
        String in = String.join(",", Collections.nCopies(baseIds.size(), "?"));
        jdbc.query("""
                SELECT s.base_id, o.item_code, o.side, o.price, o.amount_kg
                  FROM (SELECT DISTINCT ON (base_id) id, base_id
                          FROM market_snapshots
                         WHERE base_id IN (%s)
                         ORDER BY base_id, captured_at DESC, id DESC) s
                  JOIN market_orders o ON o.snapshot_id = s.id
                 ORDER BY s.base_id, o.item_code, o.side, o.rank
                """.formatted(in), rs -> {
            String code = rs.getString("item_code");
            RouteFinder.Book book = out.computeIfAbsent(rs.getString("base_id"), k -> new HashMap<>())
                    .computeIfAbsent(normalize(code), k -> new RouteFinder.Book(code, new ArrayList<>(), new ArrayList<>()));
            Double amount = dbl(rs, "amount_kg");
            RouteFinder.Order o = new RouteFinder.Order(rs.getDouble("price"), amount != null ? amount : 0);
            ("ask".equals(rs.getString("side")) ? book.asks() : book.bids()).add(o);
        }, baseIds.toArray());
        return out;
    }

    /** Bitta hab va bitta item bo'yicha eng oxirgi narx (Telegram /price uchun). */
    public record LatestHubPrice(String baseId, String baseName, Instant seenAt, String itemCode,
                                 Double bestAsk, Double bestBid, Double askVolume, Double bidVolume) {
    }

    /** Barcha hablarning eng oxirgi snapshotlaridagi item narxlari. */
    @Transactional(readOnly = true)
    public List<LatestHubPrice> latestPrices() {
        return jdbc.query("""
                SELECT s.base_id, b.name AS base_name,
                       greatest(b.last_seen_at, s.captured_at) AS seen_at,
                       p.item_code, p.best_ask, p.best_bid, p.ask_volume_kg, p.bid_volume_kg
                  FROM (SELECT DISTINCT ON (base_id) id, base_id, captured_at
                          FROM market_snapshots
                         ORDER BY base_id, captured_at DESC, id DESC) s
                  JOIN market_bases b ON b.id = s.base_id
                  JOIN market_prices p ON p.snapshot_id = s.id
                 ORDER BY seen_at DESC NULLS LAST, s.base_id, p.item_code
                """, (rs, i) -> new LatestHubPrice(
                rs.getString("base_id"),
                rs.getString("base_name"),
                instant(rs, "seen_at"),
                rs.getString("item_code"),
                dbl(rs, "best_ask"),
                dbl(rs, "best_bid"),
                dbl(rs, "ask_volume_kg"),
                dbl(rs, "bid_volume_kg")));
    }

    /**
     * Habning eng oxirgi snapshotidagi order kitobi egalari bilan: item kaliti ({@link #normalize})
     * → kitob ({@link OrderStanding}). Hajmi noma'lum order'lar miqdori 0.
     */
    @Transactional(readOnly = true)
    public Map<String, OrderStanding.Book> latestOwnedBook(String baseId) {
        return readOwnedBook("""
                SELECT o.item_code, o.side, o.price, o.amount_kg, o.owner, o.npc
                  FROM market_orders o
                 WHERE o.snapshot_id = (SELECT id FROM market_snapshots
                                         WHERE base_id = ?
                                         ORDER BY captured_at DESC, id DESC
                                         LIMIT 1)
                 ORDER BY o.item_code, o.side, o.rank
                """, baseId);
    }

    /** Habning oxirgidan oldingi snapshotidagi order kitobi; birinchi snapshot bo'lsa bo'sh. */
    @Transactional(readOnly = true)
    public Map<String, OrderStanding.Book> previousOwnedBook(String baseId) {
        return readOwnedBook("""
                SELECT o.item_code, o.side, o.price, o.amount_kg, o.owner, o.npc
                  FROM market_orders o
                 WHERE o.snapshot_id = (SELECT id FROM market_snapshots
                                         WHERE base_id = ?
                                         ORDER BY captured_at DESC, id DESC
                                         OFFSET 1 LIMIT 1)
                 ORDER BY o.item_code, o.side, o.rank
                """, baseId);
    }

    private Map<String, OrderStanding.Book> readOwnedBook(String sql, String baseId) {
        Map<String, OrderStanding.Book> out = new HashMap<>();
        jdbc.query(sql, rs -> {
            String code = rs.getString("item_code");
            OrderStanding.Book book = out.computeIfAbsent(normalize(code),
                    k -> new OrderStanding.Book(code, new ArrayList<>(), new ArrayList<>()));
            Double amount = dbl(rs, "amount_kg");
            OrderStanding.Order o = new OrderStanding.Order(rs.getDouble("price"), amount != null ? amount : 0,
                    rs.getString("owner"), rs.getBoolean("npc"));
            ("ask".equals(rs.getString("side")) ? book.asks() : book.bids()).add(o);
        }, baseId);
        return out;
    }

    private static Instant later(Instant a, Instant b) {
        if (a == null) {
            return b;
        }
        return b == null || a.isAfter(b) ? a : b;
    }

    /**
     * O'zgarishni hisoblash uchun solishtiriladigan narxlar (har item: [ask, bid]):
     * 24 soat oldingi eng so'nggi narx; u yo'q bo'lsa (tarix hali qisqa) — oyna ichidagi eng
     * birinchi narx. Joriy snapshotning o'zi hisobga olinmaydi.
     */
    private Map<String, Double[]> referencePrices(String baseId, MarketSnapshot snap) {
        OffsetDateTime cutoff = OffsetDateTime.ofInstant(snap.getCapturedAt().minus(CHANGE_WINDOW), ZoneOffset.UTC);
        OffsetDateTime current = OffsetDateTime.ofInstant(snap.getCapturedAt(), ZoneOffset.UTC);
        Map<String, Double[]> ref = new HashMap<>();
        jdbc.query("""
                SELECT DISTINCT ON (item_code) item_code, best_ask, best_bid
                  FROM market_prices
                 WHERE base_id = ? AND captured_at > ? AND captured_at <= ? AND snapshot_id <> ?
                 ORDER BY item_code, captured_at ASC
                """, rs -> {
            ref.put(rs.getString("item_code"), new Double[]{dbl(rs, "best_ask"), dbl(rs, "best_bid")});
        }, baseId, cutoff, current, snap.getId());
        jdbc.query("""
                SELECT DISTINCT ON (item_code) item_code, best_ask, best_bid
                  FROM market_prices
                 WHERE base_id = ? AND captured_at <= ?
                 ORDER BY item_code, captured_at DESC
                """, rs -> {
            ref.put(rs.getString("item_code"), new Double[]{dbl(rs, "best_ask"), dbl(rs, "best_bid")});
        }, baseId, cutoff);
        return ref;
    }

    @Transactional(readOnly = true)
    public List<MarketPricePointDto> history(String baseId, String itemCode, int days) {
        int d = Math.max(1, Math.min(days, MAX_HISTORY_DAYS));
        OffsetDateTime from = OffsetDateTime.now(ZoneOffset.UTC).minusDays(d);
        List<MarketPricePointDto> points = new ArrayList<>(jdbc.query("""
                SELECT p.captured_at, s.source, p.best_ask, p.best_bid, p.ask_volume_kg, p.bid_volume_kg
                  FROM market_prices p
                  JOIN market_snapshots s ON s.id = p.snapshot_id
                 WHERE p.base_id = ? AND p.item_code = ? AND p.captured_at >= ?
                 ORDER BY p.captured_at DESC
                 LIMIT ?
                """, (rs, i) -> new MarketPricePointDto(instant(rs, "captured_at"), rs.getString("source"),
                dbl(rs, "best_ask"), dbl(rs, "best_bid"), dbl(rs, "ask_volume_kg"), dbl(rs, "bid_volume_kg")),
                baseId, itemCode, from, MAX_HISTORY_POINTS));
        Collections.reverse(points);
        return points;
    }

    /**
     * Barcha hablar bo'yicha so'nggi {@code days} kundagi odatiy narxlar va savdo faolligi (hisob:
     * {@link MarketStatsCalculator}). Davr boshidagi holat uchun har habning davrdan oldingi
     * oxirgi snapshoti ham o'qiladi; oxirgi narxlar hab oxirgi marta kuzatilgan vaqtgacha amal
     * qiladi. Davrda kuzatilmagan hablar statistikasi bo'sh (soat 0) bo'ladi.
     */
    @Transactional(readOnly = true)
    public List<MarketHubStatsDto> stats(int days) {
        int d = Math.max(1, Math.min(days, MAX_STATS_DAYS));
        Instant now = Instant.now();
        Instant from = now.minus(Duration.ofDays(d));
        OffsetDateTime fromTs = OffsetDateTime.ofInstant(from, ZoneOffset.UTC);

        Map<String, Instant> seen = new HashMap<>();
        jdbc.query("SELECT id, last_seen_at FROM market_bases",
                rs -> {
                    seen.put(rs.getString("id"), instant(rs, "last_seen_at"));
                });

        // Snapshot chegaralari muhim: bo'sh snapshot ham oldingi narxlarni "tugatadi" — LEFT JOIN
        Map<String, List<MarketStatsCalculator.Snap>> byBase = new LinkedHashMap<>();
        long[] lastId = {Long.MIN_VALUE};
        jdbc.query("""
                WITH s AS (
                    SELECT id, base_id, captured_at
                      FROM market_snapshots
                     WHERE captured_at >= ?
                    UNION ALL
                    SELECT id, base_id, captured_at FROM (
                        SELECT DISTINCT ON (base_id) id, base_id, captured_at
                          FROM market_snapshots
                         WHERE captured_at < ?
                         ORDER BY base_id, captured_at DESC, id DESC
                    ) pre
                )
                SELECT s.id, s.base_id, s.captured_at,
                       p.item_code, p.best_ask, p.best_bid, p.ask_volume_kg, p.bid_volume_kg
                  FROM s
                  LEFT JOIN market_prices p ON p.snapshot_id = s.id
                 ORDER BY s.base_id, s.captured_at, s.id
                """, rs -> {
            long id = rs.getLong("id");
            List<MarketStatsCalculator.Snap> snaps =
                    byBase.computeIfAbsent(rs.getString("base_id"), k -> new ArrayList<>());
            if (id != lastId[0]) {
                lastId[0] = id;
                snaps.add(new MarketStatsCalculator.Snap(id, instant(rs, "captured_at"), new ArrayList<>()));
            }
            String code = rs.getString("item_code");
            if (code != null) {
                snaps.get(snaps.size() - 1).rows().add(new MarketStatsCalculator.Row(code,
                        dbl(rs, "best_ask"), dbl(rs, "best_bid"), dbl(rs, "ask_volume_kg"), dbl(rs, "bid_volume_kg")));
            }
        }, fromTs, fromTs);

        List<MarketHubStatsDto> out = new ArrayList<>(byBase.size());
        byBase.forEach((baseId, snaps) -> {
            Instant lastAt = snaps.get(snaps.size() - 1).at();
            Instant end = later(seen.get(baseId), lastAt);
            if (end.isAfter(now)) {
                end = now;
            }
            out.add(MarketStatsCalculator.hub(baseId, snaps, from, end));
        });
        return out;
    }

    // ------------------------------------------------------------------ yordamchilar

    /**
     * O'yin kodi → saytdagi joriy versiya itemi. Avval itemga yozilgan o'yin kodi
     * (aniq moslik), u bo'lmasa inglizcha nom yoki item kaliti bo'yicha — harf/raqamdan
     * boshqa belgilarsiz: "MeteoricIron" ≡ "Meteoric Iron".
     */
    public Map<String, CraftItem> catalogByCode() {
        Long versionId;
        try {
            versionId = gameVersionService.getCurrent().getId();
        } catch (IllegalStateException e) {
            return Map.of();
        }
        List<CraftItem> items = craftItemRepository.findAllByVersion(versionId);
        Map<String, CraftItem> map = new HashMap<>();
        // Aniq kodlar birinchi: nom bo'yicha taxmin boshqa itemni "egallab" qo'ymasin.
        for (CraftItem ci : items) {
            if (ci.getGameCode() != null) {
                map.put(normalize(ci.getGameCode()), ci);
            }
        }
        for (CraftItem ci : items) {
            if (ci.getNameEn() != null && !ci.getNameEn().isBlank()) {
                map.putIfAbsent(normalize(ci.getNameEn()), ci);
            }
            if (ci.getItemKey() != null) {
                map.putIfAbsent(normalize(ci.getItemKey().replaceFirst("-\\d+$", "")), ci);
            }
        }
        return map;
    }

    public static String normalize(String s) {
        return s.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static Double dbl(ResultSet rs, String col) throws SQLException {
        return rs.getObject(col, Double.class);
    }

    private static Integer intOrNull(ResultSet rs, String col) throws SQLException {
        int v = rs.getInt(col);
        return rs.wasNull() ? null : v;
    }

    private static Instant instant(ResultSet rs, String col) throws SQLException {
        OffsetDateTime t = rs.getObject(col, OffsetDateTime.class);
        return t == null ? null : t.toInstant();
    }
}
