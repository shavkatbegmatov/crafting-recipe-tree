package com.crafttree.service;

import com.crafttree.dto.MarketHubStatsDto;
import com.crafttree.dto.MarketItemStatsDto;
import com.crafttree.service.MarketStatsCalculator.Row;
import com.crafttree.service.MarketStatsCalculator.Snap;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** {@link MarketStatsCalculator}: vaqt bo'yicha og'irlikli odatiy narx va savdo faolligi. */
class MarketStatsCalculatorTest {

    static final Instant T0 = Instant.parse("2026-12-10T00:00:00Z");

    static Instant at(double hours) {
        return T0.plus(Duration.ofSeconds(Math.round(hours * 3600)));
    }

    static Row row(String code, Double ask, Double bid) {
        return new Row(code, ask, bid, 10.0, 10.0);
    }

    static Snap snap(long id, double hours, Row... rows) {
        return new Snap(id, at(hours), List.of(rows));
    }

    static MarketItemStatsDto item(MarketHubStatsDto hub, String code) {
        return hub.items().stream().filter(i -> i.code().equals(code)).findFirst().orElseThrow();
    }

    @Test
    @DisplayName("mediana snapshotlar soni emas, narx turgan vaqt bo'yicha")
    void typicalIsTimeWeighted() {
        List<Snap> snaps = new ArrayList<>();
        snaps.add(snap(1, 0, row("Diamond", 10.0, 8.0)));
        // 8,5 soat 10 turgan, keyin 1,5 soatda 50 marta 20 yozilgan (hajm o'zgarib turgan)
        for (int i = 0; i < 50; i++) {
            snaps.add(new Snap(2 + i, at(8.5 + i / 60.0), List.of(new Row("Diamond", 20.0, 8.0, 10.0 + i, 10.0))));
        }
        MarketHubStatsDto hub = MarketStatsCalculator.hub("h", snaps, T0, at(10));

        MarketItemStatsDto d = item(hub, "Diamond");
        assertThat(d.typicalAsk()).isEqualTo(10.0);
        assertThat(d.highAsk()).isEqualTo(20.0);
        assertThat(d.hours()).isEqualTo(10.0);
        assertThat(d.snapshots()).isEqualTo(51);
        // 10→20 narx o'zgarishi va 49 ta hajm o'zgarishi; bid tomoni joyida
        assertThat(d.askMoves()).isEqualTo(50);
        assertThat(d.bidMoves()).isZero();
        assertThat(hub.hours()).isEqualTo(10.0);
        assertThat(hub.snapshots()).isEqualTo(51);
    }

    @Test
    @DisplayName("past/yuqori chegara qisqa chetki narxlarni (bid 1.00) e'tiborsiz qoldiradi")
    void lowAndHighIgnoreShortOutliers() {
        // bid: 1.00 — 3 daqiqa, 110 — 8,45 soat, 112 — 1,5 soat; ask: 400 — oxirgi yarim soat
        List<Snap> snaps = List.of(
                snap(1, 0, row("Wolframite", 120.0, 1.0)),
                snap(2, 0.05, row("Wolframite", 120.0, 110.0)),
                snap(3, 8.5, row("Wolframite", 120.0, 112.0)),
                snap(4, 9.5, row("Wolframite", 400.0, 112.0)));
        MarketHubStatsDto hub = MarketStatsCalculator.hub("h", snaps, T0, at(10));

        MarketItemStatsDto w = item(hub, "Wolframite");
        assertThat(w.lowBid()).isEqualTo(110.0);
        assertThat(w.typicalBid()).isEqualTo(110.0);
        assertThat(w.highBid()).isEqualTo(112.0);
        assertThat(w.lowAsk()).isEqualTo(120.0);
        assertThat(w.typicalAsk()).isEqualTo(120.0);
        // 400 — oxirgi yarim soat (5%) — 90-persentilga yetmaydi
        assertThat(w.highAsk()).isEqualTo(120.0);
    }

    @Test
    @DisplayName("davrdan oldingi snapshot davr boshiga qisqartiriladi, bo'sh snapshot narxni tugatadi")
    void windowStartAndEmptySnapshot() {
        Instant from = at(10);
        List<Snap> snaps = List.of(
                snap(1, 0, row("Salt", 100.0, 90.0)),   // davrdan oldin — 10..12 soat hisoblanadi
                snap(2, 12, row("Salt", 140.0, null)),  // 12..13
                snap(3, 13),                            // bozor bo'sh: 13..14
                snap(4, 14, row("Salt", 140.0, 95.0))); // 14..15, ammo oldingi snapshotda item yo'q
        MarketHubStatsDto hub = MarketStatsCalculator.hub("h", snaps, from, at(15));

        assertThat(hub.snapshots()).isEqualTo(3);
        assertThat(hub.hours()).isEqualTo(5.0);
        MarketItemStatsDto s = item(hub, "Salt");
        assertThat(s.hours()).isEqualTo(4.0);
        assertThat(s.snapshots()).isEqualTo(3);
        // ask: 100 (2 soat), 140 (2 soat) → mediana 100 (yarmiga birinchi yetgani)
        assertThat(s.typicalAsk()).isEqualTo(100.0);
        // bid: 90 (2 soat), 95 (1 soat)
        assertThat(s.typicalBid()).isEqualTo(90.0);
        // Faqat 1→2 juftligi qo'shni (3-snapshotda item yo'q, 4-si yangidan boshlanadi)
        assertThat(s.askMoves()).isEqualTo(1);
        assertThat(s.bidMoves()).isEqualTo(1);
        // Ko'rilgan oraliq davr boshidagi holatni ham o'z ichiga oladi; muddat — haqiqiy vaqtlar
        assertThat(s.seenLowAsk()).isEqualTo(100.0);
        assertThat(s.seenHighAsk()).isEqualTo(140.0);
        assertThat(s.seenLowBid()).isEqualTo(90.0);
        assertThat(s.seenHighBid()).isEqualTo(95.0);
        assertThat(s.seenHours()).isEqualTo(14.0);
    }

    @Test
    @DisplayName("kam kuzatiladigan hab: og'irlikli oraliq bitta narxga tushadi, ko'rilgan oraliq — yo'q")
    void sparseHubSeenRange() {
        // Tranzit: ikki tashrif 19 soat oralig'ida, oxirgi kuzatuv — oxirgi snapshot (og'irligi nol)
        List<Snap> snaps = List.of(
                snap(1, 0, row("Alumite", null, 19.74)),
                snap(2, 0.2, row("Alumite", null, 19.74)),
                snap(3, 19, row("Alumite", null, 57.17)));
        MarketHubStatsDto hub = MarketStatsCalculator.hub("h", snaps, T0, at(19));

        MarketItemStatsDto a = item(hub, "Alumite");
        assertThat(a.lowBid()).isEqualTo(19.74);
        assertThat(a.highBid()).isEqualTo(19.74);
        assertThat(a.seenLowBid()).isEqualTo(19.74);
        assertThat(a.seenHighBid()).isEqualTo(57.17);
        assertThat(a.seenLowAsk()).isNull();
        assertThat(a.seenHighAsk()).isNull();
        assertThat(a.seenHours()).isEqualTo(19.0);
    }

    @Test
    @DisplayName("yagona snapshot (og'irlik nol) — teng og'irlik, soat 0")
    void zeroWeightFallsBackToEqualWeights() {
        MarketHubStatsDto hub = MarketStatsCalculator.hub("h",
                List.of(snap(1, 0, row("Quartz", 5.8, null))), T0, T0);

        MarketItemStatsDto q = item(hub, "Quartz");
        assertThat(q.typicalAsk()).isEqualTo(5.8);
        assertThat(q.typicalBid()).isNull();
        assertThat(q.hours()).isZero();
        assertThat(q.seenHours()).isZero();
        assertThat(q.seenLowAsk()).isEqualTo(5.8);
        assertThat(hub.hours()).isZero();
    }

    @Test
    @DisplayName("hab oxirgi kuzatuvi snapshotdan oldin bo'lsa — manfiy vaqt yo'q")
    void endBeforeLastSnapshotIsClamped() {
        MarketHubStatsDto hub = MarketStatsCalculator.hub("h",
                List.of(snap(1, 0, row("Beryl", 19.0, 17.0)), snap(2, 2, row("Beryl", 20.0, 17.0))),
                T0, at(1));

        assertThat(item(hub, "Beryl").hours()).isEqualTo(2.0);
        assertThat(item(hub, "Beryl").typicalAsk()).isEqualTo(19.0);
    }

    @Test
    void quantileOfNothingIsNull() {
        assertThat(MarketStatsCalculator.quantile(List.of(), 0.5)).isNull();
    }
}
